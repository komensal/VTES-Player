/**
 * Wave 529 — Blackhorse Tanner (6234.200204). "Sabbat. Black Hand: Once each
 * turn, when you draw a card from your library, you may place that card on
 * the bottom of your library and draw a new card."
 * docs/redraw-once-design.md
 *
 * Rulings:
 * // ANK 20180719-4: covered below ("once during each player's turn").
 * // LSJ 20070322, ANK 20180807: not applicable — Black Hand is a printed
 * // trait of the crypt card, untouched by this ability.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { redactFor, VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Blackhorse Tanner (G3)";
const BURY = (card: string) => `choice:${NAME}:self:redraw:bury:${card}`;
const KEEP = `choice:${NAME}:self:redraw:keep`;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const offered = (e: VtesEngine) => ids(e).some((i) => i.includes(":redraw:"));

function setup(library: string[] = ["a", "b", "c", "d", "e"]) {
  const state: GameState = threeSeatGame();
  const v = state.seats[0]!.minions.find((m) => m.id === "V1")!;
  const card = testRegistry[NAME]!.cryptEntry!();
  v.attached.push({
    card: { id: "self", name: NAME }, controller: "Alice", owner: "Alice",
    locked: false, usedThisPhase: false, statics: card.statics, tags: card.tags,
  });
  state.seats[0]!.hand = [];
  state.seats[0]!.library = library.map((id) => ({ id, name: `Card ${id}` }));
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  const engine = new VtesEngine(state, testRegistry);
  const hand = () => state.seats[0]!.hand.map((c) => c.id);
  const lib = () => state.seats[0]!.library.map((c) => c.id);
  return { state, engine, v, hand, lib };
}

describe("Blackhorse Tanner (200204)", () => {
  it("may put the drawn card on the bottom and draw a new one", () => {
    const { engine, hand, lib } = setup();
    engine.drawCards("Alice", 1);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine)).toEqual([KEEP, BURY("a")]);
    engine.choose(BURY("a"));
    expect(hand()).toEqual(["b"]);
    expect(lib()).toEqual(["c", "d", "e", "a"]);
    // The new card is not offered again: once each turn.
    expect(offered(engine)).toBe(false);
  });

  it("keeping the card does not use up the turn's redraw", () => {
    const { engine, hand, lib } = setup();
    engine.drawCards("Alice", 1);
    engine.choose(KEEP);
    expect(hand()).toEqual(["a"]);
    expect(lib()).toEqual(["b", "c", "d", "e"]);
    engine.drawCards("Alice", 1);
    expect(ids(engine)).toEqual([KEEP, BURY("b")]);
  });

  it("ANK 20180719-4: once during each player's turn — spent until the next turn begins", () => {
    const { state, engine } = setup();
    engine.drawCards("Alice", 1);
    engine.choose(BURY("a"));
    engine.drawCards("Alice", 1);
    expect(offered(engine)).toBe(false);
    // Pass Alice's turn away; a new turn (another player's) restores it.
    const turns = () => state.eventLog.filter((e) => e.type === "TurnBegan").length;
    for (let i = 0; i < 100 && turns() === 0; i++) {
      const o = ids(engine);
      engine.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
    }
    expect(turns()).toBe(1);
    engine.drawCards("Alice", 1);
    expect(ids(engine).some((i) => i.startsWith(`choice:${NAME}:self:redraw:bury:`))).toBe(true);
  });

  it("asks before the next card of a longer draw is seen", () => {
    const { engine, hand, lib } = setup();
    engine.drawCards("Alice", 3);
    expect(hand()).toEqual(["a"]);
    engine.choose(BURY("a"));
    expect(hand()).toEqual(["b", "c", "d"]);
    expect(lib()).toEqual(["e", "a"]);
  });

  it("keeping continues the longer draw, and a later card may still be buried", () => {
    const { engine, hand, lib } = setup();
    engine.drawCards("Alice", 2);
    engine.choose(KEEP);
    expect(hand()).toEqual(["a", "b"]);
    engine.choose(BURY("b"));
    expect(hand()).toEqual(["a", "c"]);
    expect(lib()).toEqual(["d", "e", "b"]);
  });

  it("a refill to hand size stops at the offer and then completes", () => {
    const { state, engine, hand } = setup(["a", "b", "c", "d", "e", "f", "g", "h", "i"]);
    engine.drawUpToHandSize("Alice");
    expect(hand()).toEqual(["a"]);
    // A second request for the same refill adds nothing.
    engine.drawUpToHandSize("Alice");
    expect(hand()).toEqual(["a"]);
    engine.choose(BURY("a"));
    expect(hand()).toEqual(["b", "c", "d", "e", "f", "g", "h"]);
    expect(state.frames.some((f) => f.kind === "choice")).toBe(false);
  });

  it("a counted draw asks between its cards and then asks its own question", () => {
    const { state, engine, hand } = setup();
    engine.drawCardsThenChoice({ seat: "Alice", count: 2, cardName: "Hourglass of the Mind", cardId: "x", key: "top" });
    expect(hand()).toEqual(["a"]);
    engine.choose(KEEP);
    expect(hand()).toEqual(["a", "b"]);
    engine.choose(KEEP);
    expect(state.frames.at(-1)).toMatchObject({ kind: "choice", key: "top", params: { left: "2" } });
  });

  it("cards drawn without a pause (press step) are all offered on one question, one only", () => {
    const { engine, hand } = setup();
    engine.drawFromLibrary("Alice");
    engine.drawFromLibrary("Alice");
    expect(ids(engine)).toEqual([KEEP, BURY("a"), BURY("b")]);
    engine.choose(BURY("a"));
    expect(hand()).toEqual(["b", "c"]);
    expect(offered(engine)).toBe(false);
  });

  it("is answered before a question the drawing effect asks afterwards", () => {
    const { engine } = setup();
    engine.drawCards("Alice", 1);
    engine.raiseChoice({ seat: "Alice", cardName: "Later", cardId: "x", key: "later" });
    expect(ids(engine)).toContain(BURY("a"));
  });

  it("replaces a played card's replacement draw", () => {
    const { state, engine, hand } = setup();
    state.seats[0]!.hand = [{ id: "bond", name: "Bonding" }];
    engine.choose("bleed:V1");
    for (let i = 0; i < 40 && !offered(engine); i++) {
      const o = ids(engine);
      engine.choose(o.find((x) => x.startsWith("play:Bonding:")) ?? o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(ids(engine)).toContain(BURY("a"));
    engine.choose(BURY("a"));
    expect(hand()).toEqual(["b"]);
    for (let i = 0; i < 40 && state.frames.length > 1; i++) {
      const o = ids(engine);
      engine.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(true);
  });

  it("not offered for another Methuselah's draws", () => {
    const { state, engine } = setup();
    state.seats[1]!.library = [{ id: "z", name: "Z" }, { id: "y", name: "Y" }];
    engine.drawCards("Bob", 1);
    expect(offered(engine)).toBe(false);
    engine.drawCards("Alice", 1);
    expect(offered(engine)).toBe(true);
  });

  it("not offered while Blackhorse Tanner is in torpor", () => {
    const { engine, v, hand } = setup();
    v.inTorpor = true;
    engine.drawCards("Alice", 1);
    expect(hand()).toEqual(["a"]);
    expect(offered(engine)).toBe(false);
  });

  it("not offered when the library is empty after the draw", () => {
    const { engine } = setup(["a"]);
    engine.drawCards("Alice", 1);
    expect(offered(engine)).toBe(false);
  });

  it("the drawn card is hidden from the other Methuselahs", () => {
    const { state, engine } = setup();
    engine.drawCards("Alice", 1);
    const drawn = (seat: string) =>
      redactFor(state, seat).frames.find((f) => f.kind === "choice")!;
    expect(drawn("Alice")).toMatchObject({ params: { drawn: "a" } });
    expect(drawn("Bob")).toMatchObject({ params: { drawn: "" } });
    engine.choose(BURY("a"));
    expect(redactFor(state, "Bob").commandLog.at(-1)!.option).toBe("[hidden card selection]");
    expect(redactFor(state, "Alice").commandLog.at(-1)!.option).toBe(BURY("a"));
    const buried = redactFor(state, "Bob").eventLog.filter((e) => e.type === "CardBuried");
    expect(buried).toMatchObject([{ cardId: "" }]);
  });

  it("applies when a store-or-library draw is taken from the library, and the refill resumes", () => {
    const { engine, v, hand, lib } = setup(["a", "b", "c", "d", "e", "f", "g", "h", "i"]);
    v.attached.push({
      card: { id: "tarot", name: "Shilmulo Tarot" }, locked: false, usedThisPhase: false,
      statics: {}, tags: [], storedFaceUp: false, stored: [{ id: "stored", name: "Stored card" }],
    });
    v.clan = "Ravnos";
    engine.drawUpToHandSize("Alice");
    expect(ids(engine)).toContain("choice:Shilmulo Tarot:tarot:drawFrom:library");
    engine.choose("choice:Shilmulo Tarot:tarot:drawFrom:library");
    expect(hand()).toEqual(["a"]);
    engine.choose(BURY("a"));
    // Every further card of the refill asks the store again.
    let asked = 0;
    for (; asked < 10 && ids(engine).some((x) => x.includes(":drawFrom:")); asked++) {
      engine.choose("choice:Shilmulo Tarot:tarot:drawFrom:library");
    }
    expect(asked).toBe(6);
    expect(hand()).toEqual(["b", "c", "d", "e", "f", "g", "h"]);
    expect(lib()).toEqual(["i", "a"]);
  });
});
