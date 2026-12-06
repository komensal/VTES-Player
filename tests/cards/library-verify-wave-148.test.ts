import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Anesthetic Touch (100066): "Only usable at close range. [aus] Strike: dodge.
// [obe] Strike: hand strike. Combat ends immediately after the resolution of
// this strike. [OBE] As [obe] above, with first strike." LSJ 20011210-1..3.
function game(disciplines: Record<string, string>) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity: 5, blood: 3, disciplines });
  state.seats[0]!.hand.push({ id: "at", name: "Anesthetic Touch" });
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

const inCombat = (state: GameState) => state.frames.some((frame) => frame.kind === "combat");

describe("Anesthetic Touch (100066)", () => {
  it("offers obe (hand strike) and aus (dodge) modes at close range", () => {
    const { engine } = game({ obe: "inferior", aus: "inferior" });
    const ids = walkTo(engine, "combat.chooseStrike").filter((id) => id.includes("Anesthetic Touch"));
    expect(ids.length).toBe(2);
  });

  it("obe mode is a hand strike that ends combat after resolution", () => {
    const { state, engine } = game({ obe: "inferior" });
    const ids = walkTo(engine, "combat.chooseStrike").filter((id) => id.includes("Anesthetic Touch"));
    expect(ids.length).toBe(1);
    engine.choose(ids[0]!);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    for (let i = 0; i < 30 && inCombat(state); i++) {
      const d = engine.decision();
      if (!d) break;
      engine.choose((d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id.startsWith("strike:")) ?? d.options[0]!).id);
    }
    expect(inCombat(state)).toBe(false);
  });

  it("aus mode is a dodge only: it does not end combat", () => {
    const { state, engine } = game({ aus: "inferior" });
    const ids = walkTo(engine, "combat.chooseStrike").filter((id) => id.includes("Anesthetic Touch"));
    expect(ids.length).toBe(1);
    engine.choose(ids[0]!);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(inCombat(state)).toBe(true);
  });

  it("is not offered without obe or aus", () => {
    const { engine } = game({ ani: "inferior" });
    expect(walkTo(engine, "combat.chooseStrike").some((id) => id.includes("Anesthetic Touch"))).toBe(false);
  });

  it("superior obe (OBE) is offered as its own mode", () => {
    const { engine } = game({ obe: "superior" });
    const ids = walkTo(engine, "combat.chooseStrike").filter((id) => id.includes("Anesthetic Touch"));
    expect(ids.some((id) => id.includes(":superior:"))).toBe(true);
  });
});
