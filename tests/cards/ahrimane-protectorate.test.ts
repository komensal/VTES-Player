import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentIntercept, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Ahrimane Protectorate";

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

function walkToOption(engine: VtesEngine, id: string, limit = 16): boolean {
  for (let i = 0; i < limit; i++) {
    const decision = engine.decision();
    if (!decision) return false;
    if (decision.options.some((option) => option.id === id)) return true;
    const pass = decision.options.find((option) => option.id === "pass");
    if (!pass) return false;
    engine.choose(pass.id);
  }
  return false;
}

function inPlay(state: GameState, engine: VtesEngine): void {
  engine.putPermanentInPlay({
    card: { id: "ap", name: CARD },
    seat: "Alice",
    controller: "Alice",
    attachTo: null,
    statics: {},
    tags: [CARD],
  });
}

describe("Ahrimane Protectorate (100028)", () => {
  it("is a +1 stealth action that enters play and offers a 1-blood unlock", () => {
    const state = threeSeatGame();
    const actor = state.seats[0]!.minions[0]!;
    Object.assign(actor, { clan: "Ahrimane", blood: 3 });
    state.seats[0]!.hand.push({ id: "ap", name: CARD });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "ap");
    expect(play).toBeDefined();
    runTrace(engine, [
      ["Alice", play!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "ap")).toBe(true);
    expect(actor.locked).toBe(true);
    engine.choose("choice:Ahrimane Protectorate:ap:unlockAfterResolution:yes");
    expect(actor.blood).toBe(2);
    expect(actor.locked).toBe(false);
  });

  it("does not fail an action against another Methuselah's ally", () => {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    state.seats[1]!.minions.push(makeAlly("BA", "Bob", 2));
    state.seats[1]!.hand.push({ id: "br", name: "Bum's Rush" });
    const engine = new VtesEngine(state, testRegistry);
    inPlay(state, engine);
    const foreign = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "br" && option.id.includes(":BA:"));
    expect(foreign).toBeDefined();
    engine.choose(foreign!.id);
    runTrace(engine, [
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
    ]);
    expect(engine.decision()!.options.some((option) => option.id === "ability:Ahrimane Protectorate:ap:fail")).toBe(false);
  });

  it("burns to fail an action against your ally", () => {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    state.seats[0]!.minions.push(makeAlly("A", "Alice", 2));
    state.seats[1]!.hand.push({ id: "br", name: "Bum's Rush" });
    const engine = new VtesEngine(state, testRegistry);
    inPlay(state, engine);
    const own = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "br" && option.id.includes(":A:"));
    expect(own).toBeDefined();
    engine.choose(own!.id);
    expect(walkToOption(engine, "ability:Ahrimane Protectorate:ap:fail")).toBe(true);
    engine.choose("ability:Ahrimane Protectorate:ap:fail");
    expect(state.frames.some((frame) => frame.kind === "action")).toBe(false);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "ap")).toBe(false);
    expect(state.frames.some((frame) => frame.kind === "combat")).toBe(false);
  });

  it("burns during an action against you to give your Ahrimane +1 intercept", () => {
    const state = threeSeatGame();
    const actor = state.seats[0]!.minions[0]!;
    actor.clan = "Ahrimane";
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Carol";
    state.seats[2]!.minions[0]!.attached.push({
      card: { id: "stealth", name: "Test Stealth" },
      locked: false,
      usedThisPhase: false,
      statics: { stealth: 1 },
      tags: [],
    });
    const engine = new VtesEngine(state, testRegistry);
    inPlay(state, engine);
    runTrace(engine, [
      ["Carol", "bleed:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    const af = action(state);
    expect(currentIntercept(state, af.actionId, actor.id)).toBe(0);
    const ability = "ability:Ahrimane Protectorate:ap:intercept:V1";
    expect(engine.decision()!.options.some((option) => option.id === ability)).toBe(true);
    engine.choose(ability);
    expect(currentIntercept(state, af.actionId, actor.id)).toBe(1);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "ap")).toBe(false);
  });
});
