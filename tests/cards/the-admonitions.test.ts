import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "The Admonitions";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { sect: "sabbat", blackHand: true });
  state.seats[0]!.hand.push({ id: "adm", name: CARD });
  state.seats[0]!.library.push(
    { id: "draw1", name: "Direct Intervention" },
    { id: "draw2", name: "Direct Intervention" },
    { id: "draw3", name: "Direct Intervention" },
  );
  const turn = state.frames[0]!;
  if (turn.kind === "turn") {
    turn.phase = "master";
    turn.masterActionsLeft = 1;
  }
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function play(engine: VtesEngine): void {
  const option = engine.decision()!.options.find((candidate) =>
    candidate.kind === "playCard" && candidate.card === "adm");
  expect(option).toBeDefined();
  runTrace(engine, [
    ["Alice", option!.id],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function entry(state: GameState): PermanentInPlay {
  const permanent = state.seats[0]!.permanents.find((candidate) => candidate.card.id === "adm");
  if (!permanent) throw new Error("The Admonitions is not in play");
  return permanent;
}

function enterDiscard(state: GameState): void {
  const turn = state.frames[0]!;
  if (turn.kind === "turn") turn.phase = "influence";
  const engine = new VtesEngine(state, testRegistry);
  const decision = engine.decision()!;
  engine.choose(decision.options.find((option) => option.id === "pass")!.id);
}

describe("The Admonitions (100023)", () => {
  it("locks to draw two cards for a ready Black Hand vampire", () => {
    const { state, engine } = game();
    play(engine);
    const before = state.seats[0]!.hand.length;
    engine.choose("ability:The Admonitions:adm:draw");
    expect(state.seats[0]!.hand).toHaveLength(before + 2);
    expect(state.seats[0]!.library).toHaveLength(0);
    expect(entry(state).locked).toBe(true);
  });

  it("locks to discard one chosen card and draws back up to hand size at once (p. 7: an effect that removes a card from hand)", () => {
    const { state, engine } = game();
    play(engine);
    // A full hand (7): the draw-up has exactly one card to draw back.
    for (let k = 0; state.seats[0]!.hand.length < 7; k++) state.seats[0]!.hand.push({ id: `pad${k}`, name: "Direct Intervention" });
    const libraryBefore = state.seats[0]!.library.length;
    const handBefore = state.seats[0]!.hand.length;
    engine.choose("ability:The Admonitions:adm:discard:c1");
    expect(state.seats[0]!.hand.some((card) => card.id === "c1")).toBe(false);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "c1")).toBe(true);
    expect(state.seats[0]!.library).toHaveLength(libraryBefore - 1);
    expect(state.seats[0]!.hand).toHaveLength(handBefore);
    expect(entry(state).locked).toBe(true);
  });

  it("still draws as much as possible from an empty library [LSJ 20060620]", () => {
    const { state, engine } = game();
    state.seats[0]!.library.length = 0;
    play(engine);
    const before = state.seats[0]!.hand.length;
    engine.choose("ability:The Admonitions:adm:draw");
    expect(state.seats[0]!.hand).toHaveLength(before);
    expect(entry(state).locked).toBe(true);
  });

  it("cannot draw a cancel during card.asPlayed [RTR 20040501]", () => {
    const { state, engine } = game();
    play(engine);
    const permanent = entry(state);
    const options = testRegistry[CARD]!.abilityOptions!(permanent, { seat: "Alice", minion: null }, {
      state,
      seat: "Alice",
      turnSeat: "Alice",
      window: "card.asPlayed",
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: null,
      registry: testRegistry,
    });
    expect(options).toEqual([]);
  });

  it("stays with the only Methuselah controlling a ready Sabbat vampire [LSJ 20031121]", () => {
    const { state, engine } = game();
    play(engine);
    enterDiscard(state);
    expect(entry(state).controller ?? "Alice").toBe("Alice");
  });

  it("passes counter-clockwise to the first ready Sabbat controller", () => {
    const { state, actor, engine } = game();
    play(engine);
    actor.sect = "camarilla";
    state.seats[1]!.minions[0]!.sect = "sabbat";
    state.seats[2]!.minions[0]!.sect = "sabbat";
    enterDiscard(state);
    expect(state.seats[0]!.permanents.some((permanent) => permanent.card.id === "adm")).toBe(false);
    const moved = state.seats[2]!.permanents.find((permanent) => permanent.card.id === "adm");
    expect(moved?.controller).toBe("Carol");
  });

  it("burns when nobody controls a ready Sabbat vampire", () => {
    const { state, actor, engine } = game();
    play(engine);
    actor.sect = "camarilla";
    enterDiscard(state);
    expect(state.seats.every((seat) => !seat.permanents.some((permanent) => permanent.card.id === "adm"))).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "adm")).toBe(true);
  });
});
