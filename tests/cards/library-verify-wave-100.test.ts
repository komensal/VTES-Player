/** The last six empty political actions (wave 100). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { preyOf, vampireVotes, VtesEngine } from "../../src/engine/index.ts";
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

describe("Anathema", () => {
  it("burns a vampire bled to nothing in combat and pays the opponent", () => {
    const t = called("Anathema", { title: "prince" }, "W", "", { blood: 1 });
    expect(inPlay(t, "Anathema")).toHaveLength(1);
    reopen(t, "Alice");
    const pool = t.state.seats[0]!.pool;
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    settle(t);
    expect(t.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(t.state.seats[0]!.pool).toBe(pool + 8);
  });
});

describe("Imperator", () => {
  it("grants a three-vote Camarilla title to a great vampire", () => {
    const t = called("Imperator", { sect: "camarilla" }, "V1");
    expect(find(t.state, "V1").title).toBe("imperator");
    const rf = { kind: "referendum", variant: "bloodHunt", callingMinion: null, voteGrants: {} } as never;
    expect(vampireVotes(t.state, rf, find(t.state, "V1")).votes).toBe(6);
  });
  it("plays Blood Hunt from the ash heap", () => {
    const t = called("Imperator", { sect: "camarilla" }, "V1");
    t.state.seats[0]!.ashHeap = [{ id: "bh", name: "Blood Hunt" }];
    reopen(t, "Alice");
    take(t, (o) => o.startsWith("play:Blood Hunt") && o.includes("bh"));
    settle(t);
    expect(inPlay(t, "Blood Hunt")).toHaveLength(1);
  });
});

describe("Blood Siege", () => {
  it("takes a prince's title for a Sabbat vampire and bars modifiers", () => {
    const t = board(["Blood Siege"], { title: "cardinal", sect: "sabbat" }, { title: "prince", titleCity: "Paris", sect: "camarilla" });
    take(t, card("Blood Siege"));
    take(t, (o) => o === "terms:V1:W");
    const rf = t.state.frames.find((f) => f.kind === "referendum");
    expect(rf?.kind === "referendum" && rf.noModifiers).toBe(true);
    take(t, (o) => o === "vote:caller:for");
    take(t, (o) => o.startsWith("vote:blood:V1") && o.endsWith(":for"));
    settle(t);
    expect(find(t.state, "W").title).toBeNull();
    expect(find(t.state, "V1")).toMatchObject({ title: "archbishop", titleCity: "Paris" });
  });
});

describe("Praxis Solomon", () => {
  it("is unplayable with nothing contested", () => {
    expect(offers(board(["Praxis Solomon"]), "Praxis Solomon")).toBe(false);
  });
  it("makes the chosen claimant yield", () => {
    const t = board(["Praxis Solomon"], {}, { title: "prince", titleContest: { title: "prince", city: "Paris" } });
    Object.assign(find(t.state, "N"), { title: "prince", titleContest: { title: "prince", city: "Paris" } });
    take(t, card("Praxis Solomon"));
    take(t, (o) => o === "terms:Bob:W");
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(find(t.state, "W").titleContest).toBeUndefined();
    expect(find(t.state, "N").titleContest).toBeDefined();
  });
});

describe("First Tradition: The Masquerade", () => {
  const masked = () => called("First Tradition: The Masquerade", { title: "prince" });
  it("charges two pool each unlock phase", () => {
    const t = masked();
    const pool = t.state.seats[1]!.pool;
    unlockPhaseOf(t, "Bob");
    take(t, (o) => o.endsWith(":skipTurn:play"));
    t.engine.decision();
    expect(t.state.seats[1]!.pool).toBe(pool - 2);
  });
  it("can be skipped, burning after three skips of its controller", () => {
    const t = masked();
    for (let i = 0; i < 3; i++) {
      const pool = t.state.seats[0]!.pool;
      t.state.frames.length = 1;
      unlockPhaseOf(t, "Alice");
      take(t, (o) => o.endsWith(":skipTurn:skip"));
      t.engine.decision();
      expect(t.state.seats[0]!.pool).toBe(pool);
      const tf = t.state.frames[0]!;
      expect(tf.kind === "turn" && tf.seat).not.toBe("Alice");
    }
    expect(inPlay(t, "First Tradition: The Masquerade")).toHaveLength(0);
  });
});

describe("Brinksmanship", () => {
  it("forces a withdrawal and ousts the caller when it succeeds", () => {
    const t = called("Brinksmanship");
    t.state.seats[1]!.library = [];
    t.state.seats[1]!.hand = [];
    unlockPhaseOf(t, "Bob");
    t.engine.decision();
    expect(t.state.seats[1]!.withdrawing).toBe(true);
    unlockPhaseOf(t, "Bob");
    for (let i = 0; i < 20 && t.engine.decision() && !t.state.seats[0]!.ousted; i++) passive(t);
    expect(t.state.seats[1]!.ousted).toBe(true);
    expect(t.state.seats[0]!.ousted).toBe(true);
  });
  it("ousts a Methuselah whose forced withdrawal fails", () => {
    const t = called("Brinksmanship");
    t.state.seats[1]!.library = [];
    t.state.seats[1]!.hand = [];
    unlockPhaseOf(t, "Bob");
    t.engine.decision();
    t.engine.emit({ type: "PoolBurned", seat: "Bob", amount: 1 });
    unlockPhaseOf(t, "Bob");
    for (let i = 0; i < 20 && !t.state.seats[1]!.ousted; i++) passive(t);
    expect(t.state.seats[1]!.ousted).toBe(true);
    expect(t.state.seats[0]!.ousted).toBe(false);
  });
});
