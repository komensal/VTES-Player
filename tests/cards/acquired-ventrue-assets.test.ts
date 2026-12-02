import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Acquired Ventrue Assets";

function setup(secondGiovanni: boolean) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { clan: "Giovanni", blood: 1 });
  if (secondGiovanni) {
    state.seats[0]!.minions.push(makeMinion("G2", "Alice", {
      clan: "Giovanni",
      blood: 0,
      inTorpor: true,
    }));
  }
  state.seats[0]!.hand.push({ id: "ava", name: CARD });
  const turn = state.frames[0]!;
  if (turn.kind === "turn") {
    turn.phase = "master";
    turn.masterActionsLeft = 1;
  }
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function play(engine: VtesEngine): void {
  const option = engine.decision()!.options.find((candidate) =>
    candidate.kind === "playCard" && candidate.card === "ava");
  expect(option).toBeDefined();
  runTrace(engine, [
    ["Alice", option!.id],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function entry(state: GameState): PermanentInPlay {
  const permanent = state.seats[0]!.permanents.find((candidate) => candidate.card.id === "ava");
  if (!permanent) throw new Error("Acquired Ventrue Assets is not in play");
  return permanent;
}

function drainAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "action" || frame.kind === "blockAttempt"); i++) {
    const decision = engine.decision()!;
    engine.choose(decision.options.find((option) => option.id === "pass")!.id);
  }
}

describe("Acquired Ventrue Assets (100019)", () => {
  it("enters with one blood per controlled Giovanni and requires a Giovanni to play", () => {
    const { state, engine } = setup(true);
    play(engine);
    expect(entry(state).counters).toBe(2);

    const without = setup(false);
    without.actor.clan = "Ventrue";
    expect(without.engine.decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "ava")).toBe(false);
  });

  it("moves one blood to your Giovanni even in torpor, once per master phase", () => {
    const { state, engine } = setup(true);
    state.seats[1]!.minions[0]!.clan = "Giovanni";
    play(engine);
    const abilities = engine.decision()!.options.flatMap((option) =>
      option.kind === "useAbility" && option.source === "ava" ? [option] : []);
    expect(abilities.map((option) => option.params["target"])).toEqual(["V1", "G2"]);
    engine.choose(abilities.find((option) => option.params["target"] === "G2")!.id);
    expect(state.seats[0]!.minions.find((minion) => minion.id === "G2")!.blood).toBe(1);
    expect(entry(state).counters).toBe(1);
    expect(engine.decision()!.options.some((option) =>
      option.kind === "useAbility" && option.source === "ava")).toBe(false);
  });

  it("burns itself after moving its last blood", () => {
    const { state, actor, engine } = setup(false);
    play(engine);
    const ability = engine.decision()!.options.find((option) =>
      option.kind === "useAbility" && option.source === "ava" && option.params["target"] === actor.id);
    engine.choose(ability!.id);
    expect(actor.blood).toBe(2);
    expect(state.seats[0]!.permanents.some((permanent) => permanent.card.id === "ava")).toBe(false);
  });

  it("can be burned by a non-Ventrue minion as a directed action, but not by a Ventrue", () => {
    const { state, engine } = setup(false);
    play(engine);
    runTrace(engine, [["Alice", "pass"]]);
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    state.seats[1]!.minions.find((minion) => minion.id === "W")!.clan = "Ventrue";
    const options = engine.decision()!.options;
    const burn = "act:Acquired Ventrue Assets:ava:burn:M";
    expect(options.some((option) => option.id === burn)).toBe(true);
    expect(options.some((option) => option.id === "act:Acquired Ventrue Assets:ava:burn:W")).toBe(false);
    engine.choose(burn);
    drainAction(engine, state);
    expect(state.seats[0]!.permanents.some((permanent) => permanent.card.id === "ava")).toBe(false);
  });
});
