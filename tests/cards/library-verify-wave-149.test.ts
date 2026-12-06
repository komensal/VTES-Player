/**
 * Armor of Caine's Fury (100087):
 * "[pre] Prevent 1 damage.
 *  [val] Only usable before range is determined. This vampire may prevent 1
 *  damage from the opposing minion's strikes each round. Frenzy cards cannot
 *  be played on this vampire; cancel the effects of any Frenzy cards that
 *  have already been played on this vampire this combat.
 *  [VAL] As [val] above, but this vampire may prevent 2 damage ... each round."
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import type { DecisionPoint } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function runUntil(engine: VtesEngine, stop: (dp: DecisionPoint) => boolean): DecisionPoint {
  for (let i = 0; i < 300; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("no decision pending");
    if (stop(dp)) return dp;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return dp;
    engine.choose(pass.id);
  }
  throw new Error("decision loop did not settle");
}

function setup(disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = disciplines;
  v1.blood = 6;
  state.seats[0]!.hand.push({ id: "k", name: "Armor of Caine's Fury" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  runUntil(engine, (dp) => dp.window === "action.effects" && dp.seat === "Bob");
  engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("block:M"))!.id);
  const dp = runUntil(engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
  return { state, engine, dp };
}

function play(engine: VtesEngine, level: string) {
  const opt = engine.decision()!.options.find((o) => o.id.startsWith(`play:Armor of Caine's Fury:${level}`));
  expect(opt).toBeDefined();
  engine.choose(opt!.id);
  for (let i = 0; i < 20; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") break;
    engine.choose(dp.options.find((o) => o.id === "pass")!.id);
  }
  const f = engine.state.frames.filter((x) => x.kind === "combat").pop();
  if (!f || f.kind !== "combat") throw new Error("no combat");
  return f;
}

describe("Armor of Caine's Fury (100087)", () => {
  it("[val] before range: 1 prevention per round and frenzy immunity", () => {
    const { engine } = setup({ val: "basic" });
    const cf = play(engine, "basic");
    expect(cf.preventPerRound.acting).toBe(1);
    expect(cf.frenzyImmune.acting).toBe(true);
    expect(cf.frenzyImmune.opposing).toBe(false);
  });

  it("[VAL] before range: 2 prevention per round and frenzy immunity", () => {
    const { engine } = setup({ val: "superior" });
    const cf = play(engine, "superior");
    expect(cf.preventPerRound.acting).toBe(2);
    expect(cf.frenzyImmune.acting).toBe(true);
  });

  it("[val] is offered only before range, not at the strike step", () => {
    const { engine } = setup({ val: "basic" });
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Armor of Caine's Fury:basic"))).toBe(true);
    engine.choose("pass");
    const dp = runUntil(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id.startsWith("play:Armor of Caine's Fury:basic"))).toBe(false);
  });

  it("[pre] is a plain prevent: no per-round rate, no frenzy immunity", () => {
    const { engine } = setup({ pre: "basic" });
    engine.choose("pass");
    const dp = runUntil(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    engine.choose(dp.options.find((o) => o.id.startsWith("strike:hand"))!.id);
    runUntil(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    engine.choose("strike:hand");
    const res = runUntil(engine, (d) => d.window === "combat.damageResolution");
    expect(res.options.some((o) => o.id.startsWith("play:Armor of Caine's Fury:basic"))).toBe(true);
    const f = engine.state.frames.filter((x) => x.kind === "combat").pop();
    if (f?.kind !== "combat") throw new Error("no combat");
    expect(f.preventPerRound.acting).toBe(0);
    expect(f.frenzyImmune.acting).toBe(false);
  });
});
