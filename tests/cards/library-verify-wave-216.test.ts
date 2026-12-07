/**
 * Wave 216 — Bone Spur (100237), RTR 19960112:
 *   "Must be played before strike resolution and damage prevention in order
 *    to affect the current strike. (can be played after both strikes have
 *    been chosen)"
 * Positive: offered at combat.beforeResolution (both strikes chosen) and the
 * current hand strike is aggravated. Negative: not offered once damage
 * resolution has begun, and without the card the strike is mended.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function setup(cards: string[]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 5, capacity: 5, strength: 1 });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5, capacity: 5, strength: 1 });
  cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `w216${i}`, name }));
  state.seats[0]!.library.push({ id: "lib1", name: "Dodge" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
/** Walk (pass, else hand strike) to a window; returns its option ids. */
function walkTo(engine: VtesEngine, window: string, limit = 60): string[] {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.window === window) return dp.options.map((o) => o.id);
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return [];
}
function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
}

describe("Bone Spur (100237) — RTR 19960112: playable after both strikes are chosen", () => {
  it("RTR 19960112: offered at combat.beforeResolution and aggravates the current hand strike", () => {
    const { state, engine } = setup(["Bone Spur"]);
    const opts = walkTo(engine, "combat.beforeResolution");
    expect(opts.some((o) => o.startsWith("play:Bone Spur:basic"))).toBe(true);
    // Both strikes are already chosen at this point.
    expect(combat(state)!.step).toBe("beforeResolution");
    runTrace(engine, [["Alice", opts.find((o) => o.startsWith("play:Bone Spur:basic"))!]]);
    finish(engine, state);
    const m = find(state, "M");
    const dmg = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(dmg).toHaveLength(1);
    expect(dmg[0]).toMatchObject({ amount: 1, aggravated: true });
    expect(m.inTorpor).toBe(true);
  });

  it("RTR 19960112 (negative): without Bone Spur the same hand strike is mended", () => {
    const { state, engine } = setup([]);
    walkTo(engine, "combat.beforeResolution");
    finish(engine, state);
    const m = find(state, "M");
    const dmg = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(dmg[0]).toMatchObject({ amount: 1, aggravated: false });
    expect(m.inTorpor).toBe(false);
  });

  it("RTR 19960112 (negative): not offered once damage resolution has begun", () => {
    const { state, engine } = setup(["Bone Spur"]);
    const opts = walkTo(engine, "combat.damageResolution");
    // That window may not even open; if it does, Bone Spur is not in it.
    expect(opts.some((o) => o.startsWith("play:Bone Spur"))).toBe(false);
    expect(combat(state)?.step).not.toBe("beforeResolution");
  });
});
