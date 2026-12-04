import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  actor.attached.push({
    card: { id: "amb", name: "Ambulance" },
    locked: false,
    usedThisPhase: false,
    statics: { burnIfActionBlockedAgain: true },
    tags: ["vehicle"],
  });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

function walkTo(engine: VtesEngine, window: string): void {
  for (let i = 0; i < 100; i++) {
    const decision = engine.decision();
    if (!decision) return;
    if (decision.window === window) return;
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id.startsWith("strike:")) ?? decision.options[0]!;
    engine.choose(pick.id);
  }
}

function continueAfterCombat(state: GameState, engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "play:Conditioning:basic:V1:c1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  action(state).declinedBlocks = ["Carol"];
  walkTo(engine, "action.afterResolution");
  engine.choose("ability:Ambulance:amb:continue");
}

describe("Ambulance (100045)", () => {
  it("continues with modifiers and prior declines, then burns if blocked again", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    walkTo(engine, "action.effects");
    const af = action(state);
    expect(af.step).toBe("A");
    expect(af.reopenBlocks).toBe(true);
    expect(af.declinedBlocks).toEqual(["Carol"]);
    expect(currentBleed(state, af)).toBe(3);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:W"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(state.seats[0]!.minions[0]!.attached.some((entry) => entry.card.id === "amb")).toBe(false);
  });

  it("resolves successfully without burning if nobody blocks again", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    const af = action(state);
    for (let i = 0; i < 50 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = engine.decision();
      if (!decision) break;
      const pass = decision.options.find((option) => option.id === "pass");
      engine.choose((pass ?? decision.options[0]!).id);
    }
    expect(af.resolvedSuccess).toBe(true);
    expect(state.seats[0]!.minions[0]!.attached.some((entry) => entry.card.id === "amb")).toBe(true);
  });

  it("burns an incapacitated imbued, but fizzles if the equipment is gone at resolution", () => {
    const { state, engine } = game();
    state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    engine.choose("act:Ambulance:amb:burn:imb");
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = engine.decision()!;
      engine.choose(decision.options.find((option) => option.id === "pass")!.id);
    }
    expect(state.seats[1]!.minions.some((minion) => minion.id === "imb")).toBe(false);

    const second = game();
    second.state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    second.engine.choose("act:Ambulance:amb:burn:imb");
    second.engine.burnPermanent("amb");
    for (let i = 0; i < 30 && second.state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = second.engine.decision()!;
      second.engine.choose(decision.options.find((option) => option.id === "pass")!.id);
    }
    expect(second.state.seats[1]!.minions.some((minion) => minion.id === "imb")).toBe(true);
  });
});
