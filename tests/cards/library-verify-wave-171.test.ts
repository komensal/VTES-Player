/**
 * Wave 171 — Consignment to Duat (100415), rebuilt from the printed text:
 *  "+1 stealth action. [ser] Ⓓ Steal 1 blood or life (becoming blood) from a
 *   ready minion. [SER] Ⓓ Put this card on a ready minion. During the attached
 *   minion's unlock phase, they burn 1 blood or life. If they cannot, they go
 *   to torpor. Burn this card after this acting minion enters combat or leaves
 *   the ready region. A minion can have only one Consignment to Duat."
 * [RTR 20010711] a vampire with no blood is a legal [ser] target.
 * [ANK 20220507] an ally burned by the steal counts as a directed action burning it.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const minion = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
const find = (state: GameState, id: string): MinionState => {
  const m = minion(state, id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision(); i++) passive(t); };
const CD = (target: string, lvl: string) => (o: string) => o.startsWith(`play:Consignment to Duat:${lvl}`) && o.includes(`:${target}:`) || (o.startsWith(`play:Consignment to Duat:${lvl}`) && o.includes(target));
const held = (t: T, id: string) => find(t.state, id).attached.some((p) => p.card.name === "Consignment to Duat");

function build(disc: "basic" | "superior", foe: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "h1", name: "Consignment to Duat" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ser: disc } });
  Object.assign(find(state, "W"), { blood: 3, capacity: 6, locked: false, ...foe });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ally = { kind: "ally" as const, capacity: 3, blood: 1, strength: 0, disciplines: {} };

describe("Consignment to Duat", () => {
  it("basic: steals 1 blood from a vampire to the actor (cost 1, then +1)", () => {
    const t = build("basic");
    take(t, CD("W", "basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "V1").blood).toBe(6); // paid 1, stole 1
    expect(held(t, "W")).toBe(false);
  });

  it("basic: a vampire with no blood is a legal target and nothing moves [RTR 20010711]", () => {
    const t = build("basic", { blood: 0 });
    take(t, CD("W", "basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(0);
    expect(find(t.state, "V1").blood).toBe(5);
  });

  it("basic: stealing the last life of an ally burns it, and the actor gains the blood", () => {
    const t = build("basic", ally);
    take(t, CD("W", "basic"));
    settle(t);
    expect(minion(t.state, "W")).toBeUndefined();
    expect(find(t.state, "V1").blood).toBe(6);
  });

  it("ANK 20220507: burning a 1-life ally by the steal offers Predator's Transformation; a 3-life ally does not", () => {
    const PT = (o: string) => o.startsWith("play:Predator's Transformation:superior");
    const t = build("basic", ally);
    t.state.seats[0]!.hand.push({ id: "pt1", name: "Predator's Transformation" });
    Object.assign(find(t.state, "V1").disciplines, { abo: "superior" });
    const before = t.state.seats[1]!.pool;
    take(t, CD("W", "basic"));
    take(t, PT);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(before - 2);
    const u = build("basic", { ...ally, blood: 3 });
    u.state.seats[0]!.hand.push({ id: "pt1", name: "Predator's Transformation" });
    Object.assign(find(u.state, "V1").disciplines, { abo: "superior" });
    take(u, CD("W", "basic"));
    expect(until(u, PT, 30)).toBeUndefined();
    expect(find(u.state, "W").blood).toBe(2);
  });

  it("negative: a locked/torpid minion is no target (ready minions only)", () => {
    const t = build("basic", { inTorpor: true });
    expect(until(t, CD("W", "basic"), 30)).toBeUndefined();
  });

  it("superior: attaches to the target, steals nothing", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    expect(held(t, "W")).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
    expect(find(t.state, "V1").blood).toBe(5);
  });

  it("negative: a minion can have only one Consignment to Duat", () => {
    const t = build("superior");
    find(t.state, "W").attached.push({ card: { id: "old", name: "Consignment to Duat" }, locked: false, usedThisPhase: false, statics: {}, tags: ["Consignment to Duat"] } as never);
    expect(until(t, CD("W", "superior"), 30)).toBeUndefined();
  });

  it("burns the card after the acting minion leaves the ready region", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    expect(held(t, "W")).toBe(true);
    (t.engine as unknown as { notifyLeaveReady(m: string, h: string): void }).notifyLeaveReady("V1", "torpor");
    expect(held(t, "W")).toBe(false);
  });

  it("does NOT burn when the bearer, not the acting minion, leaves the ready region", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    (t.engine as unknown as { notifyLeaveReady(m: string, h: string): void }).notifyLeaveReady("W", "torpor");
    expect(held(t, "W")).toBe(true);
  });

  // The bearer's own unlock phase: play on until their seat's turn has begun.
  const toBearerUnlock = (t: T, bearer: string) => {
    const seat = find(t.state, bearer).controller;
    for (let i = 0; i < 400 && t.engine.decision(); i++) {
      const tf = t.state.frames[0] as { seat?: string; phase?: string; unlockDone?: boolean };
      if (tf.seat === seat && tf.unlockDone === true && i > 0) return;
      passive(t);
    }
  };

  it("unlock phase: the attached vampire burns 1 blood, and does not go to torpor with blood left", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    find(t.state, "W").locked = true;
    toBearerUnlock(t, "W");
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "W").inTorpor).toBeFalsy();
  });

  it("unlock phase: a vampire who cannot burn blood goes to torpor", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    find(t.state, "W").blood = 0;
    toBearerUnlock(t, "W");
    expect(find(t.state, "W").inTorpor).toBe(true);
  });

  it("burns the card after the acting minion enters combat", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    expect(held(t, "W")).toBe(true);
    // The actor enters combat (pushed directly: the action is over).
    const eng = t.engine as unknown as { pushCombat(a: string, as: string, o: string, os: string, r: null, b: boolean): void };
    eng.pushCombat("V1", find(t.state, "V1").controller, "W", find(t.state, "W").controller, null, false);
    expect(held(t, "W")).toBe(false);
  });

  it("negative: a combat between two OTHER minions leaves the card", () => {
    const t = build("superior");
    take(t, CD("W", "superior"));
    settle(t);
    const others = t.state.seats.flatMap((s) => s.minions).filter((m) => m.id !== "V1" && m.id !== "W");
    expect(others.length).toBeGreaterThanOrEqual(1);
    const o = others[0]!;
    const w = find(t.state, "W");
    const eng = t.engine as unknown as { pushCombat(a: string, as: string, o: string, os: string, r: null, b: boolean): void };
    eng.pushCombat(o.id, o.controller, w.id, w.controller, null, false);
    // W (the bearer) fights, but V1 (the acting minion) is not in it.
    expect(held(t, "W")).toBe(true);
  });
});
