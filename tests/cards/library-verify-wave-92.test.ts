/** Heaven's Gate, Shotgun Ritual, Target Retainer, Fata Amria (wave 92). */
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
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

describe("Heaven's Gate", () => {
  const ghoulFight = (obe: "basic" | "superior") => {
    const t = board([], {}, {}, ["Heaven's Gate"]);
    t.state.seats[1]!.library.push({ id: "wg", name: "War Ghoul" });
    t.engine.putAllyFromZone({ seat: "Bob", cardId: "wg", zone: "library" });
    Object.assign(find(t.state, "wg"), { blood: 1, locked: false });
    Object.assign(find(t.state, "M"), { locked: false, blood: 3, disciplines: { obe } });
    find(t.state, "W").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:wg");
    return t;
  };
  it("saves an ally that would burn and benches it for the turn", () => {
    for (const [level, life] of [["basic", 1], ["superior", 2]] as const) {
      const t = ghoulFight(level);
      take(t, card(`Heaven's Gate:${level}`));
      settle(t);
      expect(find(t.state, "wg")).toMatchObject({ blood: life, gatedThisTurn: true });
      expect(find(t.state, "M").blood).toBe(2);
    }
  });
  it("may be declined, and the ally burns", () => {
    const t = ghoulFight("basic");
    expect(until(t, card("Heaven's Gate"))).toBeDefined();
    passive(t);
    settle(t);
    expect(t.state.seats[1]!.minions.some((m) => m.id === "wg")).toBe(false);
  });
});

describe("Shotgun Ritual", () => {
  const first = (ritual: boolean) => {
    const t = fight(["Shotgun Ritual", "Walk of Flame"], { disciplines: { tha: "superior" } });
    if (ritual) take(t, card("Shotgun Ritual"));
    return everOffered(t, card("Walk of Flame"));
  };
  it("opens a strike that normally waits for the second round", () => {
    expect(first(false)).toBe(false);
    expect(first(true)).toBe(true);
  });
});

describe("Target Retainer", () => {
  const aimed = (retainer: boolean) => {
    const t = fight(["Target Retainer"]);
    const h = testRegistry["Mr. Winthrop"]!;
    t.engine.putPermanentInPlay({ card: { id: "ret", name: "Mr. Winthrop" }, seat: "Bob", attachTo: "W", statics: {}, tags: [...(h.permanentTags ?? [])] });
    find(t.state, "W").attached.find((p) => p.card.id === "ret")!.life = 2;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => card("Target Retainer")(o) && o.includes(":ret:") === retainer);
    take(t, (o) => o === "strike:hand");
    settle(t);
    const w = find(t.state, "W");
    return { blood: w.blood, life: w.attached.find((p) => p.card.id === "ret")?.life };
  };
  it("hits the retainer, or hits the minion harder", () => {
    expect(aimed(true)).toEqual({ blood: 6, life: 1 });
    expect(aimed(false)).toEqual({ blood: 4, life: 2 });
  });
});

describe("Fata Amria", () => {
  it("is pinned on the foe, who may burn it instead of unlocking", () => {
    const t = fight(["Fata Amria"], { disciplines: { chi: "basic" } });
    take(t, card("Fata Amria:basic"));
    settle(t);
    expect(has(t, "W", "Fata Amria")).toBe(true);
    find(t.state, "W").locked = true;
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "unlock", unlockDone: false });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o.endsWith("burnAtUnlock:burn"));
    expect(has(t, "W", "Fata Amria")).toBe(false);
    expect(find(t.state, "W").locked).toBe(true);
  });
  it("can land on the actor after a successful bleed at superior", () => {
    const t = board([], { disciplines: {} }, { locked: false }, ["Fata Amria"]);
    Object.assign(find(t.state, "W"), { disciplines: { chi: "superior" } });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, card("Fata Amria:superior"));
    settle(t);
    expect(has(t, "V1", "Fata Amria")).toBe(true);
  });
});
