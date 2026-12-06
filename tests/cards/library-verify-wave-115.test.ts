/** In Memory of the Two Lands (wave 115). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

const inPlay = (t: T, name: string) =>
  [...t.state.seats.flatMap((s) => s.permanents), ...t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))]
    .filter((p) => p.card.name === name);
const reopen = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "minion", unlockDone: true });
  find(t.state, "V1").locked = false;
  find(t.state, "W").locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
};
const unlockPhaseOf = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
function called(name: string, v1: Partial<MinionState> = {}, terms: string | null = null, mode = "", w: Partial<MinionState> = {}): T {
  const t = board([name, name], v1, w);
  take(t, card(mode ? `${name}:${mode}` : name));
  if (terms !== null) take(t, (o) => o === `terms:${terms}`);
  take(t, (o) => o === "vote:caller:for");
  settle(t);
  return t;
}
const termIds = (t: T, name: string) => {
  take(t, card(name));
  expect(until(t, (o) => o.startsWith("terms:"))).toBeDefined();
  return ids(t);
};
const offers = (t: T, name: string) => ids(t).some(card(name));
const place = (t: T, name: string, seat = "Alice", n = 1) =>
  t.engine.putPermanentInPlay({ card: { id: `${name}-${n}`, name }, seat, attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [] });
function master(name: string, v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board([name], v1, w);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
const phase = (t: T, p: string, seat = "Alice") => {
  Object.assign(t.state.frames[0]!, { seat, phase: p, unlockDone: p !== "unlock", skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const leave = (t: T, p: string) => {
  for (let i = 0; i < 30; i++) {
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn" && tf.phase !== p) return;
    passive(t);
  }
};
const hand = (t: T, i: number) => t.state.seats[i]!.hand;
const pool = (t: T, i: number) => t.state.seats[i]!.pool;
const seen = (t: T, match: (o: string) => boolean) => ids(t).some(match);
const mummy = (m: MinionState) => m.attached.push({ card: { id: m.id, name: m.name }, statics: {}, tags: ["mummy"] } as any);
const inMemory = (v1: Partial<MinionState> = {}) => {
  const t = board(["In Memory of the Two Lands"], v1);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  mummy(find(t.state, "V1"));
  t.engine = new VtesEngine(t.state, testRegistry);
  runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:In Memory of the Two Lands:"))!]]);
  settle(t);
  return t;
};
const counters = (t: T) => inPlay(t, "In Memory of the Two Lands")[0]?.counters ?? 0;
describe("In Memory of the Two Lands", () => {
  it("enters with a counter per Follower of Set and mummy you control", () => {
    const t = inMemory({ clan: "Ministry" });
    // V1 is both a Follower of Set and a mummy; one minion, one counter.
    expect(counters(t)).toBe(1);
    const u = inMemory({ clan: "Brujah" });
    expect(counters(u)).toBe(1);
  });

  it("is burned at once when you control neither", () => {
    const t = board(["In Memory of the Two Lands"], { clan: "Brujah" });
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:In Memory of the Two Lands:"))!]]);
    settle(t);
    expect(inPlay(t, "In Memory of the Two Lands").length).toBe(0);
  });

  it("a counter gives the acting mummy +1 bleed, and the card burns at zero counters", () => {
    const t = inMemory({ clan: "Brujah" });
    phase(t, "minion");
    const base = pool(t, 1);
    take(t, (o) => o === "bleed:V1");
    const use = until(t, (o) => o.startsWith("ability:In Memory of the Two Lands:") && o.includes(":bleed:"), 12);
    expect(use).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, use!]]);
    expect(t.state.eventLog.some((e) => e.type === "BleedAmountModified" && e.delta === 1)).toBe(true);
    settle(t);
    expect(inPlay(t, "In Memory of the Two Lands").length).toBe(0);
    expect(pool(t, 1)).toBeLessThan(base);
  });

  it("is not offered for a bleed by a minion that is not a mummy", () => {
    const t = inMemory({ clan: "Brujah" });
    t.state.seats[0]!.minions.push({ ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "V3", name: "V3", attached: [], locked: false } as MinionState);
    phase(t, "minion");
    take(t, (o) => o === "bleed:V3");
    for (let i = 0; i < 12; i++) {
      expect(ids(t).some((o) => o.startsWith("ability:In Memory of the Two Lands:"))).toBe(false);
      if (!t.engine.decision() || ids(t).length === 0) break;
      passive(t);
    }
  });

  it("a counter gives a mummy in combat +1 strength", () => {
    const t = inMemory({ clan: "Brujah" });
    phase(t, "minion");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    const use = until(t, (o) => o.startsWith("ability:In Memory of the Two Lands:") && o.includes(":strength:V1"), 40);
    expect(use).toBeDefined();
    expect(ids(t).some((o) => o.includes(":strength:W"))).toBe(false);
    runTrace(t.engine, [[t.engine.decision()!.seat, use!]]);
    const cf = t.state.frames.find((f) => f.kind === "combat") as any;
    expect(cf.strengthBonusInitial?.acting ?? 0).toBe(1);
    expect(counters(t)).toBe(0);
  });

  it("counts two minions as two counters", () => {
    const t = board(["In Memory of the Two Lands"], { clan: "Ministry" });
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    t.state.seats[0]!.minions.push({ ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "V3", name: "V3", clan: "Ministry", attached: [] } as MinionState);
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:In Memory of the Two Lands:"))!]]);
    settle(t);
    expect(counters(t)).toBe(2);
  });
});
