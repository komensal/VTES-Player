/** Burn replacement, sharpened weapons, traps and marks (wave 90). */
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

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board(hand, v1, w);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

describe("Reform Body", () => {
  const burned = (level: "basic" | "superior") => {
    const t = board(["Reform Body"], { disciplines: { vic: level } });
    t.engine.burnMinion("V1");
    take(t, card(`Reform Body:${level}`));
    settle(t);
    return find(t.state, "V1");
  };
  it("sends the vampire to torpor instead, gaining blood at superior", () => {
    expect(burned("basic")).toMatchObject({ inTorpor: true, blood: 6 });
    expect(burned("superior")).toMatchObject({ inTorpor: true, blood: 8 });
  });
  it("leaves a diablerist with nothing", () => {
    const t = board(["Reform Body"], { disciplines: { vic: "basic" }, inTorpor: true }, { blood: 2 });
    t.engine.commitDiablerie("W", "V1");
    take(t, card("Reform Body"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "W").blood).toBe(2);
  });
  it("may be declined", () => {
    const t = board(["Reform Body"], { disciplines: { vic: "basic" } });
    t.engine.burnMinion("V1");
    passive(t);
    settle(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
  });
});

describe("Strike at the True Flesh", () => {
  const struck = (level: "basic" | "superior" | null) => {
    const t = board(level ? ["Strike at the True Flesh"] : [], { disciplines: level ? { qui: level } : {} });
    const h = testRegistry["Bastard Sword"]!;
    t.engine.putPermanentInPlay({ card: { id: "bs", name: "Bastard Sword" }, seat: "Alice", attachTo: "V1", statics: { ...h.permanentStatics }, tags: [...(h.permanentTags ?? [])] });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.includes("bs") && !o.startsWith("play:"));
    if (level) take(t, card(`Strike at the True Flesh:${level}`));
    settle(t);
    return 6 - find(t.state, "W").blood;
  };
  it("adds a point of weapon damage at superior only", () => {
    const base = struck(null);
    expect(struck("basic")).toBe(base);
    expect(struck("superior")).toBe(base + 1);
  });
});

describe("Trap", () => {
  const rounds = (play: boolean) => {
    const t = fight(play ? ["Trap"] : []);
    if (play) take(t, card("Trap"));
    settle(t);
    return 6 - find(t.state, "V1").blood;
  };
  it("presses to continue three times by itself", () => {
    expect(rounds(false)).toBe(1);
    expect(rounds(true)).toBe(4);
  });
});

describe("Tortured Confession", () => {
  it("ends combat and shows the hand when the foe falls into torpor", () => {
    const t = fight(["Tortured Confession"], {}, { blood: 0 });
    t.state.seats.find((s) => s.id === "Bob")!.hand = [{ id: "b1", name: "Sermon of Caine" }];
    take(t, card("Tortured Confession"));
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "CardsRevealed" && e.to === "Alice")).toBe(true);
  });
  it("is not usable against a standing vampire", () => {
    expect(everOffered(fight(["Tortured Confession"]), card("Tortured Confession"))).toBe(false);
  });
});

describe("Tracker's Mark", () => {
  const marked = () => {
    const t = fight(["Tracker's Mark"], { clan: "Salubri antitribu" }, { clan: "Tremere" });
    take(t, card("Tracker's Mark"));
    settle(t);
    return t;
  };
  it("marks the wounded foe and opens a rush against a Tremere", () => {
    const t = marked();
    expect(has(t, "W", "Tracker's Mark")).toBe(true);
    find(t.state, "V1").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t).some((o) => o.startsWith("act:Tracker's Mark") && o.includes(":hunt:V1"))).toBe(true);
  });
  it("can be burned by the marked minion", () => {
    const t = marked();
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    find(t.state, "W").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t).some((o) => o.startsWith("act:Tracker's Mark") && o.endsWith(":W"))).toBe(true);
  });
});
