/** Blocking reactions (wave 96). */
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

describe("Bind the Night-Walker", () => {
  const rushed = (aus: boolean) => {
    const t = board(["Bum's Rush"], aus ? { disciplines: { aus: "basic" } } : {}, { locked: true }, ["Bind the Night-Walker"]);
    t.engine.putPermanentInPlay({ card: { id: "k", name: "Kerrie" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["Kerrie"] });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => card("Bum's Rush")(o) && o.includes(":W:"));
    return t;
  };
  it("ends an action aimed at the bearer, even while locked", () => {
    const t = rushed(false);
    take(t, card("Bind the Night-Walker"));
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
  it("cannot see past Auspex", () => {
    expect(everOffered(rushed(true), card("Bind the Night-Walker"))).toBe(false);
  });
});

describe("Shattered Mirror", () => {
  const mirrored = (level: "basic" | "superior") => {
    const t = board([], { capacity: 4, blood: 3 }, { disciplines: { dem: level } }, ["Shattered Mirror"]);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, card(`Shattered Mirror:${level}`));
    settle(t);
    return t;
  };
  it("sits on the bleeder and ends the action, locking the blocker at basic only", () => {
    const a = mirrored("basic");
    expect(has(a, "V1", "Shattered Mirror")).toBe(true);
    expect(find(a.state, "W").locked).toBe(true);
    expect(a.state.seats[1]!.pool).toBe(20);
    expect(find(mirrored("superior").state, "W").locked).toBe(false);
  });
});

describe("Veiled Sight", () => {
  it("strips the actor's stealth and lets the blocker steal blood", () => {
    const t = board([], {}, { disciplines: { chi: "superior" }, blood: 6 }, ["Veiled Sight"]);
    take(t, (o) => o === "hunt:V1");
    take(t, (o) => o === "block:W");
    take(t, card("Veiled Sight:superior"));
    expect(until(t, (o) => o.startsWith("strike:") && o.includes("steal"), 30)).toBeDefined();
    expect(t.engine.decision()!.seat).toBe("Bob");
  });
});
