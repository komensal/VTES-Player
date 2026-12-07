import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function addHunter(state: GameState, controller: "Alice" | "Bob", id = "hunter"): MinionState {
  const stats = testRegistry["Abyssal Hunter"]!.allyEntry!(null);
  const m = makeAlly(id, controller, stats.life, {
    name: "Abyssal Hunter",
    strength: stats.strength,
    bleedAmount: stats.bleed,
  });
  m.attached.push({
    card: { id, name: "Abyssal Hunter" },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  });
  state.seats.find((seat) => seat.id === controller)!.minions.push(m);
  return m;
}

function enterCombat(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:hunter"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

describe("Abyssal Hunter (100014)", () => {
  it("inflicts 1 environmental damage as a directed action", () => {
    const state = threeSeatGame();
    addHunter(state, "Alice");
    const engine = new VtesEngine(state, testRegistry);
    const option = "act:Abyssal Hunter:hunter:M";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    engine.choose(option);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((candidate) => candidate.id === "pass")!.id);
    }
    expect(state.seats[1]!.minions.find((minion) => minion.id === "M")!.blood).toBe(1);
    expect(state.eventLog.some((event) => event.type === "DamageInflicted" && event.minion === "M" && event.source === null)).toBe(true);
  });

  it("inflicts 1 damage on its controller's ready vampire during unlock", () => {
    const state = threeSeatGame();
    const vampire = state.seats[0]!.minions[0]!;
    vampire.blood = 2;
    addHunter(state, "Alice");
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    expect(vampire.blood).toBe(1);
  });

  it("PIB 20110818: burns from ranged aggravated damage even when prevention is available", () => {
    const state = threeSeatGame();
    const hunter = addHunter(state, "Bob");
    state.seats[0]!.minions[0]!.blood = 4;
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    for (let i = 0; i < 30 && engine.decision()!.window !== "combat.chooseStrike"; i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    const cf = state.frames.find((frame) => frame.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.range = "long";
    cf.preventCreditsFirstRound.opposing = 1;
    engine.chooseAbilityDamageStrike("V1", "Test Ranged Aggressive", 1, true, true);
    engine.choose("strike:hand");
    engine.decision(); // resolve the pending damage packet and its burn hook
    expect(state.seats[1]!.minions.some((minion) => minion.id === hunter.id)).toBe(false);
  });

  it("survives ordinary non-aggravated close-range damage", () => {
    const state = threeSeatGame();
    const hunter = addHunter(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    for (let i = 0; i < 20 && engine.decision()!.window !== "combat.chooseStrike"; i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    engine.choose("strike:hand");
    engine.choose("strike:hand");
    expect(state.seats[1]!.minions.some((minion) => minion.id === hunter.id)).toBe(true);
  });
});
