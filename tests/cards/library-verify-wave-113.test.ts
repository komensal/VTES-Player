/** Research and Development (wave 113). */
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
function masterOf(hand: string[]): T {
  const t = board(hand);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 2 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
describe("Research and Development", () => {
  it("Research: three library cards go face down to the research area, library shuffled", () => {
    const t = masterOf(["Research"]);
    t.state.seats[0]!.library.push({ id: "x1", name: "Dabbler" }, { id: "x2", name: "Cavalier" }, { id: "x3", name: "Tajdid" });
    const o = ids(t).find((x) => x.startsWith("play:Research:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    for (const c of ["x1", "x2", "x3"]) {
      const id = until(t, (x) => x.endsWith(`:research:${c}`), 20);
      expect(id).toBeDefined();
      runTrace(t.engine, [["Alice", id!]]);
    }
    settle(t);
    const r = inPlay(t, "Research")[0]!;
    expect((r.stored ?? []).map((c) => c.id).sort()).toEqual(["x1", "x2", "x3"]);
    expect(t.state.seats[0]!.library.some((c) => c.id === "x1")).toBe(false);
  });

  it("only one Research per game", () => {
    const t = masterOf(["Research", "Research"]);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:Research:"))!]]);
    for (let i = 0; i < 3; i++) runTrace(t.engine, [["Alice", until(t, (x) => x.includes(":research:"), 20)!]]);
    settle(t);
    phase(t, "master");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 2 });
    expect(seen(t, card("Research"))).toBe(false);
  });

  const withArea = (hand: string[]) => {
    const t = masterOf(hand);
    t.state.seats[0]!.library.push({ id: "x1", name: "Dabbler" });
    place(t, "Research");
    t.state.frames = t.state.frames.filter((f) => f.kind !== "choice");
    t.engine = new VtesEngine(t.state, testRegistry);
    const entry = inPlay(t, "Research")[0]!;
    (t.engine as any).storeCard({ holder: entry.card.id, from: "library", cardId: "x1", faceUp: false });
    return { t, entry };
  };

  it("Development: replacement draw may take a card from the research area", () => {
    const { t, entry } = withArea(["Development", "Sermon of Caine"]);
    const o = ids(t).find((x) => x.startsWith("play:Development:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    const pick = until(t, (x) => x === `choice:Research:${entry.card.id}:drawFrom:x1`, 10);
    expect(pick).toBeDefined();
    runTrace(t.engine, [["Alice", pick!]]);
    settle(t);
    expect(hand(t, 0).some((c) => c.id === "x1")).toBe(true);
    expect(entry.stored?.length ?? 0).toBe(0);
  });

  it("Development: may decline and draw from the library", () => {
    const { t, entry } = withArea(["Development"]);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:Development:"))!]]);
    const lib = until(t, (x) => x === `choice:Research:${entry.card.id}:drawFrom:library`, 10);
    expect(lib).toBeDefined();
    runTrace(t.engine, [["Alice", lib!]]);
    settle(t);
    expect(entry.stored?.length).toBe(1);
    expect(hand(t, 0).some((c) => c.id === "x1")).toBe(false);
  });

  it("an ordinary replacement draw does not offer the research area", () => {
    const { t, entry } = withArea(["Sermon of Caine", "Sermon of Caine"]);
    const before = hand(t, 0).length;
    (t.engine as any).drawToReplace("Alice");
    expect(ids(t).some((x) => x.includes(":drawFrom:"))).toBe(false);
    expect(entry.stored?.length).toBe(1);
    expect(hand(t, 0).length).toBe(before + 1);
  });
});
