/**
 * "If this minion does not block, burn N blood" on a minion that left play
 * before the action resolved crashed the engine ("unknown minion", gen-13
 * self-play game 8921). A minion not in play has no blood to burn.
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "./fixtures.ts";

function bleedingWithPenaltyOn(minionGone: boolean): { engine: VtesEngine; blood: () => number | undefined } {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  const bleed = engine.decision()!.options.find((o) => o.id.startsWith("bleed:"))!;
  engine.choose(bleed.id);
  const bob = engine.state.seats[1]!;
  const victim = bob.minions[0]!;
  const start = victim.blood;
  const af = engine.state.frames.find((f) => f.kind === "action") as unknown as { notBlockPenalties: unknown[] };
  af.notBlockPenalties.push({ minion: victim.id, amount: 1, blockedAfterRegistration: false });
  if (minionGone) bob.minions = bob.minions.filter((m) => m.id !== victim.id);
  for (let i = 0; i < 200 && engine.state.frames.some((f) => f.kind === "action"); i++) {
    const d = engine.decision();
    if (!d) break;
    const pass = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => !o.id.startsWith("block:")) ?? d.options[0]!;
    engine.choose(pass.id);
  }
  return { engine, blood: () => bob.minions.find((m) => m.id === victim.id)?.blood ?? (minionGone ? undefined : start) };
}

describe("a not-block blood penalty on a minion that left play", () => {
  it("resolves the action without crashing", () => {
    const { engine } = bleedingWithPenaltyOn(true);
    expect(engine.state.frames.some((f) => f.kind === "action")).toBe(false);
  });
  it("control: on a minion still in play, it burns the blood", () => {
    const state = threeSeatGame();
    const before = state.seats[1]!.minions[0]!.blood;
    const { engine } = bleedingWithPenaltyOn(false);
    expect(engine.state.seats[1]!.minions[0]!.blood).toBe(before - 1);
  });
});
