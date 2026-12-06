import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { capacity: 6, blood: 4, locked: false });
  actor.attached.push({
    card: { id: "trophy", name: "Trophy: Diablerie" },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry["Trophy: Diablerie"]!.trophy!.statics(undefined as never, actor),
    tags: ["Trophy: Diablerie"],
  });
  const victim = state.seats[1]!.minions.find((minion) => minion.id === "W")!;
  Object.assign(victim, { inTorpor: true, blood: 1, capacity: 3 });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function drive(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind !== "turn"); i++) {
    const dp = engine.decision();
    if (!dp) throw new Error(`no decision in ${state.frames.map((frame) => frame.kind)}`);
    const pick = dp.options.find((option) => option.id.endsWith(":for")) ??
      dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "strike:hand") ??
      dp.options.find((option) => option.id.startsWith("choice:"));
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((option) => option.id)}`);
    engine.choose(pick.id);
  }
}

describe("Trophy: Diablerie (102029)", () => {
  it("adds 2 stealth, prevents the blood hunt, then burns after the successful action", () => {
    const { state, actor, engine } = game();
    engine.choose("diablerize:V1:W");
    const af = state.frames.find((frame) => frame.kind === "action");
    if (af?.kind !== "action") throw new Error("no diablerie action");
    expect(currentStealth(state, af.actionId)).toBe(2);

    drive(engine, state);

    expect(state.eventLog.some((event) => event.type === "DiablerieCommitted")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === actor.id)).toBe(true);
    expect(actor.attached.some((permanent) => permanent.card.id === "trophy")).toBe(false);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "trophy")).toBe(true);
  });

  it("retrieves a Red List trophy before the blood hunt and burns every copy afterward [LSJ 20050222]", () => {
    const { state, actor, engine } = game();
    const victim = state.seats[1]!.minions.find((minion) => minion.id === "W")!;
    victim.redList = true;
    state.seats[0]!.library.push({ id: "retrieved-trophy", name: "Trophy: Diablerie" });
    engine.choose("diablerize:V1:W");
    drive(engine, state);

    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(false);
    expect(actor.attached.filter((permanent) => permanent.card.name === "Trophy: Diablerie")).toHaveLength(0);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "trophy")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "retrieved-trophy")).toBe(true);
    expect(state.seats[0]!.library.some((card) => card.id === "retrieved-trophy")).toBe(false);
  });

  it("does not burn when the diablerie action is blocked", () => {
    const { state, actor, engine } = game();
    const blocker = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
    blocker.attached.push({
      card: { id: "intercept", name: "intercept" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 3 },
      tags: [],
    });
    engine.choose("diablerize:V1:W");
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id === "block:M")) {
        engine.choose("block:M");
        break;
      }
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    drive(engine, state);

    expect(state.eventLog.some((event) => event.type === "DiablerieCommitted")).toBe(false);
    expect(actor.attached.some((permanent) => permanent.card.id === "trophy")).toBe(true);
  });
});
