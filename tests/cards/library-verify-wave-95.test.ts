/** Abombwe modifiers and reactions (wave 95). */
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

describe("Predator's Communion", () => {
  it("adds intercept at basic", () => {
    const t = board([], {}, { disciplines: { abo: "basic" } }, ["Predator's Communion"]);
    take(t, (o) => o === "hunt:V1");
    take(t, (o) => o === "block:W");
    expect(until(t, card("Predator's Communion:basic"))).toBeDefined();
  });
  it("lets a locked vampire unlock at superior", () => {
    const t = board([], {}, { disciplines: { abo: "superior" }, locked: true }, ["Predator's Communion"]);
    take(t, (o) => o === "bleed:V1");
    take(t, card("Predator's Communion:superior"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(false);
  });
});

describe("Predator's Mastery", () => {
  const blockable = (capacity: number, level: "basic" | "superior") => {
    const t = board(["Predator's Mastery"], { disciplines: { abo: "superior" } }, { capacity, blood: 1 });
    find(t.state, "M").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, card(`Predator's Mastery:${level}`));
    return everOffered(t, (o) => o === "block:W");
  };
  it("bars the small from blocking at superior only", () => {
    expect(blockable(4, "superior")).toBe(false);
    expect(blockable(5, "superior")).toBe(true);
    expect(blockable(4, "basic")).toBe(true);
  });
});

describe("Unseen Hibernation", () => {
  const rushed = (actor: number) => {
    const t = board(["Bum's Rush"], { capacity: actor }, { disciplines: { abo: "basic" } }, ["Unseen Hibernation"]);
    take(t, (o) => card("Bum's Rush")(o) && o.includes(":W:"));
    return t;
  };
  it("fails an action aimed at the reacting vampire", () => {
    const t = rushed(8);
    take(t, card("Unseen Hibernation"));
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
  it("does not stop an older vampire", () => {
    expect(everOffered(rushed(9), card("Unseen Hibernation"))).toBe(false);
  });
});

describe("Taking the Skin: Vulture", () => {
  it("gives intercept and a flying skin until the next unlock phase", () => {
    const t = board([], {}, { disciplines: { abo: "basic" } }, ["Taking the Skin: Vulture"]);
    take(t, (o) => o === "hunt:V1");
    take(t, (o) => o === "block:W");
    take(t, card("Taking the Skin: Vulture"));
    settle(t);
    expect(has(t, "W", "Taking the Skin: Vulture")).toBe(true);
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "unlock", unlockDone: false });
    t.engine = new VtesEngine(t.state, testRegistry);
    t.engine.decision();
    expect(has(t, "W", "Taking the Skin: Vulture")).toBe(false);
  });
});
