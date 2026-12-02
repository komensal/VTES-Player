import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentStealth, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Alia, God's Messenger";

function allyInPlay(state: GameState): MinionState {
  const stats = testRegistry[NAME]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id: "alia", name: NAME },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const ally = makeAlly("alia", "Alice", 2, {
    name: NAME,
    strength: 1,
    disciplines: { ...(stats.disciplines ?? {}) },
    attached: [self],
  });
  state.seats[0]!.minions.push(ally);
  return ally;
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

describe("Alia, God's Messenger (100039)", () => {
  it("requires two Gehenna events and enters with 2 life, 1 strength and 0 bleed", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "alia", name: NAME });
    expect(new VtesEngine(state, testRegistry).decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "alia")).toBe(false);
    state.seats[0]!.permanents.push(
      { card: { id: "g1", name: "Gehenna One" }, locked: false, usedThisPhase: false, statics: {}, tags: ["gehenna"] },
      { card: { id: "g2", name: "Gehenna Two" }, locked: false, usedThisPhase: false, statics: {}, tags: ["gehenna"] },
    );
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "alia");
    expect(play).toBeDefined();
    runTrace(engine, [
      ["Alice", play!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.minions.find((minion) => minion.id === "alia"))
      .toMatchObject({ kind: "ally", blood: 2, strength: 1, bleedAmount: 0 });
  });

  it("rescues its own vampire from torpor with +1 stealth and plays as independent with basic Aus/Obe", () => {
    const state = threeSeatGame();
    const ally = allyInPlay(state);
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { inTorpor: true }));
    const engine = new VtesEngine(state, testRegistry);
    expect(disciplinesOf(ally)).toEqual({ aus: "basic", obe: "basic" });
    expect(meetsRequirements(ally, { requiresSect: ["independent"] } as CardSpec)).toBe(true);
    engine.choose("act:Alia, God's Messenger:alia:rescue:V2");
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.minions.find((minion) => minion.id === "V2")!.inTorpor).toBe(false);
  });

  it("charges actions directed at her +1 pool and bars them at 1 pool", () => {
    const state = threeSeatGame();
    allyInPlay(state);
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    state.seats[1]!.hand.push({ id: "br", name: "Bum's Rush" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "br" && option.id.includes(":alia:"));
    expect(play).toBeDefined();
    engine.choose(play!.id);
    runTrace(engine, [
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
    ]);
    expect(state.seats[1]!.pool).toBe(9);

    const poor = threeSeatGame();
    allyInPlay(poor);
    const poorTurn = poor.frames[0]!;
    if (poorTurn.kind === "turn") poorTurn.seat = "Bob";
    poor.seats[1]!.pool = 1;
    poor.seats[1]!.hand.push({ id: "br", name: "Bum's Rush" });
    expect(new VtesEngine(poor, testRegistry).decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "br" && option.id.includes(":alia:"))).toBe(false);
  });
});
