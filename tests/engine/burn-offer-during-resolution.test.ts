/**
 * A burn during an action's resolution can push a Reform Body offer above
 * the action frame. Closing the action popped the TOP frame — the offer —
 * and left the action to resolve again forever (gen-13 self-play game 7388:
 * Nephandus burning a torpid vampire whose controller held Reform Body).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "./fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function setup(reformInHand: boolean): VtesEngine {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.phase = "minion";
  const stats = testRegistry["Nephandus"]!.allyEntry!("basic");
  const neph = makeAlly("neph", "Alice", stats.life, { name: "Nephandus", strength: stats.strength, bleedAmount: stats.bleed });
  neph.attached.push({ card: { id: "neph", name: "Nephandus" }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats[0]!.minions.push(neph);
  const victim = find(state, "M");
  Object.assign(victim, { inTorpor: true, blood: 0, disciplines: { ...(victim.disciplines ?? {}), vic: "basic" } });
  state.seats[1]!.hand = reformInHand ? [{ id: "rb", name: "Reform Body" }] as GameState["seats"][number]["hand"] : [];
  return new VtesEngine(state, testRegistry);
}

function burnTorpid(engine: VtesEngine): string[] {
  const act = engine.decision()!.options.find((o) => o.id.startsWith("act:Nephandus:neph:") && o.id.includes("M"));
  expect(act, "Nephandus offers to burn the torpid M").toBeDefined();
  runTrace(engine, [["Alice", act!.id]]);
  const windows: string[] = [];
  for (let i = 0; i < 60; i++) {
    const d = engine.decision();
    if (!d) break;
    windows.push(d.window);
    if (d.window === "minion.wouldBurn" || !engine.state.frames.some((f) => f.kind === "action")) break;
    const pass = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => !o.id.startsWith("block:")) ?? d.options[0]!;
    runTrace(engine, [[d.seat, pass.id]]);
  }
  return windows;
}

describe("a burn offer raised while an action resolves", () => {
  it("the action closes and Bob is asked about Reform Body", () => {
    const engine = setup(true);
    const windows = burnTorpid(engine);
    expect(windows.at(-1)).toBe("minion.wouldBurn");
    expect(engine.state.frames.some((f) => f.kind === "action")).toBe(false);
  });
  it("control: with no Reform Body in hand, the torpid vampire burns", () => {
    const engine = setup(false);
    burnTorpid(engine);
    expect(engine.state.seats[1]!.minions.some((m) => m.id === "M")).toBe(false);
  });
});
