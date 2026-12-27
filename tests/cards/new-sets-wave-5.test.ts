/**
 * Secrets of New York / Brazil, wave 5 — corruption counters and a boost
 * given to another vampire. Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import { currentIntercept } from "../../src/engine/index.ts";
import { actionOf, actorOf, bobOf, fight, find, give, has, offer, seek, start, step, combatOf } from "./new-sets-helpers.ts";

const corr = (m: { corruption?: Record<string, number> }) =>
  Object.values(m.corruption ?? {}).reduce((a, b) => a + b, 0);

describe("Elie Sansaricq — once each combat, damage she inflicts puts 1 corruption on the opponent", () => {
  function run(elieActs: boolean, strength: number) {
    const { state, engine, a, b } = fight((a, b) => {
      give(elieActs ? a : b, "Elie Sansaricq (G6)");
      a.strength = strength;
      b.strength = strength;
    });
    for (let i = 0; i < 80 && combatOf(state); i++) step(engine);
    return { a, b };
  }
  it("puts one counter on the opposing minion, however much damage lands", () => {
    const { a, b } = run(true, 2);
    expect(corr(b)).toBe(1);
    expect(corr(a)).toBe(0);
  });
  it("works as the blocker as well", () => {
    const { a, b } = run(false, 2);
    expect(corr(a)).toBe(1);
    expect(corr(b)).toBe(0);
  });
  it("puts nothing on a minion who took no damage (negative space)", () => {
    const { a, b } = run(true, 0);
    expect(corr(b)).toBe(0);
    expect(corr(a)).toBe(0);
  });
});

describe("O Grande Arquiteto — after a successful directed action, corrupt a minion of the target", () => {
  it("offers the target's minions after an unblocked bleed, and puts a counter on the one picked", () => {
    const { state, engine } = start("bleed", (s) => give(actorOf(s), "O Grande Arquiteto (G7)"));
    const dp = seek(engine, has("corruptAfterDirected"))!;
    expect(dp, "choice offered").not.toBeNull();
    const ids = dp.options.map((o) => o.id);
    expect(ids.some((i) => i.endsWith(`:${bobOf(state).id}`))).toBe(true);
    // Only the target Methuselah's minions are listed.
    expect(ids.filter((i) => i.includes("corruptAfterDirected")).length)
      .toBe(state.seats[1]!.minions.length);
    step(engine, ids.find((i) => i.endsWith(`:${bobOf(state).id}`)));
    expect(corr(bobOf(state))).toBe(1);
  });
  it("not when the action is blocked (negative space)", () => {
    const { state, engine } = start("bleed", (s) => give(actorOf(s), "O Grande Arquiteto (G7)"));
    expect(seek(engine, has("corruptAfterDirected"), bobOf(state).id)).toBeNull();
    expect(corr(bobOf(state))).toBe(0);
  });
  it("not for somebody else's action", () => {
    const { engine } = start("bleed", (s) => give(bobOf(s), "O Grande Arquiteto (G7)"));
    expect(seek(engine, has("corruptAfterDirected"))).toBeNull();
  });
});

describe("Gianni D'Angelo — burn 1 blood to give another Camarilla vampire you control +1 intercept", () => {
  const setup = (blockerSect: "camarilla" | "sabbat") => (s: import("../../src/engine/index.ts").GameState) => {
    const bob = s.seats[1]!.minions;
    bob[0]!.sect = "camarilla";
    give(bob[0]!, "Gianni D'Angelo (G7)");
    bob[1]!.sect = blockerSect;
  };
  it("is offered when another Camarilla vampire blocks, and raises that blocker's intercept", () => {
    const { state, engine } = start("hunt", setup("camarilla"));
    const blocker = state.seats[1]!.minions[1]!;
    const dp = seek(engine, has(":boost:0:"), blocker.id)!;
    expect(dp).not.toBeNull();
    const gianni = bobOf(state);
    const blood = gianni.blood;
    const before = currentIntercept(state, actionOf(state).actionId, blocker.id);
    step(engine, offer(dp, ":boost:0:"));
    expect(currentIntercept(state, actionOf(state).actionId, blocker.id)).toBe(before + 1);
    expect(gianni.blood).toBe(blood - 1);
    expect(currentIntercept(state, actionOf(state).actionId, gianni.id)).toBe(0);
  });
  it("not for a non-Camarilla blocker", () => {
    const { state, engine } = start("hunt", setup("sabbat"));
    expect(seek(engine, has(":boost:0:"), state.seats[1]!.minions[1]!.id)).toBeNull();
  });
  it("not when Gianni himself blocks", () => {
    const { state, engine } = start("hunt", setup("camarilla"));
    expect(seek(engine, has(":boost:0:"), find(state, bobOf(state).id).id)).toBeNull();
  });
});
