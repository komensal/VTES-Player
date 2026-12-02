import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Al's Army Apparatus";

function game(withWeapon: boolean) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.clan = "Brujah";
  state.seats[0]!.hand.push({ id: "aa", name: CARD });
  state.seats[0]!.library.push({ id: "filler", name: "Conditioning" });
  if (withWeapon) state.seats[0]!.library.push({ id: "gun", name: ".44 Magnum" });
  state.seats[0]!.library.push({ id: "other", name: "Conditioning" });
  const turn = state.frames[0]!;
  if (turn.kind === "turn") {
    turn.phase = "master";
    turn.masterActionsLeft = 1;
  }
  const engine = new VtesEngine(state, testRegistry);
  const play = engine.decision()!.options.find((option) =>
    option.kind === "playCard" && option.card === "aa");
  expect(play).toBeDefined();
  runTrace(engine, [
    ["Alice", play!.id],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
  ]);
  return { state, engine };
}

function locked(state: GameState): boolean {
  const entry = state.seats[0]!.permanents.find((candidate) => candidate.card.id === "aa");
  if (!entry) throw new Error("no Al's Army Apparatus");
  return entry.locked;
}

describe("Al's Army Apparatus (100035)", () => {
  it("locks in the minion phase to move a weapon to hand and shuffle", () => {
    const { state, engine } = game(true);
    engine.choose("ability:Al's Army Apparatus:aa:search");
    const options = engine.decision()!.options;
    expect(options.some((option) => option.id === "choice:Al's Army Apparatus:aa:searchWeapon:gun")).toBe(true);
    expect(options.some((option) => option.id === "choice:Al's Army Apparatus:aa:searchWeapon:other")).toBe(false);
    expect(options.some((option) => option.id === "choice:Al's Army Apparatus:aa:searchWeapon:none")).toBe(true);
    engine.choose("choice:Al's Army Apparatus:aa:searchWeapon:gun");
    expect(state.seats[0]!.hand.some((card) => card.id === "gun")).toBe(true);
    expect(state.seats[0]!.library.some((card) => card.id === "gun")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);
    expect(locked(state)).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id === "ability:Al's Army Apparatus:aa:search")).toBe(false);
  });

  it("requires the printed Brujah clan", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Ventrue";
    state.seats[0]!.hand.push({ id: "aa", name: CARD });
    const turn = state.frames[0]!;
    if (turn.kind === "turn") {
      turn.phase = "master";
      turn.masterActionsLeft = 1;
    }
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "aa")).toBe(false);
  });

  it("allows finding nothing and still shuffles", () => {
    const { state, engine } = game(false);
    engine.choose("ability:Al's Army Apparatus:aa:search");
    expect(engine.decision()!.options.some((option) => option.id === "choice:Al's Army Apparatus:aa:searchWeapon:none")).toBe(true);
    engine.choose("choice:Al's Army Apparatus:aa:searchWeapon:none");
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);
    expect(locked(state)).toBe(true);
  });
});
