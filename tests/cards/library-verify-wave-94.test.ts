/** Playing combat cards from an ash heap (wave 94). */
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

const ash = (t: T, seat: string, name: string) => {
  const s = t.state.seats.find((x) => x.id === seat)!;
  (s.ashHeap ??= []).push({ id: `x-${seat}`, name });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const inAsh = (t: T, seat: string) => (t.state.seats.find((x) => x.id === seat)!.ashHeap ?? []).map((c) => c.id);

describe("Spiritual Guidance", () => {
  it("plays a combat card out of its own ash heap and removes it afterwards", () => {
    const t = fight(["Spiritual Guidance"], { clan: "Giovanni", disciplines: { vic: "basic" } });
    ash(t, "Alice", "Kraken's Kiss");
    take(t, card("Spiritual Guidance"));
    take(t, (o) => o.startsWith("play:Kraken's Kiss") && o.endsWith("x-Alice"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(inAsh(t, "Alice")).not.toContain("x-Alice");
  });
  it("is not offered over an empty ash heap", () => {
    expect(everOffered(fight(["Spiritual Guidance"], { clan: "Giovanni" }), card("Spiritual Guidance"))).toBe(false);
  });
});

describe("Reality Mirror", () => {
  it("borrows a foe's combat card, Discipline and all, and sends it home", () => {
    const t = fight(["Reality Mirror"], { clan: "Malkavian antitribu" });
    ash(t, "Bob", "Kraken's Kiss");
    take(t, card("Reality Mirror"));
    take(t, (o) => o.startsWith("play:Kraken's Kiss") && o.endsWith("x-Bob"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(inAsh(t, "Bob")).toContain("x-Bob");
    expect(inAsh(t, "Alice")).not.toContain("x-Bob");
  });
});

describe("Infernal Pursuit", () => {
  it("draws extra and discards back to hand size for the rest of combat", () => {
    const t = fight(["Infernal Pursuit"], { disciplines: { cel: "superior" } });
    const before = t.state.seats[0]!.library.length;
    take(t, card("Infernal Pursuit:superior"));
    settle(t);
    const seat = t.state.seats[0]!;
    expect(before - seat.library.length).toBeGreaterThanOrEqual(2);
    expect(seat.hand.length).toBeLessThanOrEqual(7);
  });
});
