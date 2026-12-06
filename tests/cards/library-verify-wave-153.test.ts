/**
 * Wave 153 — Bear's Skin (100145) "Only usable before range is determined."
 * The spec had no range gate, so the card was offered in later windows.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function game(level: "basic" | "superior"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { ani: level, pro: level }, blood: 4, strength: 1 });
  Object.assign(find(state, "M"), { blood: 4, strength: 1 });
  state.seats[0]!.hand.push({ id: "bs", name: "Bear's Skin" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Bear's Skin — only before range is determined", () => {
  for (const level of ["basic", "superior"] as const) {
    it(`${level}: offered before range, not once range is determined`, () => {
      const { engine } = game(level);
      let dp = engine.decision()!;
      expect(dp.window).toBe("combat.beforeRange");
      expect(dp.options.some((o) => o.id.startsWith(`play:Bear's Skin:${level}`))).toBe(true);
      // Walk (passing) until the window changes, then it must be gone.
      for (let i = 0; i < 12 && dp.window === "combat.beforeRange"; i++) {
        runTrace(engine, [[dp.seat, "pass"]]);
        dp = engine.decision()!;
      }
      expect(dp.window).not.toBe("combat.beforeRange");
      expect(dp.options.some((o) => o.id.startsWith("play:Bear's Skin"))).toBe(false);
    });
  }
});

describe("Bear's Skin — never offered in any later combat window", () => {
  it("walks every window after before-range and never offers it", () => {
    const { engine } = game("superior");
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window !== "combat.beforeRange") {
        seen.push(dp.window);
        expect(dp.options.some((o) => o.id.startsWith("play:Bear's Skin"))).toBe(false);
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(seen).toContain("combat.chooseStrike");
  });
});
