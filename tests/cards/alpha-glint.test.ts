import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity: 5, blood: 3, disciplines: { ani: "superior", for: "superior" } });
  state.seats[0]!.hand.push({ id: "ag", name: "Alpha Glint" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, engine };
}

function walkTo(engine: VtesEngine, window: string): string[] {
  for (let i = 0; i < 16; i++) {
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

function playOut(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "combat"); i++) {
    const decision = engine.decision();
    if (!decision) return;
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id.startsWith("strike:"));
    if (!pick) return;
    engine.choose(pick.id);
  }
}

describe("Alpha Glint (100040)", () => {
  it("basic ends combat at strike resolution", () => {
    const { state, actor, engine } = game();
    walkTo(engine, "combat.chooseStrike");
    engine.choose("play:Alpha Glint:basic:V1:ag");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    playOut(engine, state);
    expect(actor.blood).toBe(2);
    expect(state.frames.some((frame) => frame.kind === "combat")).toBe(false);
  });

  it("superior is usable before range and ends combat, but not after range", () => {
    const { state, engine } = game();
    const before = walkTo(engine, "combat.beforeRange");
    expect(before).toContain("play:Alpha Glint:superior:V1:ag");
    engine.choose("play:Alpha Glint:superior:V1:ag");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    playOut(engine, state);
    expect(state.frames.some((frame) => frame.kind === "combat")).toBe(false);

    const later = game();
    const options = walkTo(later.engine, "combat.chooseStrike");
    expect(options.some((id) => id.startsWith("play:Alpha Glint:superior"))).toBe(false);
  });

  it("bars allies and older vampires but allows equal or younger capacity", () => {
    const older = game();
    older.state.seats[1]!.minions.find((minion) => minion.id === "M")!.capacity = 6;
    expect(walkTo(older.engine, "combat.chooseStrike").some((id) => id.startsWith("play:Alpha Glint"))).toBe(false);

    const ally = game();
    ally.state.seats[1]!.minions.find((minion) => minion.id === "M")!.kind = "ally";
    expect(walkTo(ally.engine, "combat.chooseStrike").some((id) => id.startsWith("play:Alpha Glint"))).toBe(false);

    const younger = game();
    younger.state.seats[1]!.minions.find((minion) => minion.id === "M")!.capacity = 4;
    expect(walkTo(younger.engine, "combat.chooseStrike").some((id) => id.startsWith("play:Alpha Glint"))).toBe(true);

    const equal = game();
    expect(walkTo(equal.engine, "combat.chooseStrike").some((id) => id.startsWith("play:Alpha Glint"))).toBe(true);
  });
});
