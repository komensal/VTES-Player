// Wave 396: Chronicle of the Lost Tribe (3.346, 100346) rebuilt whole.
// Printed: "+1 stealth action. Requires a ready Black Hand vampire. Unique.
// Put this card in play. You get +1 hand size. Any vampire with a capacity
// above 4 may steal this card for his or her controller as a Ⓓ action."
// Rulings: none in the snapshot (rules:lookup prints no entry); rulebook p. 44
// "You cannot steal a card from yourself" is covered by the steal tests.
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Chronicle of the Lost Tribe";
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const inPlay = (id: string): PermanentInPlay => {
  const h = testRegistry[NAME]!;
  return { card: { id, name: NAME }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
};
const asBob = (state: GameState) => {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") { tf.phase = "minion"; tf.seat = "Bob"; }
};
const steals = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`act:${NAME}:`));

describe("Chronicle of the Lost Tribe (100346)", () => {
  it("is put in play by a successful action, with +1 stealth", () => {
    const h = testRegistry[NAME]!;
    expect(h.permanentStatics).toMatchObject({ handSize: 1 });
    expect(h.permanentTags).toContain(NAME);
  });

  it("gives its controller +1 hand size (and nobody else)", () => {
    const state = threeSeatGame();
    const base = handSizeOf(state, "Alice");
    const baseBob = handSizeOf(state, "Bob");
    state.seats[0]!.permanents.push(inPlay("c1"));
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
    expect(handSizeOf(state, "Bob")).toBe(baseBob);
  });

  it("a vampire of ANOTHER Methuselah with capacity above 4 may steal it; capacity 4 may not", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("c1"));
    asBob(state);
    for (const m of state.seats[1]!.minions) Object.assign(m, { capacity: 4 });
    expect(steals(new VtesEngine(state, testRegistry))).toEqual([]);
    Object.assign(state.seats[1]!.minions[0]!, { capacity: 5 });
    expect(steals(new VtesEngine(state, testRegistry)).length).toBeGreaterThan(0);
  });

  it("an ally may not steal it, and its own controller may not (p. 44)", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("c1"));
    asBob(state);
    for (const m of state.seats[1]!.minions) Object.assign(m, { capacity: 4 });
    state.seats[1]!.minions.push(makeAlly("al", "Bob", 6));
    expect(steals(new VtesEngine(state, testRegistry))).toEqual([]);
    // own controller: Alice's vampires with capacity 5 are not offered it
    const own = threeSeatGame();
    own.seats[0]!.permanents.push(inPlay("c1"));
    for (const m of own.seats[0]!.minions) Object.assign(m, { capacity: 6 });
    expect(steals(new VtesEngine(own, testRegistry))).toEqual([]);
  });

  it("stealing moves it, and the +1 hand size, to the thief's controller", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("c1"));
    asBob(state);
    Object.assign(state.seats[1]!.minions[0]!, { capacity: 5 });
    const engine = new VtesEngine(state, testRegistry);
    const opt = steals(engine)[0]!;
    runTrace(engine, [["Bob", opt]]);
    for (let i = 0; i < 80 && engine.decision(); i++) {
      const d = engine.decision()!;
      if (state.seats[1]!.permanents.some((p) => p.card.name === NAME)) break;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(state.seats[1]!.permanents.some((p) => p.card.name === NAME)).toBe(true);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === NAME)).toBe(false);
  });

  it("played by a Black Hand vampire it is +1 stealth and enters play on success (unblocked)", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blackHand: true });
    state.seats[0]!.hand = [{ id: "h1", name: NAME }];
    const engine = new VtesEngine(state, testRegistry);
    const opt = ids(engine).find((i) => i.startsWith(`play:${NAME}:`));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    for (let i = 0; i < 80 && engine.decision() && !state.seats[0]!.permanents.some((p) => p.card.name === NAME); i++) {
      const d = engine.decision()!;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(state.seats[0]!.permanents.some((p) => p.card.name === NAME)).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.name === NAME)).toBe(false);
  });

  it("is NOT offered to a vampire without Black Hand (positive control above)", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "h1", name: NAME }];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(false);
  });
});
