/** Bounty (wave 111). */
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
const combatOf = (t: T) => t.state.frames.find((x) => x.kind === "combat");
function duel(hand: string[] = [], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = fight(hand, v1, w, bobHand);
  for (let i = 0; i < 12 && !(t.engine.decision()?.window === "combat.beforeRange" && t.engine.decision()?.seat === "Bob"); i++) passive(t);
  return t;
}
const call = (t: T, name: string, ...args: unknown[]) =>
  (t.engine as unknown as Record<string, (...a: unknown[]) => void>)[name]!.apply(t.engine, args);
const attach = (t: T, minion: string, counters: number) => {
  find(t.state, minion).attached.push({
    card: { id: "bounty-1", name: "Bounty" }, locked: false, usedThisPhase: false,
    statics: {}, tags: ["Bounty"], counters, controller: "Alice",
  } as never);
};

describe("Bounty", () => {
  it("goes on any ready vampire, costs X pool and holds X+1 counters", () => {
    const t = master("Bounty");
    const opt = ids(t).find((o) => o.startsWith("play:Bounty:-:W:2:"));
    expect(opt).toBeDefined();
    const before = pool(t, 0);
    runTrace(t.engine, [["Alice", opt!]]);
    settle(t);
    const entry = find(t.state, "W").attached.find((p) => p.card.name === "Bounty");
    expect(entry?.counters).toBe(3);
    expect(pool(t, 0)).toBe(before - 2);
    // Never an X that would oust the player, never a torpid vampire.
    expect(ids(master("Bounty")).some((o) => o.startsWith("play:Bounty:-:W:20:"))).toBe(false);
    expect(ids(master("Bounty", {}, { inTorpor: true })).some((o) => o.includes(":-:W:"))).toBe(false);
  });

  it("lets the opposing controller move up to 2 counters when its vampire goes to torpor in combat", () => {
    const t = duel();
    attach(t, "V1", 3);
    find(t.state, "V1").torporPending = { other: "W", by: "W" };
    const before = pool(t, 1);
    call(t, "sendPendingToTorpor");
    const pick = until(t, (o) => o === "choice:Bounty:bounty-1:bounty:2", 3);
    expect(pick).toBeDefined();
    runTrace(t.engine, [["Bob", pick!]]);
    expect(pool(t, 1)).toBe(before + 2);
    expect(find(t.state, "V1").attached.find((p) => p.card.name === "Bounty")?.counters).toBe(1);
  });

  it("burns itself when the last counter is taken", () => {
    const t = duel();
    attach(t, "V1", 2);
    find(t.state, "V1").torporPending = { other: "W", by: "W" };
    call(t, "sendPendingToTorpor");
    runTrace(t.engine, [["Bob", until(t, (o) => o.endsWith(":bounty:2"), 3)!]]);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Bounty")).toBe(false);
  });

  it("gives every counter to the opposing controller when the vampire is burned in combat, and nothing outside combat", () => {
    const t = duel();
    attach(t, "V1", 3);
    const before = pool(t, 1);
    call(t, "burnMinion", "V1");
    expect(pool(t, 1)).toBe(before + 3);
    const u = board([]);
    attach(u, "V1", 3);
    const b2 = pool(u, 1);
    call(u, "burnMinion", "V1");
    expect(pool(u, 1)).toBe(b2);
    expect(combatOf(t)).toBeDefined();
  });

  it("pays the diablerist's controller when its vampire is diablerized", () => {
    const t = board([]);
    attach(t, "V1", 3);
    const before = pool(t, 1);
    call(t, "completeDiablerieAfterBurnDecision", "W", "V1", false);
    expect(pool(t, 1)).toBe(before + 3);
  });
});

describe("Static Virtue", () => {
  const laibon = (v1: Partial<MinionState>) => {
    const t = master("Static Virtue", { sect: "laibon", capacity: 6, ...v1 });
    t.state.seats[0]!.hand.push({ id: "aye-h", name: "Aye" }, { id: "orun-h", name: "Orun" });
    t.state.seats[0]!.library.push({ id: "aye-l", name: "Aye" }, { id: "orun-l", name: "Orun" });
    return t;
  };
  const play = (t: T) => {
    const o = ids(t).find((x) => x.startsWith("play:Static Virtue:-:V1:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    until(t, (x) => x.startsWith("choice:Static Virtue:"), 12);
  };
  const named = (t: T, n: string) => find(t.state, "V1").attached.filter((p) => p.card.name === n).length;

  it("moves one Aye or one Orun, from hand or library, when the Laibon was not just influenced", () => {
    const t = laibon({});
    play(t);
    expect(ids(t).filter((x) => x.includes(":sv:") && !x.endsWith(":none")).length).toBe(4);
    runTrace(t.engine, [["Alice", "choice:Static Virtue:a0:sv:aye-l"]]);
    settle(t);
    expect(named(t, "Aye")).toBe(1);
    expect(named(t, "Orun")).toBe(0);
    expect(t.state.seats[0]!.library.some((c) => c.id === "aye-l")).toBe(false);
  });

  it("is not offered without a Laibon", () => {
    expect(ids(master("Static Virtue", { sect: "camarilla" })).some((x) => x.startsWith("play:Static Virtue:"))).toBe(false);
  });

  it("offers an Aye and an Orun per two capacity above 4 when the Laibon was influenced last turn", () => {
    const t = laibon({ capacity: 8 });
    const tf = t.state.frames[0]!;
    t.state.eventLog.push({ type: "TurnBegan", seat: "Alice", turnNumber: 1 } as never, { type: "TurnBegan", seat: "Alice", turnNumber: 4 } as never);
    find(t.state, "V1").influencedTurn = 1;
    expect(tf.kind).toBe("turn");
    play(t);
    // capacity 8 → 2 pairs → Aye, Orun, Aye, Orun; the first is an Aye.
    expect(ids(t).some((x) => x.endsWith("aye-h"))).toBe(true);
    expect(ids(t).some((x) => x.endsWith("orun-h"))).toBe(false);
  });
});
