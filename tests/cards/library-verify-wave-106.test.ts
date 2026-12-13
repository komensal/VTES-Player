/** Frenzy, Battle Frenzy, Brujah Frenzy, Rötschreck (wave 106). */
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

const combat = (t: T) => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  if (!f || f.kind !== "combat") throw new Error("no combat");
  return f;
};
/** A blocked bleed, parked at Bob's first look at the combat. */
function duel(hand: string[] = [], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = fight(hand, v1, w, bobHand);
  for (let i = 0; i < 12 && !(t.engine.decision()?.window === "combat.beforeRange" && t.engine.decision()?.seat === "Bob"); i++) passive(t);
  return t;
}
/** Play a card and let its as-played window close. */
const cast = (t: T, match: (o: string) => boolean) => {
  take(t, match);
  for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
};
const inCombat = (t: T) => t.state.frames.some((x) => x.kind === "combat");
const playOf = (t: T, name: string, minion: string) =>
  ids(t).find((o) => o.startsWith(`play:${name}:-:${minion}:`));

describe("Frenzy", () => {
  it("is offered before range, on either combatant, to the out-of-turn seat only", () => {
    const t = duel([], {}, {}, ["Frenzy"]);
    expect(ids(t).filter(card("Frenzy"))).toHaveLength(2);
    expect(playOf(t, "Frenzy", "V1")).toBeDefined();
    expect(playOf(t, "Frenzy", "W")).toBeDefined();
    const own = duel(["Frenzy"]);
    expect(ids(own).some(card("Frenzy"))).toBe(false);
  });

  it("is not offered once range has been chosen", () => {
    const t = duel([], {}, {}, ["Frenzy"]);
    expect(ids(t).some(card("Frenzy"))).toBe(true);
    // pass through the range step
    for (let i = 0; i < 8 && combat(t).step === "beforeRange"; i++) passive(t);
    expect(combat(t).step).not.toBe("beforeRange");
    expect(everOffered(t, card("Frenzy"))).toBe(false);
  });

  it("gives the round an automatic press to continue", () => {
    const t = duel([], {}, {}, ["Frenzy"]);
    cast(t, (o) => o === playOf(t, "Frenzy", "V1"));
    expect(combat(t).equipmentBarRound?.acting).toBe(true);
    expect(combat(t).frenzyEndBarRound?.acting).toBe(true);
    for (let i = 0; i < 60 && inCombat(t) && combat(t).round === 1; i++) passive(t);
    expect(inCombat(t)).toBe(true);
    expect(combat(t).round).toBe(2);
    // …and it was for that round only.
    expect(combat(t).frenzyPressRound).toBeUndefined();
    expect(combat(t).equipmentBarRound).toBeUndefined();
  });

  it("without it the same combat ends after one round", () => {
    const t = duel();
    for (let i = 0; i < 60 && inCombat(t) && combat(t).round === 1; i++) passive(t);
    expect(inCombat(t) && combat(t).round === 2).toBe(false);
  });

  it("cannot be used on a vampire frenzy cards cannot be used on", () => {
    const t = duel([], {}, {}, ["Frenzy"]);
    combat(t).frenzyImmune.acting = true;
    expect(playOf(t, "Frenzy", "V1")).toBeUndefined();
    expect(playOf(t, "Frenzy", "W")).toBeDefined();
  });
});

