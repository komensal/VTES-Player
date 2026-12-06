/** Charigger, Charnas the Imp, Ghoul Messenger (wave 86). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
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
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function board(hand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "independent", disciplines: { ser: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function give(t: T, name: string, to: string, seat: string, id: string) {
  t.engine.putPermanentInPlay({ card: { id, name }, seat, attachTo: to, statics: { ...testRegistry[name]!.permanentStatics }, tags: [...(testRegistry[name]!.permanentTags ?? [])] });
  t.engine = new VtesEngine(t.state, testRegistry);
}
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

describe("Charigger, The Axe", () => {
  it("takes a burning prey minion out of the game and counts a soul", () => {
    const t = board();
    give(t, "Charigger, The Axe", "V1", "Alice", "axe");
    t.engine.burnMinion("W");
    expect(t.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "MinionRemovedFromGame")).toBe(true);
    expect(find(t.state, "V1").attached.find((p) => p.card.id === "axe")!.counters).toBe(1);
  });
  it("ignores another Methuselah's minion, and adds stealth to hunts", () => {
    const t = board();
    give(t, "Charigger, The Axe", "V1", "Alice", "axe");
    t.engine.burnMinion("N");
    expect(t.state.eventLog.some((e) => e.type === "MinionBurned")).toBe(true);
    take(t, (o) => o === "hunt:V1");
    const af = t.state.frames.find((f) => f.kind === "action") as unknown as { actionId: string };
    expect(currentStealth(t.state, af.actionId)).toBe(2);
  });
});

describe("Charnas the Imp", () => {
  const placed = () => {
    const t = board(["Charnas the Imp"]);
    find(t.state, "V1").clan = "Tremere";
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o.startsWith("play:Charnas the Imp") && o.includes(":on=W:"));
    settle(t);
    expect(has(t, "W", "Charnas the Imp")).toBe(true);
    return t;
  };
  it("bites its employer in their unlock phase", () => {
    const t = placed();
    Object.assign(t.state.frames[0]!, { seat: "Alice", phase: "discard", unlockDone: true });
    t.engine = new VtesEngine(t.state, testRegistry);
    const before = find(t.state, "W").blood;
    for (let i = 0; i < 30 && find(t.state, "W").blood === before; i++) passive(t);
    expect(find(t.state, "W").blood).toBe(before - 1);
  });
  it("moves off a burning employer", () => {
    const t = placed();
    t.engine.burnMinion("W");
    take(t, (o) => o.endsWith(":relocate:V1"));
    expect(has(t, "V1", "Charnas the Imp")).toBe(true);
  });
});

describe("Ghoul Messenger", () => {
  const carrying = () => {
    const t = board();
    find(t.state, "V1").sect = "laibon";
    give(t, "Ghoul Messenger", "V1", "Alice", "msg");
    take(t, (o) => o === "act:Ghoul Messenger:msg:carry:V1:W");
    return t;
  };
  it("moves with a blood for the new employer", () => {
    const t = carrying();
    for (let i = 0; i < 20 && !has(t, "W", "Ghoul Messenger"); i++) passive(t);
    expect(has(t, "W", "Ghoul Messenger")).toBe(true);
    expect(find(t.state, "W").blood).toBe(7);
  });
  it("burns when blocked, with no combat and the blocker unlocked", () => {
    const t = carrying();
    find(t.state, "M").attached.push({ card: { id: "sb", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: { intercept: 2 }, tags: [] });
    find(t.state, "M").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "block:M");
    for (let i = 0; i < 10 && has(t, "V1", "Ghoul Messenger"); i++) passive(t);
    expect(has(t, "V1", "Ghoul Messenger")).toBe(false);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(t.state, "M").locked).toBe(false);
  });
});
