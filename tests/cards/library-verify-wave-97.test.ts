/** Repulsion, Sleep Unseen, Glare of Lies (wave 97). */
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

describe("Repulsion", () => {
  it("offers a long-range-only maneuver after an announced use", () => {
    const t = board(["Repulsion"], { disciplines: { pre: "basic" } });
    take(t, (o) => o === "bleed:V1");
    take(t, card("Repulsion:basic"));
    take(t, (o) => o === "block:W");
    expect(until(t, (o) => o === "maneuver:credit", 30)).toBeDefined();
    expect(t.engine.decision()!.seat).toBe("Alice");
  });
  it("stays on the vampire for +1 stealth at superior", () => {
    const t = board(["Repulsion"], { disciplines: { obe: "superior" } });
    take(t, (o) => o === "bleed:V1");
    take(t, card("Repulsion:superior"));
    settle(t);
    expect(has(t, "V1", "Repulsion")).toBe(true);
  });
});

describe("Sleep Unseen", () => {
  const slept = (level: "basic" | "superior") => {
    const t = board(["Sleep Unseen"], { disciplines: { obf: level } });
    take(t, (o) => o === "bleed:V1");
    take(t, card(`Sleep Unseen:${level}`));
    settle(t);
    return t;
  };
  it("lies on the vampire after a successful action", () => {
    const t = slept("basic");
    expect(has(t, "V1", "Sleep Unseen")).toBe(true);
  });
  it("needs superior Auspex to be reached at superior", () => {
    const t = slept("superior");
    expect(find(t.state, "V1").attached[0]!.statics).toMatchObject({ untargetableNeedsSuperior: true });
  });
});

describe("Glare of Lies", () => {
  const glared = (level: "basic" | "superior") => {
    const t = board(["Conditioning", "Bonding"], {}, { disciplines: { aus: level, obe: level } }, ["Glare of Lies"]);
    take(t, (o) => o === "bleed:V1");
    take(t, card(`Glare of Lies:${level}`));
    settle(t);
    return { pool: 20 - t.state.seats[1]!.pool, t };
  };
  it("shows the hand, and at superior shrinks the bleed by its modifiers", () => {
    const a = glared("basic");
    expect(a.t.state.eventLog.some((e) => e.type === "CardsRevealed" && e.to === "Bob")).toBe(true);
    expect(a.pool).toBe(1);
    expect(glared("superior").pool).toBe(0);
  });
});
