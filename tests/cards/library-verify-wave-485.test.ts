/**
 * Wave 485 — ruling-named tests for Forearm Block (100763, group G00153)
 * and the burn-to-discount clause of Focus the Blood (100753).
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

/** Alice's V1 bleeds, Bob's M blocks; combat live, close range. */
function inCombat(card: string, v1: Partial<MinionState> = {}, m: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 2, ...v1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 2, ...m });
  state.seats[0]!.hand.push({ id: "wave", name: card });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  combat(state)!.range = "close";
  return { state, engine };
}

function walk(engine: VtesEngine, state: GameState, want: string): void {
  for (let i = 0; i < 24 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pick =
      dp.options.find((o) => o.id.startsWith(want)) ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
}

const damageTo = (state: GameState, minion: string): number[] =>
  state.eventLog
    .filter((e) => e.type === "DamageInflicted" && e.minion === minion)
    .map((e) => (e as unknown as { amount: number }).amount);

describe("Forearm Block (100763) — G00153 prevention rulings", () => {
  it("RTR 20041202: with fewer points of damage than the prevention, all of it is prevented", () => {
    const { state, engine } = inCombat("Forearm Block", {}, { strength: 1 });
    walk(engine, state, "play:Forearm Block");
    expect(damageTo(state, "V1")).toEqual([1]);
    expect(state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1")).toBe(true);
    expect(find(state, "V1").blood).toBe(5);
  });

  it("CONTROL: without the card the same 1-point strike lands", () => {
    const { state, engine } = inCombat("Forearm Block", {}, { strength: 1 });
    // Never play the card: strike and pass only.
    for (let i = 0; i < 24 && combat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(find(state, "V1").blood).toBe(4);
  });

  it("ANK 20200318 / LSJ 20001114: only the NEXT hand strike is covered — unused points do not carry over", () => {
    // Printed: "prevent 2 damage from the opposing minion's next hand strike
    // this round". The pool is one strike's worth, so a spent pool is
    // gone: after M's 1-damage strike has resolved nothing is left.
    const { state, engine } = inCombat("Forearm Block", {}, { strength: 1 });
    walk(engine, state, "play:Forearm Block");
    const cf = combat(state);
    if (cf) expect(cf.preventHandStrike?.acting ?? 0).toBe(0);
    expect(damageTo(state, "V1")).toEqual([1]);
    expect(find(state, "V1").blood).toBe(5);
  });
});

describe("Focus the Blood (100753) — burn the card to cut a combat card's cost", () => {
  function setup(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Banu Haqim", blood: 4 });
    state.seats[0]!.hand.push({ id: "fb", name: "Focus the Blood" });
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") tf.phase = "minion";
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 30 && !combat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "bleed:V1") ??
        dp.options.find((o) => o.id === "block:W") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return { state, engine };
  }
  const opts = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
  function settle(engine: VtesEngine, state: GameState, id: string): void {
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const dp = engine.decision();
      if (!dp) return;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
  }

  it("is offered once the card is on the vampire; using it burns the card and adds a 1-blood discount for that vampire only", () => {
    const { state, engine } = setup();
    expect(opts(engine).some((i) => i.startsWith("ability:Focus the Blood"))).toBe(false); // not yet in play
    settle(engine, state, opts(engine).find((i) => i.startsWith("play:Focus the Blood"))!);
    // Walk back to Alice's beforeRange impulse.
    for (let i = 0; i < 10 && engine.decision()?.seat !== "Alice"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    const ab = opts(engine).find((i) => i.startsWith("ability:Focus the Blood") && i.endsWith(":discount"));
    expect(ab).toBeDefined();
    runTrace(engine, [["Alice", ab!]]);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fb")).toBe(false);
    const mods = combat(state)!.playCostMods;
    expect(mods).toHaveLength(1);
    expect(mods[0]).toMatchObject({ amount: -1, pays: "blood", once: true, minionId: "V1" });
    expect(mods[0]!.cardTypes).toEqual(["combat"]);
  });
});
