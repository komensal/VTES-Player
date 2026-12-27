/**
 * A burned vampire is put in its owner's ash heap ONCE (p. 34; openspec siec-wartosci-v2, V5).
 *
 * A crypt card with ability text rides on its vampire as a self-attached entry (cryptSelfEntry), and a burn
 * emits PermanentBurned for every attached entry before MinionBurned files the vampire. Generation 1 and 2
 * self-play found the vampire filed twice (Marchesa Liliana, Garibaldi-Meucci Museum and Shroud of Decay then
 * offered the same card twice). Each kind of minion is pinned here: the whole ash heap, not one entry.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "./fixtures.ts";

const LENELLE = "Lenelle, Mambo of Birmingham (G6)";

function selfEntry(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: [] };
}

function withMinion(m: MinionState): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.seats.find((s) => s.id === "Alice")!.minions.push(m);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const heap = (state: GameState) =>
  (state.seats.find((s) => s.id === "Alice")!.ashHeap ?? []).map((c) => ({ id: c.id, name: c.name, crypt: c.crypt === true, snapshot: c.burntVampire !== undefined }));

describe("a burned minion's card is filed once", () => {
  it("a vampire with ability text: once, as the vampire (snapshot kept), its equipment beside it", () => {
    expect(testRegistry[LENELLE]?.cryptEntry?.()).toBeDefined();
    const { state, engine } = withMinion(makeMinion("L", "Alice", {
      name: LENELLE, owner: "Alice",
      attached: [selfEntry("L", LENELLE), { ...selfEntry("mag", ".44 Magnum") }],
    }));
    engine.burnMinion("L");
    expect(heap(state)).toEqual([
      { id: "mag", name: ".44 Magnum", crypt: false, snapshot: false },
      { id: "L", name: LENELLE, crypt: true, snapshot: true },
    ]);
  });

  it("a vampire with no ability text (no self entry): once, as before", () => {
    const { state, engine } = withMinion(makeMinion("V", "Alice", { name: "Plain Vampire", owner: "Alice" }));
    engine.burnMinion("V");
    expect(heap(state)).toEqual([{ id: "V", name: "Plain Vampire", crypt: true, snapshot: true }]);
  });

  it("an ally: once, filed through its self entry", () => {
    const { state, engine } = withMinion(makeAlly("al", "Alice", 2, { name: "Gargoyle Slave", owner: "Alice", attached: [selfEntry("al", "Gargoyle Slave")] }));
    engine.burnMinion("al");
    expect(heap(state)).toEqual([{ id: "al", name: "Gargoyle Slave", crypt: false, snapshot: false }]);
  });

  it("an action-created vampire (Abomination): once, as the plain action card [LSJ 20020115]", () => {
    const { state, engine } = withMinion(makeMinion("ab", "Alice", { name: "Abomination", owner: "Alice", actionCard: true, attached: [selfEntry("ab", "Abomination")] }));
    engine.burnMinion("ab");
    expect(heap(state)).toEqual([{ id: "ab", name: "Abomination", crypt: false, snapshot: false }]);
  });

  it("a token vampire: to the crypt, never the ash heap", () => {
    const { state, engine } = withMinion(makeMinion("tk", "Alice", {
      name: LENELLE, owner: "Alice", capacity: 1, nonUnique: true, crypt: true, attached: [selfEntry("tk", LENELLE)],
    }));
    engine.burnMinion("tk");
    expect(heap(state)).toEqual([]);
    expect(state.seats.find((s) => s.id === "Alice")!.crypt.filter((c) => c.id === "tk")).toHaveLength(1);
  });
});
