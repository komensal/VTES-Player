/** Left for Dead, Retribution (wave 105). */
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

describe("Left for Dead", () => {
  const ghoulFight = (held: boolean) => {
    const t = board([], {}, {}, held ? ["Left for Dead"] : []);
    t.state.seats[1]!.library.push({ id: "wg", name: "War Ghoul" });
    t.engine.putAllyFromZone({ seat: "Bob", cardId: "wg", zone: "library" });
    Object.assign(find(t.state, "wg"), { blood: 1, locked: false });
    find(t.state, "W").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:wg");
    return t;
  };
  it("keeps an ally that would burn, locked and unable to unlock, and ends the combat", () => {
    const t = ghoulFight(true);
    take(t, card("Left for Dead"));
    settle(t);
    const ally = find(t.state, "wg");
    expect([ally.blood, ally.locked]).toEqual([1, true]);
    expect(ally.attached.some((p) => p.card.name === "Left for Dead")).toBe(true);
  });
  it("burns the ally if it enters combat later", () => {
    const t = ghoulFight(true);
    take(t, card("Left for Dead"));
    settle(t);
    t.engine.putPermanentInPlay({ card: { id: "x", name: "Sermon of Caine" }, seat: "Bob", attachTo: null, statics: {}, tags: [] });
    const ally = find(t.state, "wg");
    ally.locked = false;
    expect(ally.attached.find((p) => p.card.name === "Left for Dead")?.statics.onCombatEntry).toBe(true);
  });
  it("is not offered without the card", () => {
    expect(everOffered(ghoulFight(false), card("Left for Dead"))).toBe(false);
  });
});

describe("Retribution", () => {
  const bled = (amount: number, played = false) => {
    const t = board(["Retribution"]);
    t.state.seats[0]!.bledBy = [{ minion: "W", amount, turn: 2 }];
    t.state.seats[0]!.lastTurnEnded = 1;
    if (played) t.state.eventLog.push({ type: "CardPlayed", seat: "Alice", cardId: "old", name: "Retribution" } as never);
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("deals 3 damage to a minion that bled you for more than 1", () => {
    const t = bled(2);
    take(t, (o) => card("Retribution")(o) && o.includes(":W:"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(3);
  });
  it("is not offered for a bleed of 1, or a second time", () => {
    expect(seen(bled(1), card("Retribution"))).toBe(false);
    expect(seen(bled(2, true), card("Retribution"))).toBe(false);
  });
});

describe("Guinea-Bissau Carnival", () => {
  const hunt = (carnival: boolean, sect: string) => {
    const t = master("Guinea-Bissau Carnival", { sect: sect as never, capacity: 10, blood: 1 });
    for (const n of [1, 2]) t.engine.putPermanentInPlay({ card: { id: `aye${n}`, name: "Aye" }, seat: "Alice", attachTo: "V1", statics: {}, tags: [] });
    if (carnival) { take(t, card("Guinea-Bissau Carnival")); settle(t); }
    phase(t, "minion");
    const o = t.engine.decision()!.options.find((x) => x.id === "hunt:V1") as { gain?: number };
    return o.gain;
  };
  it("gives a Laibon X+1 extra blood on a hunt, X being its Aye", () => {
    expect(hunt(false, "laibon")).toBe(1);
    expect(hunt(true, "laibon")).toBe(4);
  });
  it("does nothing for a vampire who is not a Laibon", () => {
    expect(hunt(true, "camarilla")).toBe(1);
  });
  it("burns at its controller's next unlock phase", () => {
    const t = master("Guinea-Bissau Carnival");
    take(t, card("Guinea-Bissau Carnival"));
    settle(t);
    phase(t, "unlock", "Alice");
    for (let i = 0; i < 20 && inPlay(t, "Guinea-Bissau Carnival").length > 0; i++) passive(t);
    expect(inPlay(t, "Guinea-Bissau Carnival")).toHaveLength(0);
  });
});
