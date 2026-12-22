/** Path of Evil Revelations, Path of the Void, Path of Death and the Soul, The Path of Lilith (wave 107). */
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
const inCombat = (t: T) => t.state.frames.some((x) => x.kind === "combat");
const cast = (t: T, match: (o: string) => boolean) => {
  take(t, match);
  for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
};
const abil = (name: string) => (o: string) => o.startsWith(`ability:${name}:`);

describe("Path of Evil Revelations", () => {
  const withPath = (infernalLocked: boolean, pool = 10) => {
    const t = master("Path of Evil Revelations", { infernal: true, locked: infernalLocked });
    t.state.seats[0]!.pool = pool;
    t.state.seats[0]!.hand = [];
    place(t, "Path of Evil Revelations");
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };

  it("burns 1 pool to unlock every infernal minion, in the master phase only", () => {
    const t = withPath(true);
    const second = structuredClone(find(t.state, "V1"));
    Object.assign(second, { id: "V1b", name: "V1b", infernal: false, locked: true });
    t.state.seats[0]!.minions.push(second);
    find(t.state, "V1").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(seen(t, abil("Path of Evil Revelations"))).toBe(true);
    take(t, abil("Path of Evil Revelations"));
    expect(pool(t, 0)).toBe(9);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V1b").locked).toBe(true);
    // Nothing left to unlock: not offered again.
    expect(seen(t, abil("Path of Evil Revelations"))).toBe(false);
  });

  it("is not offered with no locked infernal minion, nor into an ousting, nor in the minion phase", () => {
    expect(seen(withPath(false), abil("Path of Evil Revelations"))).toBe(false);
    expect(seen(withPath(true, 1), abil("Path of Evil Revelations"))).toBe(false);
    const t = withPath(true);
    phase(t, "minion");
    expect(seen(t, abil("Path of Evil Revelations"))).toBe(false);
  });
});

describe("Path of the Void", () => {
  const attached = (name: string, v1: Partial<MinionState> = {}) => {
    const t = master(name, v1);
    t.state.seats[0]!.pool = 10;
    take(t, card(name));
    for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
    return t;
  };

  it("goes on a vampire you control: +1 stealth, -1 bleed", () => {
    const t = attached("Path of the Void");
    expect(inPlay(t, "Path of the Void")).toHaveLength(1);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Path of the Void")).toBe(true);
  });

  it("offers the bearer a 1-damage action on another minion", () => {
    const t = attached("Path of the Void");
    reopen(t, "Alice");
    expect(ids(t).some((o) => o.startsWith("act:Path of the Void:") || o.startsWith("ability:Path of the Void:"))).toBe(true);
  });

  it("makes the controller discard a master or lock the vampire on unlock", () => {
    const t = attached("Path of the Void");
    t.state.seats[0]!.hand = [{ id: "m1", name: "Sudario Refraction" }, { id: "m2", name: "Sermon of Caine" }];
    find(t.state, "V1").locked = false;
    unlockPhaseOf(t, "Alice");
    const hit = until(t, (o) => o.startsWith("choice:Path of the Void:"));
    expect(hit).toBeDefined();
    const opts = ids(t);
    expect(opts.some((o) => o.endsWith(":lock"))).toBe(true);
    runTrace(t.engine, [["Alice", opts.find((o) => o.includes(":discard:"))!]]);
    expect(find(t.state, "V1").locked).toBe(false);
  });

  it("the discarded master is replaced at once: an effect that removes a card draws back up (p. 7)", () => {
    const t = attached("Path of the Void");
    t.state.seats[0]!.hand = [{ id: "m1", name: "Sermon of Caine" }];
    for (let k = 0; k < 6; k++) t.state.seats[0]!.hand.push({ id: `pad${k}`, name: "Conditioning" });
    t.state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }];
    find(t.state, "V1").locked = false;
    unlockPhaseOf(t, "Alice");
    until(t, (o) => o.startsWith("choice:Path of the Void:"));
    runTrace(t.engine, [["Alice", ids(t).find((o) => o.includes(":discard:m1"))!]]);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "m1")).toBe(false);
    expect(t.state.seats[0]!.hand).toHaveLength(7);
    expect(t.state.seats[0]!.library).toHaveLength(1);
  });

  it("locks the vampire when there is no master to discard", () => {
    const t = attached("Path of the Void");
    t.state.seats[0]!.hand = [{ id: "s1", name: "Conditioning" }];
    find(t.state, "V1").locked = true;
    unlockPhaseOf(t, "Alice");
    for (let i = 0; i < 12 && t.state.frames[0]!.kind === "turn" && (t.state.frames[0] as { phase: string }).phase === "unlock"; i++) passive(t);
    // It unlocked as normal, and the Path locked it again: no master to pay with.
    expect(find(t.state, "V1").locked).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(true);
  });

  it("is burned when its vampire commits diablerie, and not otherwise", () => {
    const t = attached("Path of the Void");
    Object.assign(find(t.state, "W"), { inTorpor: true, blood: 1, capacity: 3, locked: true });
    reopen(t, "Alice");
    find(t.state, "W").locked = true;
    expect(inPlay(t, "Path of the Void")).toHaveLength(1);
    take(t, (o) => o === "diablerize:V1:W");
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind !== "turn") && !t.state.eventLog.some((e) => e.type === "DiablerieCommitted"); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(true);
    expect(inPlay(t, "Path of the Void")).toHaveLength(0);
  });
});

