/**
 * Wave 489 — Focus the Blood (100753) limits, Firebrand (100736) group G00158.
 *
 * Focus the Blood: "Only usable before range is determined. A vampire can play
 * only one Focus the Blood each combat."
 * G00158 (LSJ 20100129, ANK 20191228): a political action cannot be played if
 * the conditions for its terms cannot be met (uniqueness, no legal selection).
 * Firebrand: "An anarch may have only 1 Firebrand."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name]!;
  return {
    card: { id, name },
    locked: false,
    controller,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
  };
}

describe("Focus the Blood (100753) — one per combat, before range only", () => {
  function setup(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Banu Haqim", blood: 6, capacity: 8 });
    state.seats[0]!.hand.push({ id: "fb1", name: "Focus the Blood" }, { id: "fb2", name: "Focus the Blood" });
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
  const plays = (e: VtesEngine): string[] =>
    e.decision()?.options.map((o) => o.id).filter((i) => i.startsWith("play:Focus the Blood")) ?? [];
  function settle(engine: VtesEngine, state: GameState, id: string): void {
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const dp = engine.decision();
      if (!dp) return;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
  }

  it("CONTROL: before range the first copy is offered", () => {
    const { state, engine } = setup();
    expect(combat(state)).toBeDefined();
    expect(plays(engine).length).toBeGreaterThan(0);
  });

  it("a second copy is not offered in the same combat", () => {
    const { state, engine } = setup();
    settle(engine, state, plays(engine)[0]!);
    for (let i = 0; i < 10 && engine.decision()?.seat !== "Alice"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    expect(find(state, "V1").attached.some((p) => p.card.id === "fb1")).toBe(true);
    expect(combat(state)?.step).toBe("beforeRange");
    expect(engine.decision()?.seat).toBe("Alice");
    expect(plays(engine)).toEqual([]);
  });

  it("a second copy stays barred after the first was BURNED for its discount (the limit counts plays, not cards in play)", () => {
    const { state, engine } = setup();
    settle(engine, state, plays(engine)[0]!);
    for (let i = 0; i < 10 && engine.decision()?.seat !== "Alice"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    const ab = engine.decision()!.options.find((o) => o.id.startsWith("ability:Focus the Blood") && o.id.endsWith(":discount"));
    expect(ab).toBeDefined();
    runTrace(engine, [["Alice", ab!.id]]);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fb1")).toBe(false);
    expect(combat(state)?.step).toBe("beforeRange");
    expect(plays(engine)).toEqual([]);
  });

  it("not offered once the combat has left the before-range step", () => {
    const { state, engine } = setup();
    const cf = combat(state)!;
    expect(cf.step).toBe("beforeRange");
    expect(plays(engine).length).toBeGreaterThan(0);
    cf.step = "range" as never;
    expect(plays(engine)).toEqual([]);
  });
});

describe("Firebrand (100736) — G00158: 'An anarch may have only 1 Firebrand'", () => {
  function game(alreadyHas: boolean): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 6, blood: 3 });
    if (alreadyHas) find(state, "V1").attached.push(inPlay("fb0", "Firebrand", "Alice"));
    state.seats[0]!.hand.push({ id: "fb1", name: "Firebrand" });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const offered = (e: VtesEngine): string[] =>
    e.decision()?.options.map((o) => o.id).filter((i) => i.startsWith("play:Firebrand")) ?? [];

  it("CONTROL: offered when the anarch has no Firebrand", () => {
    expect(offered(game(false).engine).length).toBeGreaterThan(0);
  });
  it("not offered when the acting anarch already has one (illegal terms)", () => {
    expect(offered(game(true).engine)).toEqual([]);
  });
});
