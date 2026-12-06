import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Amaranth (100043): "Only usable by a vampire who can commit diablerie. Only
// usable when the opposing vampire should go to torpor ... Not usable by a
// vampire being burned or going to torpor." The engine has no "being burned"
// pending state (burning is immediate), so the exercisable negatives are an
// actor already in torpor and an actor who cannot be ready.
function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  actor.blood = 4;
  const victim = state.seats[1]!.minions.find((minion) => minion.id === "W")!;
  state.seats[0]!.hand.push({ id: "am", name: "Amaranth" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  victim.capacity = 1;
  victim.blood = 0;
  return { state, actor, victim, engine };
}

function toTorporWindow(engine: VtesEngine) {
  for (let i = 0; i < 100; i++) {
    const decision = engine.decision();
    if (!decision) return null;
    if (decision.window === "torpor") return decision;
    const pass = decision.options.find((option) => option.kind === "pass");
    engine.choose((pass ?? decision.options[0]!).id);
  }
  return null;
}

const offersAmaranth = (engine: VtesEngine) =>
  engine.decision()!.options.some((option) => option.kind === "playCard" && option.name === "Amaranth");

describe("Amaranth — actor restrictions (wave 147)", () => {
  it("positive control: offered to a ready vampire who can diablerize", () => {
    const { engine } = game();
    expect(toTorporWindow(engine)).not.toBeNull();
    expect(offersAmaranth(engine)).toBe(true);
  });

  it("not offered when the actor is already in torpor", () => {
    const { actor, engine } = game();
    expect(toTorporWindow(engine)).not.toBeNull();
    actor.inTorpor = true;
    expect(offersAmaranth(engine)).toBe(false);
  });
});
