import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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

function findWindow(engine: VtesEngine, window: string) {
  for (let i = 0; i < 100; i++) {
    const decision = engine.decision();
    if (!decision) return null;
    if (decision.window === window) return decision;
    const pass = decision.options.find((option) => option.kind === "pass");
    engine.choose((pass ?? decision.options[0]!).id);
  }
  return null;
}

describe("Amaranth (100043)", () => {
  it("diablerizes the opposing vampire instead of torpor and vanishes if torpor is prevented", () => {
    const { state, victim, engine } = game();
    const dp = findWindow(engine, "torpor");
    expect(dp).not.toBeNull();
    expect(dp!.options.some((option) =>
      option.kind === "playCard" && option.name === "Amaranth" && option.params["target"] === "W")).toBe(true);

    const pending = victim.torporPending!;
    delete victim.torporPending;
    expect(engine.decision()!.options.some((option) => option.kind === "playCard" && option.name === "Amaranth")).toBe(false);
    victim.torporPending = pending;
    const legal = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.name === "Amaranth" && option.params["target"] === "W");
    expect(legal).toBeDefined();
    engine.choose(legal!.id);
    for (let i = 0; i < 50 && state.seats[1]!.minions.some((minion) => minion.id === "W"); i++) {
      const decision = engine.decision();
      if (!decision) break;
      expect(decision.options.some((option) => option.id.startsWith("play:Rebirth"))).toBe(false);
      const pass = decision.options.find((option) => option.kind === "pass");
      engine.choose((pass ?? decision.options[0]!).id);
    }
    expect(state.seats[1]!.minions.some((minion) => minion.id === "W")).toBe(false);
    expect(state.seats[1]!.ashHeap?.some((card) => card.id === "W")).toBe(true);
  });

  it("requires a vampire able to commit diablerie and not itself going to torpor", () => {
    const { state, actor, engine } = game();
    actor.bloodCursed = true;
    const blocked = findWindow(engine, "torpor");
    expect(blocked === null || !blocked.options.some((option) =>
      option.kind === "playCard" && option.name === "Amaranth")).toBe(true);
    actor.bloodCursed = false;
    actor.torporPending = { other: "W" };
    expect(engine.decision()!.options.some((option) => option.kind === "playCard" && option.name === "Amaranth")).toBe(false);
  });
});
