/**
 * Wave 166 — the missing [abo] [REFLEX] frenzy cancel on Predator's
 * Transformation and Taking the Skin: Minion (found by the wave-165 sweep).
 * Printed: "[abo] [REFLEX] Cancel a frenzy card played on this vampire as
 * it is played." The cancelled card's cost is still paid [ANK 20260216].
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function combat(state: GameState): VtesEngine {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 30; i++) {
    if (state.frames.some((f) => f.kind === "combat")) break;
    const dp = engine.decision();
    if (!dp) break;
    const want =
      dp.options.find((o) => o.id === "bleed:V1") ??
      dp.options.find((o) => o.id === "block:W") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, want.id]]);
  }
  return engine;
}

function settle(engine: VtesEngine, stop: () => boolean, limit = 40): void {
  for (let i = 0; i < limit; i++) {
    if (stop()) return;
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
}

function frenzyCancel(canceller: string, v1Disc: Record<string, string>): { before: number; after: number; offered: boolean } {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "cx", name: canceller });
  state.seats[1]!.hand.push({ id: "fx", name: "Terror Frenzy" });
  const v1 = state.seats[0]!.minions.find((m) => m.id === "V1")!;
  Object.assign(v1, { disciplines: { ...v1.disciplines, ...v1Disc }, sect: "anarch", clan: "Salubri antitribu" });
  const w = state.seats[1]!.minions.find((m) => m.id === "W")!;
  Object.assign(w, { disciplines: { ...w.disciplines, ani: "basic" } });
  const engine = combat(state);
  settle(engine, () => ids(engine).some((i) => i.startsWith("play:Terror Frenzy")), 12);
  const play = ids(engine).find((i) => i.startsWith("play:Terror Frenzy"));
  expect(play, "Terror Frenzy was never offered").toBeDefined();
  const before = w.blood;
  runTrace(engine, [["Bob", play!]]);
  const cancel = ids(engine).find((i) => i.startsWith(`play:${canceller}`));
  if (!cancel) return { before, after: w.blood, offered: false };
  runTrace(engine, [["Alice", cancel]]);
  settle(engine, () => !state.frames.some((f) => f.kind === "cardPlay"), 10);
  return { before, after: w.blood, offered: true };
}

describe("[abo] [REFLEX] frenzy cancel on the two action modifiers", () => {
  it.each(["Predator's Transformation", "Taking the Skin: Minion"])(
    "%s cancels a frenzy card played on its vampire; the cost is still paid",
    (name) => {
      const r = frenzyCancel(name, { abo: "basic" });
      expect(r.offered).toBe(true);
      expect(r.after).toBe(r.before - 1);
    },
  );

  it.each(["Predator's Transformation", "Taking the Skin: Minion"])(
    "negative space: %s without Abomination is not offered",
    (name) => {
      expect(frenzyCancel(name, {}).offered).toBe(false);
    },
  );
});
