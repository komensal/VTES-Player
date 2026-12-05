/** Equipment that grants actions and costs (wave 79). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const has = (t: T, name: string) => find(t.state, "V1").attached.some((p) => p.card.name === name);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function equipped(name: string, extra: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [name, ...extra].map((n, i) => ({ id: `a${i}`, name: n }));
  state.seats[0]!.pool = 20;
  state.seats[1]!.pool = 20;
  for (const s of state.seats) s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "laibon", blackHand: true, disciplines: { aus: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { aus: "superior" } });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o.startsWith(`play:${name}:`) && o.includes(":V1"));
  for (let i = 0; i < 60 && !(has(t, name) && t.state.frames.length === 1); i++) passive(t);
  expect(has(t, name)).toBe(true);
  find(t.state, "V1").locked = false;
  return t;
}
const act = (t: T, name: string, tail = "") => take(t, (o) => o.startsWith(`act:${name}:`) && o.endsWith(tail));

describe("Reliquary: Trinket", () => {
  it("gives a Laibon's controller +1 hand size", () => {
    const t = equipped("Reliquary: Trinket");
    const with_ = handSizeOf(t.state, "Alice");
    find(t.state, "V1").sect = "camarilla";
    expect(with_ - handSizeOf(t.state, "Alice")).toBe(1);
  });
  it("discards up to 3 cards as an action", () => {
    const t = equipped("Reliquary: Trinket", ["Sermon of Caine", "Sermon of Caine", "Sermon of Caine", "Sermon of Caine"]);
    act(t, "Reliquary: Trinket");
    for (let i = 0; i < 3; i++) take(t, (o) => o.includes(":discardUpTo:"));
    expect(ids(t).some((o) => o.includes(":discardUpTo:"))).toBe(false);
    settle(t);
    expect(t.state.seats[0]!.ashHeap?.length).toBe(3);
  });
});

describe("Kduva's Mask", () => {
  it("gives +1 bleed", () => {
    const t = equipped("Kduva's Mask");
    take(t, (o) => o === "bleed:V1");
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(18);
  });
  it("makes Auspex reactions cost a blood while the bearer acts", () => {
    const cost = (name: "Kduva's Mask" | "Reliquary: Trinket") => {
      const t = equipped(name);
      t.state.seats[1]!.hand = [{ id: "b0", name: "Enhanced Senses" }];
      t.engine = new VtesEngine(t.state, testRegistry);
      take(t, (o) => o === "hunt:V1");
      take(t, (o) => o === "block:W");
      take(t, (o) => o.startsWith("play:Enhanced Senses:basic:W"));
      for (let i = 0; i < 6 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
      return 8 - find(t.state, "W").blood;
    };
    expect(cost("Kduva's Mask")).toBe(3);
    expect(cost("Reliquary: Trinket")).toBe(2);
  });
});

describe("Guarded Rubrics", () => {
  it("bleeds at +2 as an action costing 1 blood", () => {
    const t = equipped("Guarded Rubrics");
    act(t, "Guarded Rubrics", ":bleed:V1");
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(17);
    expect(find(t.state, "V1").blood).toBe(5);
  });
});

describe("Tapestry of Blood", () => {
  it("looks at a library, burns one card and unlocks at the end of the turn", () => {
    const t = equipped("Tapestry of Blood");
    const blood = find(t.state, "V1").blood;
    act(t, "Tapestry of Blood", ":peek:Bob");
    take(t, (o) => o.endsWith(":peekBurn:Bobf2"));
    settle(t);
    expect(t.state.seats[1]!.library.some((c) => c.id === "Bobf2")).toBe(false);
    expect(t.state.seats[1]!.ashHeap?.some((c) => c.id === "Bobf2")).toBe(true);
    expect(find(t.state, "V1").blood).toBe(blood - 1);
    expect(find(t.state, "V1").unlocksAtEndOfTurn).toBe(true);
  });
  it("gains 1 blood when a Gehenna event is played, not for other cards", () => {
    const t = equipped("Tapestry of Blood");
    const blood = find(t.state, "V1").blood;
    t.engine.putPermanentInPlay({ card: { id: "ev", name: "Sermon of Caine" }, seat: "Bob", attachTo: null, statics: {}, tags: ["event"] });
    expect(find(t.state, "V1").blood).toBe(blood);
    t.engine.putPermanentInPlay({ card: { id: "ev2", name: "Blood Weakens, The" }, seat: "Bob", attachTo: null, statics: {}, tags: ["event", "gehenna"] });
    expect(find(t.state, "V1").blood).toBe(blood + 1);
  });
});
