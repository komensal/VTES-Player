import { describe, expect, it } from "vitest";
import { handSizeOf, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

describe("Aggressive Tactics (100026)", () => {
  it("costs 2 pool, reduces only the chosen Methuselah's hand size, and any vampire can burn it", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "at", name: "Aggressive Tactics" });
    state.seats[1]!.minions.push(makeAlly("A", "Bob", 2));
    const turn = state.frames[0]!;
    if (turn.kind === "turn") {
      turn.phase = "master";
      turn.masterActionsLeft = 1;
    }
    const engine = new VtesEngine(state, testRegistry);
    const plays = engine.decision()!.options.flatMap((option) =>
      option.kind === "playCard" && option.card === "at" ? [option] : []);
    expect(plays.map((option) => option.params["targetSeat"]).sort()).toEqual(["Alice", "Bob", "Carol"]);
    runTrace(engine, [
      ["Alice", plays.find((option) => option.params["targetSeat"] === "Bob")!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(state.seats[0]!.pool).toBe(8);
    expect(handSizeOf(state, "Bob")).toBe(6);
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(state.seats[1]!.permanents.find((entry) => entry.card.id === "at")?.controller).toBe("Alice");

    if (turn.kind === "turn") turn.seat = "Bob";
    const burn = "act:Aggressive Tactics:at:burn:W";
    expect(engine.decision()!.options.some((option) => option.id === burn)).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id === "act:Aggressive Tactics:at:burn:A")).toBe(false);
    engine.choose(burn);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action" || frame.kind === "blockAttempt"); i++) {
      const decision = engine.decision()!;
      engine.choose(decision.options.find((option) => option.id === "pass")!.id);
    }
    expect(state.seats[1]!.permanents.some((entry) => entry.card.id === "at")).toBe(false);
    expect(handSizeOf(state, "Bob")).toBe(7);
  });
});
