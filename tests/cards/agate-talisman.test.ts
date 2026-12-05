import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Agate Talisman";
const ABILITY = "ability:Agate Talisman:ag:vote";

function equipGame(capacity: number) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity, blood: 3 });
  state.seats[0]!.hand.push({ id: "ag", name: CARD });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function playEquipment(engine: VtesEngine): void {
  const option = engine.decision()!.options.find((candidate) =>
    candidate.kind === "playCard" && candidate.card === "ag");
  expect(option).toBeDefined();
  runTrace(engine, [
    ["Alice", option!.id],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function referendumGame(capacity: number) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity, blood: 3 });
  actor.attached.push({
    card: { id: "ag", name: CARD },
    locked: false,
    usedThisPhase: false,
    statics: { ...(testRegistry[CARD]!.permanentStatics ?? {}) },
    tags: [CARD],
  });
  state.seats[0]!.hand.push({ id: "dc", name: "Domain Challenge" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "play:Domain Challenge:basic:V1:dc"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, engine };
}

describe("Agate Talisman (100024)", () => {
  it("any vampire may equip it (the card says usable, not requires) and holds only one [LSJ 20030607]", () => {
    const allowed = equipGame(4);
    playEquipment(allowed.engine);
    expect(allowed.actor.attached.some((entry) => entry.card.id === "ag")).toBe(true);
    allowed.state.seats[0]!.hand.push({ id: "ag2", name: CARD });
    expect(allowed.engine.decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "ag2")).toBe(false);

    const small = equipGame(3);
    expect(small.engine.decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "ag")).toBe(true);
  });

  it("locks before votes are cast to give the bearer +1 vote", () => {
    const { state, actor, engine } = referendumGame(4);
    expect(engine.decision()!.options.some((option) => option.id === ABILITY)).toBe(true);
    engine.choose(ABILITY);
    expect(actor.attached.find((entry) => entry.card.id === "ag")!.locked).toBe(true);
    const referendum = state.frames.find((frame) => frame.kind === "referendum");
    if (referendum?.kind !== "referendum") throw new Error("no referendum");
    expect(referendum.minionVoteGrants?.V1).toEqual({ any: 1, for: 0, against: 0 });
    expect(engine.decision()!.options.some((option) => option.id === ABILITY)).toBe(false);
  });

  it("cannot be used after votes or ballots have been cast", () => {
    const { engine } = referendumGame(4);
    runTrace(engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(engine.decision()!.options.some((option) => option.id === ABILITY)).toBe(false);
  });

  it("a bearer below 4 can hold it but cannot use the vote [LSJ 20030607]", () => {
    const { actor, engine } = referendumGame(3);
    expect(actor.attached.some((entry) => entry.card.id === "ag")).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id === ABILITY)).toBe(false);
  });
});
