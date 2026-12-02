import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentBleed, vampireCircle, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const target = state.seats[1]!.minions.find((m) => m.id === "M")!;
  target.inTorpor = true;
  const circle = vampireCircle(target);
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { clan: "Blood Brother", chosenCircle: circle, blood: 3, locked: false });
  state.seats[0]!.hand.push({ id: "heel", name: "Achilles' Heel" });
  const tf = state.frames[0]!;
  if (tf.kind === "turn") {
    tf.phase = "master";
    tf.masterActionsLeft = 1;
  }
  const engine = new VtesEngine(state, testRegistry);
  return { state, target, actor, circle, engine };
}

function play(engine: VtesEngine, target: string, circle: string): void {
  const play = engine.decision()!.options.find((option) =>
    option.kind === "playCard" && option.params["target"] === target && option.params["circle"] === circle);
  expect(play).toBeDefined();
  runTrace(engine, [["Alice", play!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
}

describe("Achilles' Heel (100017)", () => {
  it("gives +1 bleed only to Blood Brothers of the chosen circle while the target is in torpor", () => {
    const { state, target, actor, circle, engine } = game();
    play(engine, target.id, circle);
    expect(target.attached.some((entry) => entry.card.id === "heel" && entry.circle === circle)).toBe(true);
    engine.choose("bleed:V1");
    const af = state.frames.find((frame) => frame.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentBleed(state, af)).toBe(2);

    actor.clan = "Ventrue";
    expect(currentBleed(state, af)).toBe(1);
    actor.clan = "Blood Brother";
    actor.chosenCircle = "named:Chicago";
    expect(currentBleed(state, af)).toBe(1);
    actor.chosenCircle = circle;
    target.inTorpor = false;
    expect(currentBleed(state, af)).toBe(1);
  });

  it("lets any ready minion burn the card as a directed action", () => {
    const { state, target, circle, engine } = game();
    play(engine, target.id, circle);
    const option = "act:Achilles' Heel:heel:V1";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    expect(engine.decision()!.options.some((candidate) => candidate.id === "act:Achilles' Heel:heel:M")).toBe(false);
    engine.choose(option);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((candidate) => candidate.id === "pass")!.id);
    }
    expect(target.attached.some((entry) => entry.card.id === "heel")).toBe(false);
  });

  it("cannot be put on your own vampire", () => {
    const { actor, engine } = game();
    expect(engine.decision()!.options.some((option) =>
      option.kind === "playCard" && option.params["target"] === actor.id)).toBe(false);
  });

  it("keeps unmarked vampires in distinct individual circles", () => {
    const first = makeMinion("same-1", "Alice", { nonUnique: true });
    const second = makeMinion("same-2", "Alice", { nonUnique: true });
    expect(vampireCircle(first)).not.toBe(vampireCircle(second));
  });
});
