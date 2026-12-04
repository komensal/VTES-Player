import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { blood: 3, disciplines: { chi: "superior" } });
  state.seats[0]!.hand.push({ id: "am", name: "Amria" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, engine };
}

function combat(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat");
  return frame;
}

function walkTo(engine: VtesEngine, window: string): string[] {
  for (let i = 0; i < 20; i++) {
    const decision = engine.decision();
    if (!decision) return [];
    if (decision.window === window) return decision.options.map((option) => option.id);
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id.startsWith("strike:"));
    if (!pick) return [];
    engine.choose(pick.id);
  }
  return [];
}

describe("Amria (100047)", () => {
  it("basic maneuvers only from close to long range", () => {
    const { state, engine } = game();
    combat(state).range = "close";
    const options = walkTo(engine, "combat.range");
    expect(options).toContain("play:Amria:basic:V1:am");
    engine.choose("play:Amria:basic:V1:am");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(combat(state).range).toBe("long");

    const alreadyLong = game();
    combat(alreadyLong.state).range = "long";
    expect(walkTo(alreadyLong.engine, "combat.range").some((id) => id.startsWith("play:Amria:basic"))).toBe(false);
  });

  it("superior dodges and grants a per-round press only to end combat [TOM 19960521]", () => {
    const { state, engine } = game();
    walkTo(engine, "combat.chooseStrike");
    engine.choose("play:Amria:superior:V1:am");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(combat(state).strikes.acting?.dodge).toBe(true);
    expect(combat(state).presses.acting).toBe(1);
    expect(combat(state).pressesCombat.acting).toBe(0);
    const press = walkTo(engine, "combat.press");
    expect(press).toContain("press:end");
    expect(press).not.toContain("press:continue");
  });
});
