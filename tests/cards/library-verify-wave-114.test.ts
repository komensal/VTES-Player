/** Mithraic Cultist (wave 114). */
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
import { currentIntercept, vampireVotes } from "../../src/engine/derived.ts";
const cultistGame = () => {
  const t = board(["Mithraic Cultist"]);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 2 });
  const v1 = find(t.state, "V1");
  const m = { ...JSON.parse(JSON.stringify(v1)), id: "M", name: "Mithras (G3)", attached: [] } as MinionState;
  t.state.seats[0]!.minions.push(m);
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
};
const rf = () => ({ kind: "referendum", callingMinion: null, variant: "standard" }) as any;
describe("Mithraic Cultist", () => {
  it("goes on one of your vampires that is not Mithras", () => {
    const t = cultistGame();
    const opts = ids(t).filter((x) => x.startsWith("play:Mithraic Cultist:"));
    expect(opts.some((x) => x.includes(":V1:"))).toBe(true);
    expect(opts.some((x) => x.includes(":M:"))).toBe(false);
    expect(opts.some((x) => x.includes(":W:"))).toBe(false);
  });

  it("a vampire can have only one Mithraic Cultist", () => {
    const t = cultistGame();
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:Mithraic Cultist:") && x.includes(":V1:"))!]]);
    settle(t);
    expect(inPlay(t, "Mithraic Cultist").length).toBe(1);
    t.state.seats[0]!.hand.push({ id: "c2", name: "Mithraic Cultist" });
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 2 });
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t).some((x) => x.startsWith("play:Mithraic Cultist:") && x.includes(":V1:"))).toBe(false);
  });

  it("+1 vote only while you control Mithras", () => {
    const t = cultistGame();
    const v1 = find(t.state, "V1");
    v1.attached.push({ card: { id: "cc", name: "Mithraic Cultist" }, statics: { mithraicCultist: true }, tags: [] } as any);
    const withM = vampireVotes(t.state, rf(), v1).votes;
    t.state.seats[0]!.minions = t.state.seats[0]!.minions.filter((x) => x.id !== "M");
    const without = vampireVotes(t.state, rf(), v1).votes;
    expect(withM).toBe(without + 1);
  });

  it("+1 intercept only against actions aimed at Mithras or a member", () => {
    const t = cultistGame();
    const v1 = find(t.state, "V1");
    v1.attached.push({ card: { id: "cc", name: "Mithraic Cultist" }, statics: { mithraicCultist: true }, tags: [] } as any);
    const frame = (target: string | null) => {
      t.state.frames = t.state.frames.filter((f) => f.kind !== "action");
      t.state.frames.push({ kind: "action", actionId: "A1", acting: "W", actingSeat: "Bob", directed: true, targetMinion: target } as any);
    };
    frame("M");
    const atMithras = currentIntercept(t.state, "A1", "V1");
    frame("V1");
    const atMember = currentIntercept(t.state, "A1", "V1");
    frame(null);
    const undirected = currentIntercept(t.state, "A1", "V1");
    expect(atMithras).toBe(undirected + 1);
    expect(atMember).toBe(undirected + 1);
    const other = { ...JSON.parse(JSON.stringify(find(t.state, "W"))), id: "Z", name: "Z", attached: [] } as MinionState;
    t.state.seats[1]!.minions.push(other);
    frame("Z");
    expect(currentIntercept(t.state, "A1", "V1")).toBe(undirected);
  });
});
