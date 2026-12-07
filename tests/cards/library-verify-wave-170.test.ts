/**
 * Wave 170 — Brick Laying (100253), rebuilt from the printed text:
 *  "[pot] Ⓓ Burn a haven on an ally or younger vampire, or lock an ally or
 *   younger vampire. [POT] As above, and inflict 1 damage on that minion."
 * No stealth is printed. [ANK 20220507] an ally burned as a result counts as a
 * directed action burning it.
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
const BL = (target: string, lvl: string) => (o: string) => o.startsWith(`play:Brick Laying:${lvl}`) && o.includes(target);
const haven = (id: string, tags = ["haven"]) =>
  ({ card: { id, name: "Haven " + id }, locked: false, usedThisPhase: false, statics: {}, tags });

function build(disc: "basic" | "superior", foe: Partial<MinionState> = {}, actorCap = 8): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "h1", name: "Brick Laying" }];
  Object.assign(find(state, "V1"), { capacity: actorCap, blood: 6, disciplines: { pot: disc } });
  Object.assign(find(state, "W"), { blood: 3, capacity: 6, locked: false, ...foe });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ally = { kind: "ally" as const, capacity: 3, blood: 1, strength: 0, disciplines: {} };

describe("Brick Laying", () => {
  it("basic: locks a younger vampire, no damage, no stealth bonus", () => {
    const t = build("basic");
    take(t, BL(":W", "basic"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
  });

  it("superior: locks and inflicts 1 damage on that minion", () => {
    const t = build("superior", ally);
    find(t.state, "W").blood = 3;
    take(t, BL(":W", "superior"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(2);
  });

  it("superior: 1 damage burns a 1-life ally", () => {
    const t = build("superior", ally);
    take(t, BL(":W", "superior"));
    settle(t);
    expect(minion(t.state, "W")).toBeUndefined();
  });

  it("burns a haven on a younger vampire (target = the haven), leaving it unlocked; superior also hurts", () => {
    const t = build("basic");
    find(t.state, "W").attached.push(haven("hv"));
    take(t, BL(":hv", "basic"));
    settle(t);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "hv")).toBe(false);
    expect(find(t.state, "W").locked).toBe(false);
    expect(find(t.state, "W").blood).toBe(3);
    const u = build("superior");
    find(u.state, "W").attached.push(haven("hv"));
    take(u, BL(":hv", "superior"));
    settle(u);
    expect(find(u.state, "W").attached.some((p) => p.card.id === "hv")).toBe(false);
    expect(find(u.state, "W").blood).toBe(2);
  });

  it("negative: an older (or equal) vampire is no target, neither lock nor haven", () => {
    const t = build("basic", { capacity: 8 });
    find(t.state, "W").attached.push(haven("hv"));
    expect(ids(t).some(BL(":W", "basic"))).toBe(false);
    expect(ids(t).some(BL(":hv", "basic"))).toBe(false);
    const u = build("basic", { capacity: 9 });
    find(u.state, "W").attached.push(haven("hv"));
    expect(until(u, BL(":hv", "basic"), 30)).toBeUndefined();
  });

  it("negative: only HAVENS are burnable; an already locked minion is not lockable", () => {
    const t = build("basic");
    find(t.state, "W").attached.push(haven("gun", ["weapon"]));
    expect(ids(t).some(BL(":gun", "basic"))).toBe(false);
    const u = build("basic", { locked: true });
    expect(ids(u).some(BL(":W", "basic"))).toBe(false);
  });

  it("negative: a vampire lacking [pot] is not offered it", () => {
    const t = build("basic");
    find(t.state, "V1").disciplines = { nec: "basic" };
    expect(until(t, (o) => o.startsWith("play:Brick Laying"), 30)).toBeUndefined();
  });
});

describe("Brick Laying — [ANK 20220507] burning an ally counts as a directed action burning it", () => {
  const PT = (o: string) => o.startsWith("play:Predator's Transformation:superior");
  function withPT(foe: Partial<MinionState>): T {
    const t = build("superior", foe);
    t.state.seats[0]!.hand.push({ id: "pt1", name: "Predator's Transformation" });
    Object.assign(find(t.state, "V1").disciplines, { abo: "superior" });
    return t;
  }
  it("superior damage burning a 1-life ally of the prey offers Predator's Transformation", () => {
    const t = withPT(ally);
    take(t, BL(":W", "superior"));
    expect(until(t, PT, 30)).toBeDefined();
  });
  it("negative: a 3-life ally survives, no Predator's Transformation", () => {
    const t = withPT({ ...ally, blood: 3 });
    take(t, BL(":W", "superior"));
    expect(until(t, PT, 30)).toBeUndefined();
    expect(find(t.state, "W").blood).toBe(2);
  });
});
