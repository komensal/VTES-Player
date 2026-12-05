/** Allies with bespoke actions (wave 23). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, SeatId } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function addAlly(state: GameState, seat: SeatId, name: string, id: string): MinionState {
  const stats = testRegistry[name]!.allyEntry!("basic");
  const m = makeAlly(id, seat, stats.life, { name, strength: stats.strength, bleedAmount: stats.bleed });
  m.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === seat)!.minions.push(m);
  return m;
}

const hang = (state: GameState, minion: string, id: string, name: string, tags: string[]) =>
  find(state, minion).attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags });

const combat = (state: GameState) => state.frames.find((f): f is CombatFrame => f.kind === "combat");
const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function passive(engine: VtesEngine) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
}

function start(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function take(t: ReturnType<typeof start>, id: string) {
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
}

/** Announce a granted action and let it resolve unopposed. */
function resolve(t: ReturnType<typeof start>, id: string, stopAt?: string) {
  take(t, id);
  for (let i = 0; i < 40; i++) {
    if (stopAt && ids(t.engine).some((x) => x.startsWith(stopAt))) return;
    if (!t.state.frames.some((f) => f.kind === "action")) return;
    passive(t.engine);
  }
}

const acts = (t: ReturnType<typeof start>, name: string) => ids(t.engine).filter((i) => i.startsWith(`act:${name}:`));

describe("Mehemet of the Ahl-i-Batin", () => {
  it("burns a prey vampire's master discipline card and 1 blood", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Mehemet of the Ahl-i-Batin", "x");
      hang(s, "M", "d", "Dominate", ["discipline"]);
      hang(s, "N", "e", "Dominate", ["discipline"]);
    });
    const offered = acts(t, "Mehemet of the Ahl-i-Batin");
    expect(offered).toHaveLength(1);
    const before = find(t.state, "M").blood;
    resolve(t, offered[0]!);
    expect(find(t.state, "M").attached.some((p) => p.card.id === "d")).toBe(false);
    expect(find(t.state, "M").blood).toBe(before - 1);
  });
});

describe("Tara, The Hollow One", () => {
  it("burns a Ravnos's equipment and refunds its cost", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Tara, The Hollow One", "x");
      Object.assign(find(s, "M"), { clan: "Ravnos", capacity: 9, blood: 1 });
      hang(s, "M", "e", "Assault Rifle", ["weapon", "equipment"]);
      hang(s, "N", "f", "Assault Rifle", ["weapon", "equipment"]);
    });
    const offered = acts(t, "Tara, The Hollow One");
    expect(offered).toHaveLength(1);
    resolve(t, offered[0]!);
    expect(find(t.state, "M").attached.some((p) => p.card.id === "e")).toBe(false);
    expect(find(t.state, "M").blood).toBe(6);
  });
});

describe("Dauntain Black Magician", () => {
  it("moves a discipline card to your vampire; its burn reaches only the predator", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Dauntain Black Magician", "x");
      hang(s, "M", "d", "Dominate", ["discipline"]);
      find(s, "M").clan = "Tremere antitribu";
      find(s, "N").clan = "Tremere antitribu";
    });
    const offered = acts(t, "Dauntain Black Magician");
    const move = offered.find((i) => i.includes("move:d:V1"))!;
    expect(move).toBeDefined();
    const burns = offered.filter((i) => i.includes("kill:"));
    expect(burns).toHaveLength(1);
    expect(burns[0]).toContain("kill:N");
    resolve(t, move);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "d")).toBe(true);
  });
});

describe("Marijava Thuggee", () => {
  it("can damage any ready vampire, not an ally", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Marijava Thuggee", "x");
      addAlly(s, "Bob", "Marijava Thuggee", "y");
    });
    const offered = acts(t, "Marijava Thuggee");
    expect(offered.some((i) => i.includes(":M"))).toBe(true);
    expect(offered.some((i) => i.includes(":V1"))).toBe(true);
    expect(offered.some((i) => i.endsWith(":y"))).toBe(false);
  });

  it("locks in the unlock phase when outnumbering the Black Hand", () => {
    const run = (blackHand: boolean) => {
      const t = start((s) => {
        addAlly(s, "Bob", "Marijava Thuggee", "y");
        find(s, "M").blackHand = blackHand;
      });
      const turn = t.state.frames[0]!;
      if (turn.kind !== "turn") throw new Error("no turn");
      Object.assign(turn, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
      const engine = new VtesEngine(t.state, testRegistry);
      for (let i = 0; i < 30 && (turn.phase as string) !== "minion"; i++) passive(engine);
      return find(t.state, "y").locked;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });
});

describe("library equip searches", () => {
  const library = [
    { id: "b", name: "Bomb" },
    { id: "a", name: "Assault Rifle" },
    { id: "p", name: "Camera Phone" },
    { id: "u", name: "The Ankara Citadel, Turkey" },
  ];
  const found = (name: string) => {
    const t = start((s) => {
      addAlly(s, "Alice", name, "x");
      s.seats[0]!.library = library.map((c) => ({ ...c }));
    });
    const offered = acts(t, name);
    expect(offered).toHaveLength(1);
    resolve(t, offered[0]!, `choice:${name}:`);
    return ids(t.engine).map((i) => i.split(":").pop()!).sort();
  };

  it("Terrorists find only a Bomb", () => {
    expect(found("Terrorists")).toEqual(["b", "none"]);
  });

  it("Dark Web Procurer skips unique and expensive equipment", () => {
    const picks = found("Dark Web Procurer");
    expect(picks).toContain("p");
    expect(picks).not.toContain("a");
    expect(picks).not.toContain("u");
  });

  it("Michael Harris may fetch any equipment", () => {
    expect(found("Michael Harris, the Incinerator")).toContain("a");
  });
});

describe("Michael Harris's range", () => {
  it("burns 1 pool to set the range against a vampire", () => {
    const t = start((s) => void addAlly(s, "Alice", "Michael Harris, the Incinerator", "x"));
    runTrace(t.engine, [["Alice", "bleed:x"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    const option = "ability:Michael Harris, the Incinerator:x:range:long";
    for (let i = 0; i < 40 && !ids(t.engine).includes(option); i++) passive(t.engine);
    const pool = t.state.seats[0]!.pool;
    take(t, option);
    expect(t.state.seats[0]!.pool).toBe(pool - 1);
    expect(combat(t.state)!.range).toBe("long");
  });
});
