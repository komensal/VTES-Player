/**
 * Where a strength bonus came from (owner request, 2026-12-22).
 *
 * The screen shows a combatant's strength, but a +2 with no name on it is
 * a mystery ("did pressing take it off?"). The engine now records, as
 * `CombatStrengthChanged`, how much each card moved either strength — read
 * from the SAME function the strike is dealt with, so the ledger cannot
 * disagree with the damage.
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, {
    sect: "anarch",
    blood: 4,
    disciplines: { ani: "basic", chi: "basic", pot: "basic" },
  });
  state.seats[0]!.hand.push({ id: "ad", name: "Adhocracy" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("CombatStrengthChanged", () => {
  it("names the modifier that promised the acting minion strength, before any combat exists", () => {
    const { state, engine } = game();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Adhocracy:basic:V1:strength:ad"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const ledger = state.eventLog.filter((e) => e.type === "CombatStrengthChanged");
    expect(ledger).toEqual([
      { type: "CombatStrengthChanged", minion: "V1", delta: 1, source: "Adhocracy" },
    ]);
  });

  it("records nothing for a card that moves no strength", () => {
    const { state, engine } = game();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      // The bleed modifier half of the same card: +1 bleed, no strength.
      ["Alice", "play:Adhocracy:basic:V1:bleed:ad"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "CombatStrengthChanged")).toBe(false);
  });
});
