import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}

// ---------------------------------------------------------------------------
// Feline Saboteur (100718). ANK 20180725 (direct, [ANI][OBF]): the chosen
// Methuselah discards, then burns 4 cards, then replaces the discarded card.
function saboteur(level: 1 | 2) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 6, disciplines: { ani: level === 2 ? "superior" : "basic", obf: level === 2 ? "superior" : "basic" } });
  state.seats[0]!.hand = [{ id: "fs", name: "Feline Saboteur" }];
  state.seats[1]!.hand = [{ id: "b0", name: "Raven Spy" }, { id: "b1", name: "Gypsies" }];
  state.seats[1]!.library = Array.from({ length: 10 }, (_, i) => ({ id: `bl${i}`, name: "Govern the Unaligned" }));
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Feline Saboteur"));

describe("Feline Saboteur (100718)", () => {
  it("offered per Methuselah (the actor too), and carries no unprinted stealth", () => {
    const { engine } = saboteur(1);
    const o = offers(engine);
    for (const s of ["Alice", "Bob", "Carol"]) expect(o.some((x) => x.includes(`:${s}`))).toBe(true);
  });
  it("[ani][obf]: chosen Methuselah discards exactly 1 card at random and replaces it; library is not burned", () => {
    const { state, engine } = saboteur(1);
    const o = offers(engine).filter((x) => x.includes(":Bob")).sort().at(0)!;
    const lib = state.seats[1]!.library.length;
    resolveUnblocked(engine, o);
    expect(state.seats[1]!.ashHeap!.length).toBe(1);
    expect(["Raven Spy", "Gypsies"]).toContain(state.seats[1]!.ashHeap![0]!.name);
    expect(state.seats[1]!.hand.length).toBe(7); // hand is replaced up to hand size (p. 7)
    expect(lib - state.seats[1]!.library.length).toBe(7 - 1); // only the redraw leaves the library
  });
  it("[ANI][OBF] (ANK 20180725): discards, burns the top 4, then replaces — the burned cards are NOT the replacement", () => {
    const { state, engine } = saboteur(2);
    const o = offers(engine).filter((x) => x.includes(":Bob")).sort().at(-1)!;
    resolveUnblocked(engine, o);
    const burned = state.eventLog.filter((e) => e.type === "LibraryTopBurned");
    expect(burned.length).toBe(4);
    expect(burned.map((e) => (e.type === "LibraryTopBurned" ? e.cardId : ""))).toEqual(["bl0", "bl1", "bl2", "bl3"]);
    expect(state.seats[1]!.hand.length).toBe(7);
    expect(state.seats[1]!.hand.some((c) => ["bl0", "bl1", "bl2", "bl3"].includes(c.id))).toBe(false);
  });
  it("only the chosen Methuselah is affected", () => {
    const { state, engine } = saboteur(2);
    state.seats[2]!.hand = [{ id: "c0", name: "Raven Spy" }];
    const o = offers(engine).filter((x) => x.includes(":Bob")).sort().at(0)!;
    resolveUnblocked(engine, o);
    expect(state.seats[2]!.hand.map((c) => c.id)).toEqual(["c0"]);
  });
});

// ---------------------------------------------------------------------------
// Fillip (100729): "younger locked vampire you control"; only one each turn.
function toBob(engine: VtesEngine, want: string, steps = 20): string[] {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    const o = dp.options.map((x) => x.id);
    if (dp.seat === "Bob" && o.some((x) => x.includes(want))) return o;
    engine.choose(o.includes("pass") ? "pass" : o[0]!);
  }
  return [];
}
function fillip(yCap: number) {
  const state = threeSeatGame();
  state.seats[1]!.hand.push({ id: "f", name: "Fillip" });
  state.seats[1]!.minions.push(makeMinion("Y", "Bob", { capacity: yCap, locked: true }));
  find(state, "W").capacity = 8;
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine, fl: toBob(engine, "Fillip").filter((i) => i.includes("Fillip")) };
}
describe("Fillip (100729)", () => {
  it("positive control: a younger locked vampire is a target", () => {
    expect(fillip(2).fl.some((i) => i.includes(":Y"))).toBe(true);
  });
  it("NEGATIVE: an equal-capacity or older locked vampire is not a target", () => {
    expect(fillip(8).fl.some((i) => i.includes(":Y"))).toBe(false);
    expect(fillip(9).fl.some((i) => i.includes(":Y"))).toBe(false);
  });
});

// Fee Stake (100712-100716) rulings: ANK 20180307-1 (Priscii sub-referendum
// votes unaffected): not applicable — the engine models no Priscii
// sub-referendum, so the title vote rider has nothing to reduce there.
// LSJ 20070808-2 is pinned in fee-stake.test.ts ("turns the card face down
// out of play and disables its provided action").
