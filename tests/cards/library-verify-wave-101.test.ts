/** The Red List and its Trophies (wave 101). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentIntercept, mayAttemptBlock, untargetableBy, VtesEngine } from "../../src/engine/index.ts";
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

/** Alice in her master phase with `actions` master actions. */
function masterPhase(t: T, actions = 1) {
  Object.assign(t.state.frames[0]!, { seat: "Alice", phase: "master", unlockDone: true, masterActionsLeft: actions });
  t.engine = new VtesEngine(t.state, testRegistry);
}
const uncommitted = (t: T, name: string, seat = "Alice") =>
  t.engine.putPermanentInPlay({
    card: { id: `u-${name}`, name }, seat, attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [],
  });
const worn = (t: T, name: string, id = "V1") => find(t.state, id).attached.find((p) => p.card.name === name);
/** Alice marks Bob's Red List W and V1 enters combat with it; W has no blood left to survive. */
function hunted(t: T) {
  find(t.state, "W").redList = true;
  masterPhase(t);
  take(t, (o) => o === "redlist:mark:W");
  take(t, (o) => o === "redlist:hunt:V1:W");
}

describe("the Red List (p. 41)", () => {
  it("is not huntable until marked with a master phase action", () => {
    const t = board([]);
    find(t.state, "W").redList = true;
    expect(until(t, (o) => o.startsWith("redlist:hunt"), 3)).toBeUndefined();
  });

  it("a marked minion may be attacked once each turn per vampire, for 1 blood", () => {
    const t = board([]);
    hunted(t);
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed).toBe(true);
    settle(t);
    expect(t.state.eventLog.some((ev) => ev.type === "RangeSet")).toBe(true);
    reopen(t, "Alice");
    expect(until(t, (o) => o.startsWith("redlist:hunt:V1"), 3)).toBeUndefined();
  });

  it("offers no mark for a minion that is not Red List", () => {
    const t = board([]);
    masterPhase(t);
    expect(ids(t).some((o) => o.startsWith("redlist:mark"))).toBe(false);
  });
});