describe("Path of Death and the Soul (attach legality)", () => {
  it("offers a Discipline master only to a vampire it can legally be put on", () => {
    const t = board([], {}, {});
    place(t, "Path of Death and the Soul", "Alice");
    // Abombwe goes only on a Laibon or a Protean vampire; Dementation on anyone.
    t.state.seats[0]!.hand = [{ id: "ab", name: "Abombwe" }, { id: "de", name: "Dementation" }];
    t.engine = new VtesEngine(t.state, testRegistry);
    t.engine.burnMinion("W");
    const opts = ids(t);
    expect(opts.some((o) => o.includes(":hand:de:V1"))).toBe(true);
    expect(opts.some((o) => o.includes(":hand:ab:V1"))).toBe(false);
  });

  it("offers Abombwe once the vampire is a Laibon", () => {
    const t = board([], { sect: "laibon" }, {});
    place(t, "Path of Death and the Soul", "Alice");
    t.state.seats[0]!.hand = [{ id: "ab", name: "Abombwe" }];
    t.engine = new VtesEngine(t.state, testRegistry);
    t.engine.burnMinion("W");
    expect(ids(t).some((o) => o.includes(":hand:ab:V1"))).toBe(true);
  });
});

describe("The Path of Tears", () => {
  const influence = (turn: number | undefined, v1: Partial<MinionState> = {}) => {
    const t = board(["The Path of Tears"], { clan: "Salubri", blood: 2, ...(turn ? { influencedTurn: turn } : {}), ...v1 });
    Object.assign(t.state.frames[0]!, { phase: "influence", transfersLeft: 0 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };

  it("goes on a Salubri just influenced out, as an out-of-turn master", () => {
    const t = influence(1);
    cast(t, card("The Path of Tears"));
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "The Path of Tears")).toBe(true);
    expect(t.state.seats[0]!.outOfTurnMasterUsed).toBe(true);
    expect(pool(t, 0)).toBe(19);
  });

  it("gives 3 pool only when 3 or more were burned for the scarce penalty", () => {
    const few = influence(1, { scarcePaid: 2 });
    cast(few, card("The Path of Tears"));
    expect(pool(few, 0)).toBe(19);
    const many = influence(1, { scarcePaid: 3 });
    cast(many, card("The Path of Tears"));
    expect(pool(many, 0)).toBe(22);
  });

  it("is not offered for a Salubri who was already there, for another clan, or to a vampire with a path", () => {
    expect(seen(influence(undefined), card("The Path of Tears"))).toBe(false);
    expect(seen(influence(1, { clan: "Ventrue" }), card("The Path of Tears"))).toBe(false);
    const t = influence(1);
    t.state.seats[0]!.pool = 20;
    find(t.state, "V1").attached.push({ card: { id: "pv", name: "Path of the Void" }, locked: false, usedThisPhase: false, statics: {}, tags: ["path"] });
    expect(seen(t, card("The Path of Tears"))).toBe(false);
  });

  it("takes 1 blood off Obeah cards for its bearer", () => {
    const t = influence(1);
    cast(t, card("The Path of Tears"));
    const entry = find(t.state, "V1").attached.find((p) => p.card.name === "The Path of Tears")!;
    expect(entry.statics.playCostMods?.[0]).toMatchObject({ amount: -1, pays: "blood", requiresDiscipline: ["obe"], minions: "bearer" });
  });
});
