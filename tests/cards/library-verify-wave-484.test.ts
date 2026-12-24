/**
 * Wave 484 — Fire in the Blood (100734), Fists of Death (100738): "Only usable
 * before range is chosen" and the [pot] icon; Flesh Bond (100748): the [ani]
 * icon and its 1 blood cost. None of these cards has a ruling entry in the
 * snapshot (rules:lookup prints "brak wpisu"): nothing to name.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function inCombat(
  card: string,
  disciplines: Record<string, "basic" | "superior">,
): { state: GameState; engine: VtesEngine; v1: MinionState; m: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 4, capacity: 4, disciplines, strength: 1 });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  Object.assign(m, { blood: m.capacity, strength: 1 });
  state.seats[0]!.hand.push({ id: "st1", name: card });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine, v1, m };
}

/** Option ids offered when the engine first reaches `window`. */
function reach(engine: VtesEngine, window: string, limit = 20): string[] {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.window === window) return dp.options.map((o) => o.id);
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id.startsWith("strike:"));
    if (!pick) return [];
    engine.choose(pick.id);
  }
  return [];
}

/** Every option offered in any combat window until the first round ends. */
function offeredAnywhere(engine: VtesEngine, prefix: string): { window: string; id: string }[] {
  const out: { window: string; id: string }[] = [];
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || dp.window === "combat.endOfRound") break;
    for (const o of dp.options) if (o.id.startsWith(prefix)) out.push({ window: dp.window, id: o.id });
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand");
    if (!pick) break;
    engine.choose(pick.id);
  }
  return out;
}

describe.each([
  ["Fire in the Blood"],
  ["Fists of Death"],
])("%s — only usable before range is chosen, needs [pot]", (card) => {
  it("is offered before range with [pot], and in no later window", () => {
    const a = inCombat(card, { pot: "basic" });
    const first = reach(a.engine, "combat.beforeRange");
    expect(first.some((id) => id.startsWith(`play:${card}:basic`))).toBe(true);
    // Decline it and watch every later window of the round.
    const later = offeredAnywhere(a.engine, `play:${card}`);
    expect(later.filter((o) => o.window !== "combat.beforeRange")).toEqual([]);
  });

  it("costs the player 1 blood and gives +1 strength to the hand strike", () => {
    const a = inCombat(card, { pot: "basic" });
    const ids = reach(a.engine, "combat.beforeRange");
    const before = a.v1.blood;
    const mBefore = a.m.blood;
    a.engine.choose(ids.find((x) => x.startsWith(`play:${card}:basic`))!);
    for (let i = 0; i < 3; i++) {
      const dp = a.engine.decision();
      if (dp?.window !== "card.asPlayed") break;
      a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(before - a.v1.blood).toBe(1);
    for (let i = 0; i < 24; i++) {
      const dp = a.engine.decision();
      if (!dp || dp.window === "combat.endOfRound") break;
      const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass");
      if (!pick) break;
      a.engine.choose(pick.id);
    }
    expect(mBefore - a.m.blood).toBe(2);
  });

  it("is not offered without the [pot] discipline", () => {
    const a = inCombat(card, {});
    const first = reach(a.engine, "combat.beforeRange");
    expect(first.some((id) => id.startsWith(`play:${card}`))).toBe(false);
  });

  it("superior mode needs [POT]", () => {
    const basic = reach(inCombat(card, { pot: "basic" }).engine, "combat.beforeRange");
    expect(basic.some((id) => id.startsWith(`play:${card}:superior`))).toBe(false);
    const sup = reach(inCombat(card, { pot: "superior" }).engine, "combat.beforeRange");
    expect(sup.some((id) => id.startsWith(`play:${card}:superior`))).toBe(true);
  });
});

describe("Flesh Bond (100748) — [ani] icon and 1 blood cost", () => {
  it("is not offered without [ani]; offered with it", () => {
    const none = reach(inCombat("Flesh Bond", {}).engine, "combat.chooseStrike");
    expect(none.some((id) => id.startsWith("play:Flesh Bond"))).toBe(false);
    const ani = reach(inCombat("Flesh Bond", { ani: "basic" }).engine, "combat.chooseStrike");
    expect(ani.some((id) => id.startsWith("play:Flesh Bond:basic"))).toBe(true);
    expect(ani.some((id) => id.startsWith("play:Flesh Bond:superior"))).toBe(false);
  });

  it("costs the player 1 blood", () => {
    const a = inCombat("Flesh Bond", { ani: "basic" });
    const ids = reach(a.engine, "combat.chooseStrike");
    const before = a.v1.blood;
    a.engine.choose(ids.find((x) => x.startsWith("play:Flesh Bond:basic"))!);
    for (let i = 0; i < 3; i++) {
      const dp = a.engine.decision();
      if (dp?.window !== "card.asPlayed") break;
      a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(before - a.v1.blood).toBe(1);
  });
});
