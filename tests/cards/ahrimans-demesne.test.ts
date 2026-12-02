import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function intoCombat(withUndeadPersistence = false) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { blood: 4, disciplines: { obt: "superior" } });
  const opponent = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
  opponent.blood = 0;
  state.seats[0]!.hand.push({ id: "ad", name: "Ahriman's Demesne" });
  if (withUndeadPersistence) state.seats[1]!.hand.push({ id: "up", name: "Undead Persistence" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, opponent, engine };
}

function combat(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat");
  return frame;
}

function walkTo(engine: VtesEngine, window: string): string[] {
  for (let i = 0; i < 16; i++) {
    const decision = engine.decision();
    if (!decision) return [];
    if (decision.window === window) return decision.options.map((option) => option.id);
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id === "strike:hand") ??
      decision.options.find((option) => option.id.startsWith("strike:"));
    if (!pick) return [];
    engine.choose(pick.id);
  }
  return [];
}

function settleCard(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function playOut(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "combat"); i++) {
    const decision = engine.decision();
    if (!decision) return;
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id === "strike:hand") ??
      decision.options.find((option) => option.id.startsWith("strike:"));
    if (!pick) return;
    engine.choose(pick.id);
  }
}

describe("Ahriman's Demesne (100027)", () => {
  it("requires long range and a round after the first, then basic still sends the opponent to torpor", () => {
    const { state, actor, opponent, engine } = intoCombat();
    Object.assign(combat(state), { round: 1, range: "long" });
    expect(walkTo(engine, "combat.chooseStrike").some((id) => id.startsWith("play:Ahriman's Demesne"))).toBe(false);
    combat(state).round = 2;
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Ahriman's Demesne"))).toBe(true);
    combat(state).range = "close";
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Ahriman's Demesne"))).toBe(false);
    combat(state).range = "long";
    engine.choose("play:Ahriman's Demesne:basic:V1:ad");
    settleCard(engine);
    expect(actor.blood).toBe(2);
    playOut(engine, state);
    expect(state.seats[1]!.minions.some((minion) => minion.id === opponent.id)).toBe(true);
    expect(opponent.inTorpor || opponent.torporPending !== undefined).toBe(true);
  });

  it("superior burns instead of torpor and opens no Undead Persistence window [LSJ 20040608]", () => {
    const { state, opponent, engine } = intoCombat(true);
    Object.assign(combat(state), { round: 2, range: "long" });
    walkTo(engine, "combat.chooseStrike");
    engine.choose("play:Ahriman's Demesne:superior:V1:ad");
    settleCard(engine);
    playOut(engine, state);
    expect(state.seats[1]!.minions.some((minion) => minion.id === opponent.id)).toBe(false);
    expect(state.eventLog.some((event) => event.type === "CardPlayed" && event.cardId === "up")).toBe(false);
  });
});
