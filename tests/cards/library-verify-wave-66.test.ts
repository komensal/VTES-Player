/** Bleed, stealth and announcement modifiers (wave 66). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const mine = (t: T) => ids(t).filter((i) => i.startsWith("play:") && i.endsWith(":a"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}
const over = (t: T) => until(t, (x) => x.state.frames.length === 1);
const combat = (t: T) => t.state.frames.find((f) => f.kind === "combat") as unknown as {
  range: string; handStrikeDamageBonus?: { acting: number };
} | undefined;

function table(card: string, setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: card }];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 5,
    disciplines: { aus: "superior", nec: "superior", ser: "superior", pro: "superior", cel: "superior", spi: "superior", pot: "superior", pre: "superior", thn: "superior", obf: "superior" },
  });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  return t;
}
const alice = (t: T) => until(t, (x) => x.engine.decision()?.seat === "Alice" && mine(x).length > 0);
const play = (t: T, match: string) => {
  const id = mine(t).find((i) => i.includes(match));
  expect(id, mine(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", id!]]);
};
const block = (t: T, who: string) => {
  until(t, (x) => ids(x).includes(`block:${who}`));
  runTrace(t.engine, [["Bob", `block:${who}`]]);
};
const bleedDeltas = (t: T, source: string) =>
  t.state.eventLog.flatMap((e) => (e.type === "BleedAmountModified" && e.source === source ? [e.delta] : []));

describe("Inevitability of the Void", () => {
  it("[AUS][NEC] counts ten cards of the target ash heap at a time", () => {
    const t = table("Inevitability of the Void", (s) => {
      s.seats[1]!.ashHeap = Array.from({ length: 23 }, (_, i) => ({ id: `ash${i}`, name: "Sermon of Caine" }));
    });
    alice(t);
    play(t, ":superior:");
    over(t);
    expect(bleedDeltas(t, "Inevitability of the Void")).toEqual([2]);
  });
  it("[AUS][NEC] is not offered against a thin ash heap", () => {
    const t = table("Inevitability of the Void");
    alice(t);
    expect(mine(t).some((i) => i.includes(":superior:"))).toBe(false);
  });
});

describe("Revelation of Desire", () => {
  it("[SER] spends a corruption counter for +3 bleed", () => {
    const t = table("Revelation of Desire", (s) => { find(s, "W").corruption = { Alice: 1 }; });
    alice(t);
    play(t, ":superior:V1:W:");
    over(t);
    expect(bleedDeltas(t, "Revelation of Desire")).toEqual([3]);
    expect(find(t.state, "W").corruption?.["Alice"] ?? 0).toBe(0);
  });
});

describe("Dirty Little Secrets", () => {
  it("burns a library card per pool bled", () => {
    const t = table("Dirty Little Secrets", (s) => { find(s, "V1").clan = "Nosferatu antitribu"; });
    for (let i = 0; i < 60 && mine(t).length === 0; i++) passive(t);
    play(t, ":basic:");
    over(t);
    expect(t.state.eventLog.filter((e) => e.type === "LibraryTopBurned").length).toBe(1);
  });
});

describe("Strange Day", () => {
  it("keeps every vampire from blocking", () => {
    const t = table("Strange Day", (s) => { find(s, "V1").sect = "laibon"; });
    alice(t);
    play(t, ":basic:");
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      if (!t.state.frames.some((f) => f.kind === "cardPlay")) expect(ids(t).filter((x) => x.startsWith("block:"))).toEqual([]);
      passive(t);
    }
  });
});

describe("Uncontrollable Rage", () => {
  it("[PRO] adds two aggravated hand damage", () => {
    const t = table("Uncontrollable Rage");
    alice(t);
    play(t, ":superior:");
    block(t, "W");
    until(t, (x) => !!combat(x));
    expect(combat(t)!.handStrikeDamageBonus?.acting).toBe(2);
  });
});

describe("Squirrel Balance", () => {
  it("[cel] opens the combat at long range", () => {
    const t = table("Squirrel Balance");
    alice(t);
    play(t, ":basic:");
    block(t, "W");
    until(t, (x) => !!combat(x));
    expect(combat(t)!.range).toBe("long");
  });
});

describe("Inspire Greatness", () => {
  it("is played by another vampire for a younger actor", () => {
    for (const [capacity, offered] of [[10, true], [6, false]] as const) {
      const t = table("Inspire Greatness", (s) => {
        const v = structuredClone(find(s, "V1"));
        Object.assign(v, { id: "H", name: "Helper", capacity });
        s.seats[0]!.minions.push(v);
      });
      let seen = false;
      for (let i = 0; i < 20 && t.state.frames.length > 1 && !seen; i++) {
        seen = mine(t).some((x) => x.includes(":H:"));
        if (!seen) passive(t);
      }
      expect(seen).toBe(offered);
    }
  });
});

describe("Under My Skin", () => {
  it("[THN] gives two stealth now and keeps a charge for a later action", () => {
    const t = table("Under My Skin");
    block(t, "W");
    alice(t);
    play(t, ":superior:");
    until(t, (x) => find(x.state, "V1").attached.some((p) => p.card.id === "a"));
    expect(ids(t).some((i) => i.endsWith(":burnStealth"))).toBe(false);
  });
});
