/**
 * Wave 197 — uncontrolled-blood locations and Arcanum Chapterhouse
 * (3.81 Arcane Library, 3.82 Arcanum Chapterhouse, 3.95 Art Museum).
 * None of the three has a ruling on record (rules:lookup, "brak wpisu").
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function loc(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] };
}

function influence(name: string, clan: string, other: string): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  alice.permanents.push(loc("loc1", name));
  alice.uncontrolled.push({ card: makeMinion("T", "Alice", { clan, blood: 0, capacity: 5 }), counters: 2 });
  alice.uncontrolled.push({ card: makeMinion("O", "Alice", { clan: other, blood: 0, capacity: 5 }), counters: 0 });
  const frame = state.frames[0]!;
  if (frame.kind !== "turn") throw new Error("fixture");
  frame.phase = "influence";
  frame.transfersLeft = 0;
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Art Museum (100095)", () => {
  it("locks in the influence phase to add 1 blood to a Toreador in the uncontrolled region", () => {
    const { state, engine } = influence("Art Museum", "Toreador", "Ventrue");
    const ids = engine.decision()!.options.filter((o) => o.id.startsWith("ability:Art Museum"));
    expect(ids.map((o) => o.id)).toEqual(["ability:Art Museum:loc1:T"]); // not the Ventrue
    runTrace(engine, [["Alice", "ability:Art Museum:loc1:T"]]);
    const alice = state.seats[0]!;
    expect(alice.uncontrolled.find((u) => u.card.id === "T")!.counters).toBe(3);
    expect(alice.uncontrolled.find((u) => u.card.id === "O")!.counters).toBe(0);
    expect(alice.permanents[0]!.locked).toBe(true);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Art Museum"))).toBe(false);
  });

  it("NEGATIVE: no Toreador uncontrolled → no ability offered", () => {
    const { engine } = influence("Art Museum", "Ventrue", "Brujah");
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Art Museum"))).toBe(false);
  });

  it("NEGATIVE: a Tremere is not a legal target (Arcane Library's clan)", () => {
    const { engine } = influence("Art Museum", "Tremere", "Ventrue");
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Art Museum"))).toBe(false);
  });
});

describe("Arcane Library (100081)", () => {
  it("NEGATIVE: no Tremere uncontrolled → no ability offered", () => {
    const { engine } = influence("Arcane Library", "Toreador", "Ventrue");
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Arcane Library"))).toBe(false);
  });

  it("NEGATIVE: not offered outside the influence phase", () => {
    const { state, engine } = influence("Arcane Library", "Tremere", "Ventrue");
    const frame = state.frames[0]!;
    if (frame.kind !== "turn") throw new Error("fixture");
    frame.phase = "master";
    frame.masterActionsLeft = 1;
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Arcane Library"))).toBe(false);
  });
});

describe("Arcanum Chapterhouse, Alexandria (100082) — Ⓓ burn by any minion", () => {
  it("an opponent's minion burns it as a directed action; success burns the card", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    state.seats[0]!.permanents.push(loc("ac", "Arcanum Chapterhouse, Alexandria"));
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id === "act:Arcanum Chapterhouse, Alexandria:ac:burn:W")).toBe(true);
    runTrace(engine, [
      ["Bob", "act:Arcanum Chapterhouse, Alexandria:ac:burn:W"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.permanents).toHaveLength(0);
  });
});
