/**
 * Wave 213 — Body of Sun (100231).
 *
 *   [pro] "Strike: 3 aggravated damage if at close range or 1R aggravated
 *   damage if at long range. The same amount of aggravated damage is
 *   inflicted on this striking minion and on all retainers employed by
 *   either combatant."
 *   [PRO] "As above, but this striking minion takes no damage from this card,
 *   although his or her retainers still do."
 *   LSJ 19970801: "[pro] Damage done to the striking minion is environmental."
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
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
  return true;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    step(engine);
  }
  return false;
}
function retainer(id: string, life: number) {
  return { card: { id, name: "Raven Spy" }, locked: false, usedThisPhase: false, statics: {}, tags: ["retainer"], life, controller: "Alice" } as never;
}
function intoCombat(level: "basic" | "superior", withRetainers = true) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { pro: level }, blood: 6, capacity: 6, strength: 1 });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 8, capacity: 8, strength: 1 });
  if (withRetainers) {
    find(state, "V1").attached.push(retainer("rA", 5));
    find(state, "M").attached.push(retainer("rB", 5));
  }
  state.seats[0]!.hand.push({ id: "bos1", name: "Body of Sun" });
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
function playBos(engine: VtesEngine, state: GameState, range: "close" | "long", level: "basic" | "superior") {
  combat(state)!.range = range;
  expect(walkTo(engine, "play:Body of Sun")).toBe(true);
  const opt = ids(engine).find((o) => o.startsWith(`play:Body of Sun:${level}`));
  expect(opt).toBeDefined();
  runTrace(engine, [["Alice", opt!]]);
}
function life(state: GameState, minion: string, id: string): number | undefined {
  return find(state, minion).attached.find((p) => p.card.id === id)?.life;
}
function resolve(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 12 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (state.eventLog.some((e) => e.type === "RetainerLifeBurned")) break;
    step(engine);
  }
}

describe("Body of Sun (100231)", () => {
  it("LSJ 19970801: [pro] close range — 3 aggravated to the foe, striker (environmental) and BOTH retainers", () => {
    const { state, engine } = intoCombat("basic");
    playBos(engine, state, "close", "basic");
    for (let i = 0; i < 20 && combat(state) && !state.eventLog.some((e) => e.type === "RetainerLifeBurned"); i++) step(engine);
    // Both retainers took the printed 3.
    expect(life(state, "V1", "rA")).toBe(2);
    expect(life(state, "M", "rB")).toBe(2);
    // The foe took 3 aggravated: it was never mended.
    expect(state.eventLog.some((e) => e.type === "DamageMended" && e.minion === "M")).toBe(false);
    // The striker took 3 aggravated too (blood 6 -> 3), from no minion.
    const env = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null);
    expect(env.length).toBe(1);
    expect(env[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("[pro] long range: only 1 (ranged) goes around — retainers lose 1, not 3", () => {
    const { state, engine } = intoCombat("basic");
    playBos(engine, state, "long", "basic");
    for (let i = 0; i < 20 && combat(state) && !state.eventLog.some((e) => e.type === "RetainerLifeBurned"); i++) step(engine);
    expect(life(state, "V1", "rA")).toBe(4);
    expect(life(state, "M", "rB")).toBe(4);
    // Negative: not the close-range amount.
    expect(life(state, "V1", "rA")).not.toBe(2);
  });

  it("[PRO] the striker takes no damage, retainers of both still do", () => {
    const { state, engine } = intoCombat("superior");
    playBos(engine, state, "close", "superior");
    for (let i = 0; i < 20 && combat(state) && !state.eventLog.some((e) => e.type === "RetainerLifeBurned"); i++) step(engine);
    expect(life(state, "V1", "rA")).toBe(2);
    expect(life(state, "M", "rB")).toBe(2);
    // Negative: no environmental damage on the striker (the foe's own hand
    // strike has a minion as its source and is not this card's).
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null)).toBe(false);
  });

  it("[pro] without retainers the striker still takes the damage (negative: nothing to burn)", () => {
    const { state, engine } = intoCombat("basic", false);
    playBos(engine, state, "close", "basic");
    for (let i = 0; i < 20 && combat(state); i++) if (!step(engine)) break;
    expect(state.eventLog.some((e) => e.type === "RetainerLifeBurned")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null && e.amount === 3)).toBe(true);
  });
});