describe("Trophies", () => {
  it("go into play on nobody and give nothing", () => {
    const t = board(["Trophy: Revered"]);
    masterPhase(t);
    take(t, card("Trophy: Revered"));
    settle(t);
    expect(t.state.seats[0]!.permanents.map((p) => p.card.name)).toContain("Trophy: Revered");
    expect(find(t.state, "V1").attached).toHaveLength(0);
  });

  it("burning a Red List minion in combat retrieves one and may move the others", () => {
    const t = board([], {}, { kind: "ally", blood: 1, capacity: 1 });
    t.state.seats[0]!.library.push({ id: "tr1", name: "Trophy: Revered" });
    uncommitted(t, "Trophy: Library");
    hunted(t);
    take(t, (o) => o.endsWith(":library:tr1"));
    take(t, (o) => o.endsWith(":trophyMove:move"));
    expect(worn(t, "Trophy: Revered")?.statics.bleed).toBe(2);
    expect(worn(t, "Trophy: Library")?.statics.handSize).toBe(2);
    expect(t.state.seats[0]!.permanents).toHaveLength(0);
  });

  it("a minion that is not Red List yields no Trophy", () => {
    const t = board([], {}, { kind: "ally", blood: 1, capacity: 1 });
    uncommitted(t, "Trophy: Library");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    expect(everOffered(t, (o) => o.includes("diablerieTrophy"))).toBe(false);
  });

  it("only one Revered per vampire", () => {
    const t = board([]);
    uncommitted(t, "Trophy: Revered");
    t.engine.awardTrophy("u-Trophy: Revered", "V1");
    t.engine.putPermanentInPlay({ card: { id: "second", name: "Trophy: Revered" }, seat: "Alice", attachTo: null, statics: {}, tags: testRegistry["Trophy: Revered"]!.permanentTags! });
    t.engine.awardTrophy("second", "V1");
    expect(find(t.state, "V1").attached.filter((p) => p.card.name === "Trophy: Revered")).toHaveLength(1);
  });

  it("Chosen: 4 blood and the Black Hand, or burned for nothing", () => {
    for (const answer of ["accept", "burn"] as const) {
      const t = board([], { blood: 1, locked: true });
      uncommitted(t, "Trophy: Chosen");
      t.engine.awardTrophy("u-Trophy: Chosen", "V1");
      take(t, (o) => o.endsWith(`:trophyAccept:${answer}`));
      expect(find(t.state, "V1").blood).toBe(answer === "accept" ? 5 : 1);
      expect(worn(t, "Trophy: Chosen") !== undefined).toBe(answer === "accept");
    }
  });

  it("Clan Respect: the chosen clan cannot block the bearer", () => {
    const t = board(["Trophy: Clan Respect"], {}, { clan: "Brujah" });
    masterPhase(t);
    take(t, card("Trophy: Clan Respect"));
    take(t, (o) => o.endsWith(":trophyChoose:Brujah"));
    settle(t);
    t.engine.awardTrophy(inPlay(t, "Trophy: Clan Respect")[0]!.card.id, "V1");
    reopen(t, "Alice");
    take(t, (o) => o === "bleed:V1");
    expect(everOffered(t, (o) => o === "block:W")).toBe(false);
  });

  it("Discipline: chosen on retrieval, held at superior", () => {
    const t = board([]);
    uncommitted(t, "Trophy: Discipline");
    t.engine.awardTrophy("u-Trophy: Discipline", "V1");
    take(t, (o) => o.endsWith(":trophyChoose:pot"));
    expect(worn(t, "Trophy: Discipline")?.statics.disciplineGrant).toEqual({ discipline: "pot", level: "superior" });
  });

  it("Domain: +1 intercept and a paid unlock to block", () => {
    const t = board([], {}, { locked: true, blood: 3 });
    uncommitted(t, "Trophy: Domain", "Bob");
    t.engine.awardTrophy("u-Trophy: Domain", "W");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("ability:Trophy: Domain:"));
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "W").locked).toBe(false);
    expect(currentIntercept(t.state, af.actionId, "W")).toBeGreaterThanOrEqual(1);
  });

  it("Hunting Ground: the bearer alone gains 2 in the unlock phase", () => {
    const t = board([], { blood: 1 });
    uncommitted(t, "Trophy: Hunting Ground");
    unlockPhaseOf(t, "Alice");
    expect(until(t, (o) => o.startsWith("ability:Trophy: Hunting Ground:"), 2)).toBeUndefined();
    const s = board([], { blood: 1 });
    uncommitted(s, "Trophy: Hunting Ground");
    s.engine.awardTrophy("u-Trophy: Hunting Ground", "V1");
    unlockPhaseOf(s, "Alice");
    take(s, (o) => o.startsWith("ability:Trophy: Hunting Ground:"));
    expect(find(s.state, "V1").blood).toBe(3);
  });

  it("No Questions: a counter makes the action unblockable", () => {
    const t = board([]);
    uncommitted(t, "Trophy: No Questions");
    t.engine.awardTrophy("u-Trophy: No Questions", "V1");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("ability:Trophy: No Questions:"));
    expect(worn(t, "Trophy: No Questions")?.counters).toBe(1);
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(mayAttemptBlock(t.state, af, find(t.state, "W"))).toBe(false);
  });

  it("Progeny: becomes a 2-capacity vampire of the bearer's clan; stays a card on a sterile one", () => {
    const t = board([], { clan: "Brujah", sect: "camarilla" });
    t.state.seats[0]!.library.push({ id: "disc", name: "Dementation" });
    uncommitted(t, "Trophy: Progeny");
    t.engine.awardTrophy("u-Trophy: Progeny", "V1");
    const born = find(t.state, "u-Trophy: Progeny");
    expect([born.capacity, born.blood, born.clan, born.nonUnique]).toEqual([2, 2, "Brujah", true]);
    take(t, (o) => o.endsWith(":library:disc"));
    expect(find(t.state, born.id).attached.some((p) => p.card.name === "Dementation")).toBe(true);
    const s = board([], { sterile: true });
    uncommitted(s, "Trophy: Progeny");
    s.engine.awardTrophy("u-Trophy: Progeny", "V1");
    expect(worn(s, "Trophy: Progeny")).toBeDefined();
  });

  it("Safe Passage: untargetable while ready only", () => {
    const t = board([]);
    uncommitted(t, "Trophy: Safe Passage");
    t.engine.awardTrophy("u-Trophy: Safe Passage", "V1");
    const v = find(t.state, "V1");
    expect(untargetableBy(v, "Bob", find(t.state, "W"))).toBe(true);
    expect(untargetableBy(v, "Alice", v)).toBe(false);
    v.inTorpor = true;
    expect(untargetableBy(v, "Bob", find(t.state, "W"))).toBe(false);
  });
});

describe("the printed Red List trait", () => {
  it("is read off the crypt card, not off a mention of it", async () => {
    const { hasStandaloneCryptTrait } = await import("../../src/ui/cardinfo.ts");
    expect(hasStandaloneCryptTrait("Red List: Dylan gets +1 stealth when bleeding.", "red list")).toBe(true);
    expect(hasStandaloneCryptTrait("Independent: Red List: she may burn 1 blood.", "red list")).toBe(true);
    expect(hasStandaloneCryptTrait("Sabbat. Red List.", "red list")).toBe(true);
    expect(hasStandaloneCryptTrait("Camarilla: Echo gets +1 strength in combat with a Red List minion.", "red list")).toBe(false);
  });
});
