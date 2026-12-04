import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(withSecondAmulet = false) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { disciplines: {}, blood: 8 });
  actor.attached.push({
    card: { id: "am1", name: "Amulet of Temporal Perception" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [],
  });
  if (withSecondAmulet) {
    actor.attached.push({
      card: { id: "am2", name: "Amulet of Temporal Perception" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
    });
  }
  state.seats[0]!.hand.push({ id: "ctf", name: "Cheat the Fates" });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function resolveAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 50 && state.frames.some((frame) => frame.kind === "action" || frame.kind === "cardPlay"); i++) {
    const decision = engine.decision();
    if (!decision) return;
    const pass = decision.options.find((option) => option.id === "pass");
    engine.choose((pass ?? decision.options[0]!).id);
  }
}

describe("Amulet of Temporal Perception (100048)", () => {
  it("plays a card requiring Temporis as basic for 1 blood without granting superior", () => {
    const { state, actor, engine } = game();
    const abilities = engine.decision()!.options.filter((option) =>
      option.id.startsWith("ability:Amulet of Temporal Perception:am1"));
    expect(abilities.length).toBeGreaterThan(0);
    expect(abilities.some((option) => option.id.includes("superior"))).toBe(false);
    engine.choose(abilities[0]!.id);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(actor.blood).toBe(4);
    expect(state.eventLog.some((event) => event.type === "ActionAnnounced" && event.cardName === "Cheat the Fates")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "CardPlayed" && event.cardId === "ctf" && event.mode === "basic")).toBe(true);
    resolveAction(engine, state);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("a second copy allows a second use in the same turn [ANK 20230316]", () => {
    const { state, actor, engine } = game(true);
    engine.choose(engine.decision()!.options.find((option) =>
      option.id.startsWith("ability:Amulet of Temporal Perception:am1"))!.id);
    resolveAction(engine, state);
    expect(actor.attached.find((entry) => entry.card.id === "am1")!.usedThisTurn).toBe(true);
    expect(actor.attached.find((entry) => entry.card.id === "am2")!.usedThisTurn).toBeUndefined();
    actor.locked = false;
    state.seats[0]!.hand.push({ id: "history", name: "Summon History" });
    const second = engine.decision()!.options.find((option) =>
      option.id.startsWith("ability:Amulet of Temporal Perception:am2"));
    expect(second).toBeDefined();
    engine.choose(second!.id);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(actor.blood).toBe(0);
    expect(state.eventLog.some((event) => event.type === "ActionAnnounced" && event.cardName === "Summon History")).toBe(true);
  });

  it("uses Temporis alone for a multi-discipline card instead of inventing the other one", () => {
    const { state, engine } = game();
    state.seats[0]!.hand.push({ id: "tangle", name: "Tangle Atropos' Hand" });
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const option = engine.decision()!.options.find((candidate) =>
      candidate.id.startsWith("ability:Amulet of Temporal Perception") && candidate.label.includes("Tangle"));
    expect(option).toBeDefined();
    engine.choose(option!.id);
    expect(state.eventLog.some((event) => event.type === "CardPlayed" && event.cardId === "tangle" && event.discipline === "tem")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "CardPlayed" && event.cardId === "tangle" && event.discipline === "pot")).toBe(false);
  });
});