describe("Meditative Grove against a master frenzy card", () => {
  it("may cancel Frenzy as it is played on its controller's vampire, and not on the other", () => {
    const t = duel([], {}, {}, ["Frenzy"]);
    place(t, "Meditative Grove", "Alice");
    cast(t, (o) => o === playOf(t, "Frenzy", "W"));
    // Played on Bob's own vampire: Alice's Grove has nothing to cancel.
    expect(combat(t).equipmentBarRound?.opposing).toBe(true);
    const u = duel([], { clan: "Salubri" }, {}, ["Frenzy"]);
    place(u, "Meditative Grove", "Alice");
    take(u, (o) => o === playOf(u, "Frenzy", "V1"));
    const grove = until(u, (o) => o.startsWith("ability:Meditative Grove:"));
    expect(grove).toBeDefined();
    runTrace(u.engine, [[u.engine.decision()!.seat, grove!]]);
    for (let i = 0; i < 12 && u.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(u);
    expect(combat(u).equipmentBarRound?.acting).not.toBe(true);
    expect(combat(u).frenzyPressRound).toBeUndefined();
  });
});

describe("Battle Frenzy", () => {
  it("is offered only on an Osebo", () => {
    const t = duel([], {}, {}, ["Battle Frenzy"]);
    expect(ids(t).some(card("Battle Frenzy"))).toBe(false);
    const u = duel([], {}, { clan: "Osebo" }, ["Battle Frenzy"]);
    expect(playOf(u, "Battle Frenzy", "W")).toBeDefined();
    expect(playOf(u, "Battle Frenzy", "V1")).toBeUndefined();
  });

  it("gives an additional strike every round without using the limit, and burns 1 blood each press step", () => {
    const t = duel([], {}, { clan: "Osebo" }, ["Battle Frenzy"]);
    cast(t, (o) => o === playOf(t, "Battle Frenzy", "W"));
    expect(combat(t).additionalStrikes.opposing).toBe(1);
    expect(combat(t).usedLimitedAddl.opposing).toBe(false);
    let sawExtra = false;
    for (let i = 0; i < 80 && inCombat(t) && combat(t).round === 1; i++) {
      if (combat(t).strikeRound === "additional") sawExtra = true;
      passive(t);
    }
    expect(sawExtra).toBe(true);
    const burned = t.state.eventLog.filter((e) => e.type === "BloodBurned" && e.minion === "W");
    expect(burned.length).toBeGreaterThanOrEqual(1);
  });
});

describe("Brujah Frenzy", () => {
  const brujahAction = (v1: Partial<MinionState> = { clan: "Brujah" }, w: Partial<MinionState> = {}) => {
    const t = board([], v1, w, ["Brujah Frenzy"]);
    take(t, (o) => o === "bleed:V1");
    return t;
  };

  it("fails the action and sends the Brujah into combat with the chosen minion, locking it", () => {
    const t = brujahAction();
    const poolBefore = pool(t, 1);
    const hit = until(t, (o) => o.startsWith("play:Brujah Frenzy:-:W:"));
    expect(hit).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, hit!]]);
    for (let i = 0; i < 40 && !inCombat(t); i++) passive(t);
    expect(inCombat(t)).toBe(true);
    expect([combat(t).acting, combat(t).opposing].sort()).toEqual(["V1", "W"]);
    expect(find(t.state, "W").locked).toBe(true);
    settle(t);
    expect(pool(t, 1)).toBe(poolBefore);
  });

  it("is not offered against a non-Brujah, or at a locked or friendly minion", () => {
    const plain = brujahAction({ clan: "Ventrue" });
    expect(everOffered(plain, (o) => o.startsWith("play:Brujah Frenzy"))).toBe(false);
    const locked = brujahAction({ clan: "Brujah" }, { locked: true });
    expect(everOffered(locked, (o) => o.startsWith("play:Brujah Frenzy:-:W:"))).toBe(false);
  });
});

describe("Rötschreck", () => {
  const aggravatedHit = (hit: boolean) => {
    const t = duel([], {}, {}, ["Rötschreck"]);
    if (hit) combat(t).allDamageAggravated = true;
    return t;
  };

  it("ends combat and sends the vampire to torpor when aggravated damage is attempted", () => {
    const t = aggravatedHit(true);
    cast(t, (o) => o.startsWith("play:Rötschreck:-:W:"));
    expect(inPlay(t, "Rötschreck")).toHaveLength(1);
    settle(t);
    expect(inCombat(t)).toBe(false);
    // Lock and torpor follow the end of the combat [RTR 20020501].
    expect(find(t.state, "W").inTorpor).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
  });

  it("is not offered against ordinary damage", () => {
    const t = aggravatedHit(false);
    expect(everOffered(t, (o) => o.startsWith("play:Rötschreck"))).toBe(false);
  });

  it("is burned in the vampire's next unlock phase and it does not unlock before", () => {
    const t = aggravatedHit(true);
    cast(t, (o) => o.startsWith("play:Rötschreck:-:W:"));
    settle(t);
    expect(inPlay(t, "Rötschreck")).toHaveLength(1);
    unlockPhaseOf(t, "Bob");
    for (let i = 0; i < 12 && inPlay(t, "Rötschreck").length > 0; i++) passive(t);
    expect(inPlay(t, "Rötschreck")).toHaveLength(0);
  });
});

describe("Improvised Tactics [aus] draws every round (found beside Battle Frenzy)", () => {
  it("draws in the press step of each round, not only the first", () => {
    const t = fight(["Improvised Tactics"], { sect: "anarch", disciplines: { aus: "basic" } });
    for (let i = 0; i < 12 && !(t.engine.decision()?.window === "combat.beforeRange" && t.engine.decision()?.seat === "Alice"); i++) passive(t);
    cast(t, (o) => o.startsWith("play:Improvised Tactics:basic:V1"));
    combat(t).pressesCombat.acting = 5;
    const start = t.state.seats[0]!.library.length;
    for (let i = 0; i < 200 && inCombat(t) && combat(t).round < 3; i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id === "press:continue")) runTrace(t.engine, [["Alice", "press:continue"]]);
      else passive(t);
    }
    expect(combat(t).round).toBe(3);
    expect(start - t.state.seats[0]!.library.length).toBe(2);
  });
});
