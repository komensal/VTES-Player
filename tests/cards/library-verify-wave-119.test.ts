/** Watchtower: The Wolves Feed (wave 119). */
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
import { auraBonus } from "../../src/engine/derived.ts";
const gehenna = (t: T) => t.engine.putPermanentInPlay({ card: { id: "geh", name: "Fall of the Camarilla" }, seat: "Bob", attachTo: null, statics: {}, tags: ["gehenna"] });
describe("Watchtower: The Wolves Feed", () => {
  const tower = (v1: Partial<MinionState> = { seraph: true, blackHand: true } as never, withGehenna = true) => {
    const t = master("Watchtower: The Wolves Feed", v1);
    if (withGehenna) gehenna(t);
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  const played = (v1: Partial<MinionState> = { seraph: true, blackHand: true } as never) => {
    const t = tower(v1);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.startsWith("play:Watchtower: The Wolves Feed:"))!]]);
    settle(t);
    return t;
  };
  it("needs a Gehenna card in play and a ready Seraph", () => {
    expect(seen(tower(), card("Watchtower: The Wolves Feed"))).toBe(true);
    expect(seen(tower({ seraph: true } as never, false), card("Watchtower: The Wolves Feed"))).toBe(false);
    expect(seen(tower({ blackHand: true } as never), card("Watchtower: The Wolves Feed"))).toBe(false);
  });
  it("Black Hand vampires get +1 stealth, and others do not", () => {
    const t = played();
    expect(inPlay(t, "Watchtower: The Wolves Feed").length).toBe(1);
    expect(auraBonus(t.state, find(t.state, "V1"), "stealth")).toBe(1);
    expect(auraBonus(t.state, find(t.state, "W"), "stealth")).toBe(0);
  });
  it("a Black Hand vampire may strike for 2R, a non-Black-Hand one may not", () => {
    const t = played({ seraph: true } as never);
    find(t.state, "W").blackHand = true;
    phase(t, "minion");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    const use = until(t, (o) => o.startsWith("ability:Watchtower: The Wolves Feed:") && o.includes(":strike:W"), 60);
    expect(use).toBeDefined();
    expect(ids(t).some((o) => o.includes(":strike:V1"))).toBe(false);
    const hp = find(t.state, "V1").blood;
    runTrace(t.engine, [[t.engine.decision()!.seat, use!]]);
    for (let i = 0; i < 40 && t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
    expect(find(t.state, "V1").blood).toBeLessThan(hp);
  });
  it("upkeep: burn X pool (X = Gehenna cards in play, min 1) or burn the card", () => {
    const t = played();
    const before = pool(t, 0);
    unlockPhaseOf(t, "Alice");
    const pay = until(t, (o) => o.endsWith(":upkeep:pay"), 30);
    expect(pay).toBeDefined();
    runTrace(t.engine, [["Alice", pay!]]);
    settle(t);
    expect(pool(t, 0)).toBe(before - 1);
    expect(inPlay(t, "Watchtower: The Wolves Feed").length).toBe(1);
    unlockPhaseOf(t, "Alice");
    const burn = until(t, (o) => o.endsWith(":upkeep:burn"), 30);
    runTrace(t.engine, [["Alice", burn!]]);
    settle(t);
    expect(inPlay(t, "Watchtower: The Wolves Feed").length).toBe(0);
  });
  it("offers a locked-free Black Hand vampire the cancel of a Gehenna card as it is played", () => {
    const t = played();
    const entry = inPlay(t, "Watchtower: The Wolves Feed")[0]!;
    const h = testRegistry["Watchtower: The Wolves Feed"]!;
    const ctx = (gehennaFlag: boolean) => ({ state: t.state, seat: "Alice", turnSeat: "Bob", window: "card.asPlayed",
      pendingCard: { isGehenna: gehennaFlag, card: { name: "Fall of the Camarilla" } }, registry: testRegistry }) as never;
    const offered = (flag: boolean) => (h.abilityOptions?.(entry, { seat: "Alice", minion: null }, ctx(flag)) ?? [])
      .some((o) => o.id.includes(":cancel:V1"));
    expect(offered(true)).toBe(true);
    expect(offered(false)).toBe(false);
    find(t.state, "V1").locked = true;
    expect(offered(true)).toBe(false);
  });
});
