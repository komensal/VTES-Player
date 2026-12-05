/** Actions that feed or fill the uncontrolled region (wave 24). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const card = (id: string, over: Partial<MinionState>) => makeMinion(id, "Alice", { capacity: 3, ...over });

function start(name: string, actor: Partial<MinionState>, setup: (s: GameState) => void) {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  Object.assign(alice.minions[0]!, { capacity: 8, blood: 5, ...actor });
  alice.hand = [{ id: "c", name }];
  alice.library = [];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: ReturnType<typeof start>) => ids(t.engine).filter((i) => i.startsWith("play:"));

function resolve(t: ReturnType<typeof start>, id: string, pick?: (options: string[]) => string | undefined) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 40; i++) {
    const dp = t.engine.decision()!;
    const options = dp.options.map((o) => o.id);
    const chosen = pick?.(options);
    if (chosen) {
      runTrace(t.engine, [[dp.seat, chosen]]);
      continue;
    }
    if (t.state.frames.length === 1) return;
    runTrace(t.engine, [[dp.seat, options.includes("pass") ? "pass" : options[0]!]]);
  }
}

const uncontrolled = (s: GameState, ...cards: MinionState[]) => {
  s.seats[0]!.uncontrolled = cards.map((c) => ({ card: c, counters: 0 }));
};
const blood = (s: GameState, id: string) => s.seats[0]!.uncontrolled.find((u) => u.card.id === id)?.counters;

describe("The Call", () => {
  const setup = (s: GameState) =>
    uncontrolled(s, card("d", { disciplines: { dem: "basic" } }), card("n", {}), card("old", { capacity: 9, disciplines: { dem: "basic" } }));

  it("needs both Disciplines and feeds a younger Dementation vampire", () => {
    expect(plays(start("The Call", { disciplines: { aus: "basic" } }, setup))).toEqual([]);
    const t = start("The Call", { disciplines: { aus: "basic", dem: "basic" } }, setup);
    expect(plays(t)).toHaveLength(1);
    resolve(t, plays(t)[0]!);
    expect(blood(t.state, "d")).toBe(2);
  });
});

describe("uncontrolled sweeps", () => {
  it("Little Mountain Cemetery feeds the actor and younger Samedi", () => {
    const t = start("Little Mountain Cemetery", { clan: "Samedi", blood: 3 }, (s) =>
      uncontrolled(s, card("y", { clan: "Samedi" }), card("o", { clan: "Samedi", capacity: 9 }), card("z", { clan: "Brujah" })));
    resolve(t, plays(t)[0]!);
    expect([blood(t.state, "y"), blood(t.state, "o"), blood(t.state, "z")]).toEqual([1, 0, 0]);
    expect(t.state.seats[0]!.minions[0]!.blood).toBe(4);
  });

  it("Recruiting Party feeds every uncontrolled Ventrue antitribu", () => {
    const t = start("Recruiting Party", { clan: "Ventrue antitribu" }, (s) =>
      uncontrolled(s, card("a", { clan: "Ventrue antitribu" }), card("b", { clan: "Ventrue antitribu", capacity: 10 }), card("z", { clan: "Ventrue" })));
    resolve(t, plays(t)[0]!);
    expect([blood(t.state, "a"), blood(t.state, "b"), blood(t.state, "z")]).toEqual([1, 1, 0]);
  });
});

describe("Reunion Kamut", () => {
  it("reaches only Black Hand vampires", () => {
    const t = start("Reunion Kamut", { blackHand: true }, (s) => uncontrolled(s, card("h", { blackHand: true }), card("n", {})));
    expect(plays(t)).toHaveLength(1);
    resolve(t, plays(t)[0]!);
    expect(blood(t.state, "h")).toBe(2);
  });
});

describe("crypt searches", () => {
  const crypt = (s: GameState) => {
    s.seats[0]!.crypt = [
      card("ser", { disciplines: { ser: "basic" } }),
      card("obf", { disciplines: { obf: "basic" } }),
      card("OBF", { disciplines: { obf: "superior" } }),
      card("old", { capacity: 11 }),
    ];
  };
  const found = (name: string, actor: Partial<MinionState>, index = 0) => {
    const t = start(name, actor, crypt);
    let seen: string[] = [];
    resolve(t, plays(t)[index]!, (options) => {
      const mine = options.filter((i) => i.startsWith(`choice:${name}:`));
      if (mine.length === 0) return undefined;
      seen = mine.map((i) => i.split(":").pop()!).sort();
      return mine[0];
    });
    return { t, seen };
  };

  it("Summon the Serpent finds only Serpentis, with 1 blood", () => {
    const { t, seen } = found("Summon the Serpent", { clan: "Ministry" });
    expect(seen).toEqual(["none", "ser"]);
    expect(blood(t.state, "ser")).toBe(1);
  });

  it("Soul Scan respects age and Obfuscate", () => {
    expect(found("Soul Scan", { disciplines: { aus: "basic" } }).seen).toEqual(["none", "ser"]);
    const sup = start("Soul Scan", { disciplines: { aus: "superior" } }, crypt);
    const superior = plays(sup).find((i) => i.includes(":superior:"))!;
    let seen: string[] = [];
    resolve(sup, superior, (options) => {
      const mine = options.filter((i) => i.startsWith("choice:Soul Scan:"));
      if (mine.length === 0) return undefined;
      seen = mine.map((i) => i.split(":").pop()!).sort();
      return mine[mine.length - 1];
    });
    expect(seen).toEqual(["none", "obf", "ser"]);
  });

  it("Disciple of Lazarus offers either half", () => {
    const t = start("Disciple of Lazarus", { clan: "Harbinger of Skulls" }, (s) => {
      uncontrolled(s, card("u", { clan: "Harbinger of Skulls" }));
      s.seats[0]!.crypt = [card("h", { clan: "Harbinger of Skulls" }), card("n", {})];
    });
    expect(plays(t)).toHaveLength(2);
  });
});
