/** Guide and Mentor (wave 112). */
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
describe("Guide and Mentor", () => {
  const inPlayGuide = () => {
    const t = master("Guide and Mentor");
    const o = ids(t).find((x) => x.startsWith("play:Guide and Mentor:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    settle(t);
    expect(inPlay(t, "Guide and Mentor").length).toBe(1);
    t.state.seats[0]!.library.push({ id: "dab", name: "Dabbler" }, { id: "ser", name: "Sermon of Caine" });
    phase(t, "minion");
    return t;
  };

  it("puts itself in play, then lets a vampire fetch an archetype for +1 blood", () => {
    const t = inPlayGuide();
    const act = ids(t).find((x) => x.startsWith("act:Guide and Mentor:") && x.endsWith(":V1"));
    expect(act).toBeDefined();
    const before = find(t.state, "V1").blood;
    runTrace(t.engine, [["Alice", act!]]);
    const pick = until(t, (x) => x === "choice:Guide and Mentor:" + inPlay(t, "Guide and Mentor")[0]!.card.id + ":guide:dab", 20);
    expect(pick).toBeDefined();
    runTrace(t.engine, [["Alice", pick!]]);
    settle(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Dabbler")).toBe(true);
    expect(find(t.state, "V1").blood).toBe(before + 1);
    expect(t.state.seats[0]!.library.some((c) => c.id === "dab")).toBe(false);
  });

  it("offers only archetypes, never other masters", () => {
    const t = inPlayGuide();
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("act:Guide and Mentor:") && x.endsWith(":V1"))!]]);
    until(t, (x) => x.includes(":guide:none"), 20);
    expect(ids(t).some((x) => x.endsWith(":guide:ser"))).toBe(false);
    expect(ids(t).some((x) => x.endsWith(":guide:dab"))).toBe(true);
  });

  it("charges X pool for X copies already on your minions", () => {
    const t = inPlayGuide();
    t.state.seats[0]!.library.push({ id: "dab2", name: "Dabbler" });
    const v1 = find(t.state, "V1");
    const w = { ...JSON.parse(JSON.stringify(v1)), id: "V2", name: "V2", attached: [], locked: true } as MinionState;
    t.state.seats[0]!.minions.push(w);
    const lib = t.state.seats[0]!.library;
    const i = lib.findIndex((c) => c.id === "dab2");
    const [c2] = lib.splice(i, 1);
    (t.engine as any).putPermanentInPlay({ card: c2, seat: "Alice", attachTo: w.id, statics: {}, tags: ["archetype"] });
    const before = pool(t, 0);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("act:Guide and Mentor:") && x.endsWith(":V1"))!]]);
    const pick = until(t, (x) => x.endsWith(":guide:dab"), 20);
    expect(pick).toBeDefined();
    runTrace(t.engine, [["Alice", pick!]]);
    settle(t);
    expect(pool(t, 0)).toBe(before - 1);
  });

  it("does not offer an archetype to a vampire that already has one", () => {
    const t = inPlayGuide();
    const v1 = find(t.state, "V1");
    t.state.seats[0]!.library.push({ id: "dab3", name: "Dabbler" });
    (t.engine as any).attachFromZone({ seat: "Alice", cardId: "dab3", zone: "library", attachTo: v1.id });
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("act:Guide and Mentor:") && x.endsWith(":V1"))!]]);
    until(t, (x) => x.includes(":guide:none"), 20);
    expect(ids(t).some((x) => x.endsWith(":guide:dab"))).toBe(false);
  });
});
