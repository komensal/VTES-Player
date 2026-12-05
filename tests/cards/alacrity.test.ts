import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(mode: "basic" | "superior") {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { disciplines: { cel: mode }, blood: 4 });
  state.seats[0]!.hand.push({ id: "al", name: "Alacrity" });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

function combat(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat");
  return frame;
}

function giveScope(state: GameState): void {
  state.seats[1]!.minions.find((minion) => minion.id === "M")!.attached.push({
    card: { id: "scope", name: "Scope" },
    locked: false,
    usedThisPhase: false,
    statics: { intercept: 1 },
    tags: [],
  });
}

describe("Alacrity (100036)", () => {
  it("superior gives +1 stealth and an optional maneuver in the first round after a block", () => {
    const { state, actor, engine } = game("superior");
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "play:Alacrity:superior:V1:al"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    expect(actor.blood).toBe(2);
    giveScope(state);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(combat(state).round).toBe(1);
    // "…during the FIRST ROUND of the resulting combat": not a combat-long credit.
    expect(combat(state).firstRoundCredits?.acting.maneuver).toBe(1);
    expect(combat(state).maneuverCredits.acting).toBe(0);
  });

  it("basic gives +1 stealth without a maneuver", () => {
    const { state, engine } = game("basic");
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "play:Alacrity:basic:V1:al"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    giveScope(state);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    expect(combat(state).maneuverCredits.acting).toBe(0);
  });
});
