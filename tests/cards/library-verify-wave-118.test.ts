/** Haqim's Law: Judgment and Leadership (wave 118). */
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
const assamite = (sect: string, capacity = 8): Partial<MinionState> => ({ clan: "Banu Haqim", sect: sect as never, capacity, blood: 4 });
describe("Haqim's Law: Judgment", () => {
  const judge = (v1: Partial<MinionState>, w: Partial<MinionState>) => {
    const t = board(["Haqim's Law: Judgment"], v1, w);
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 2 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  const playsOn = (t: T) => ids(t).filter((x) => x.startsWith("play:Haqim's Law: Judgment:"));
  it("locks a ready Independent or Anarch Assamite to put it on a younger vampire", () => {
    const t = judge(assamite("independent"), { capacity: 5 });
    const o = playsOn(t).find((x) => x.includes("by=V1") && x.includes(":W:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    settle(t);
    expect(find(t.state, "V1").locked).toBe(true);
    expect(find(t.state, "W").attached.some((p) => p.card.name === "Haqim's Law: Judgment")).toBe(true);
  });
  it("is not offered for an older vampire, a Camarilla Assamite or a non-Assamite", () => {
    expect(playsOn(judge(assamite("independent"), { capacity: 9 })).some((x) => x.includes(":W:"))).toBe(false);
    expect(playsOn(judge(assamite("camarilla"), { capacity: 5 })).length).toBe(0);
    expect(playsOn(judge({ clan: "Brujah", sect: "independent" as never }, { capacity: 5 })).length).toBe(0);
    expect(playsOn(judge({ ...assamite("anarch") }, { capacity: 5 })).length).toBeGreaterThan(0);
  });
  it("every Independent or Anarch Assamite may then enter combat with the bearer", () => {
    const t = judge(assamite("independent"), { capacity: 5 });
    t.state.seats[0]!.minions.push({ ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "V3", name: "V3", locked: false, attached: [] } as MinionState);
    runTrace(t.engine, [["Alice", playsOn(t).find((x) => x.includes("by=V1") && x.includes(":W:"))!]]);
    settle(t);
    phase(t, "minion");
    expect(seen(t, (o) => o.startsWith("act:Haqim's Law: Judgment:") && o.endsWith(":W"))).toBe(true);
  });
  it("a Brujah vampire has no such grant", () => {
    const t = judge(assamite("independent"), { capacity: 5 });
    t.state.seats[0]!.minions.push({ ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "V4", name: "V4", clan: "Brujah", locked: false, attached: [] } as MinionState);
    runTrace(t.engine, [["Alice", playsOn(t).find((x) => x.includes("by=V1") && x.includes(":W:"))!]]);
    settle(t);
    phase(t, "minion");
    expect(seen(t, (o) => o.startsWith("act:Haqim's Law: Judgment:") && o.includes("V4"))).toBe(false);
  });
});

describe("Haqim's Law: Leadership", () => {
  const lead = (v1: Partial<MinionState>, w: Partial<MinionState>) => {
    const t = board(["Haqim's Law: Leadership"], v1, w);
    take(t, (o) => o.startsWith("play:Haqim's Law: Leadership:") && o.includes(":V1:"));
    settle(t);
    return t;
  };
  it("pays 2 pool to the seat holding the oldest ready Assamite", () => {
    const t = lead(assamite("independent", 9), assamite("independent", 7));
    expect(pool(t, 0)).toBe(22);
    expect(pool(t, 1)).toBe(20);
  });
  it("pays the other seat when its Assamite is older, not the player", () => {
    const t = lead(assamite("independent", 6), assamite("independent", 9));
    expect(pool(t, 0)).toBe(20);
    expect(pool(t, 1)).toBe(22);
  });
  it("on a tie both Methuselahs gain 2", () => {
    const t = lead(assamite("independent", 8), assamite("independent", 8));
    expect(pool(t, 0)).toBe(22);
    expect(pool(t, 1)).toBe(22);
  });
  it("is not playable by a vampire that is not an Assamite", () => {
    const t = board(["Haqim's Law: Leadership"], { clan: "Brujah" });
    expect(seen(t, (o) => o.startsWith("play:Haqim's Law: Leadership:"))).toBe(false);
  });
});
