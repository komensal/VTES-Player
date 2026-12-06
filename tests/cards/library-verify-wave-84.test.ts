/** Martinelli's Ring, Writ of Acceptance, Light Intensifying Goggles,
 *  Polaris Coach (wave 84). */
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

describe("Martinelli's Ring", () => {
  it("keeps Serpentis cards from targeting the bearer", () => {
    const offered = (ring: boolean) => {
      const t = board(["Consignment to Duat"]);
      if (ring) give(t, "Martinelli's Ring", "W", "Bob", "ring");
      return ids(t).some((o) => o.startsWith("play:Consignment to Duat") && o.includes(":W"));
    };
    expect(offered(false)).toBe(true);
    expect(offered(true)).toBe(false);
  });
  it("burns a Serpentis card the bearer has", () => {
    const t = board();
    give(t, "Canopic Jar", "V1", "Alice", "jar");
    give(t, "Bloodstone", "V1", "Alice", "stone");
    give(t, "Martinelli's Ring", "V1", "Alice", "ring");
    expect(has(t, "V1", "Canopic Jar")).toBe(false);
    expect(has(t, "V1", "Bloodstone")).toBe(true);
  });
});

describe("Writ of Acceptance", () => {
  it("overrides the sect until it leaves play, over later changes", () => {
    const t = board();
    give(t, "Writ of Acceptance", "V1", "Alice", "writ");
    expect(find(t.state, "V1").sect).toBe("camarilla");
    t.engine.emit({ type: "MinionSectChanged", minion: "V1", sect: "anarch" });
    expect(find(t.state, "V1").sect).toBe("camarilla");
    t.engine.burnPermanent("writ");
    expect(find(t.state, "V1").sect).toBe("anarch");
  });
});

describe("Light Intensifying Goggles", () => {
  const fight = (goggles: boolean) => {
    const t = board(["Target Vitals"]);
    if (goggles) give(t, "Light Intensifying Goggles", "V1", "Alice", "gog");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  const card = (t: T) => find(t.state, "V1").attached.find((p) => p.card.name === "Light Intensifying Goggles")!;
  it("gives a maneuver in the first round", () => {
    const maneuvers = (g: boolean) => {
      const t = fight(g);
      return until(t, (o) => o.startsWith("maneuver:"), 12) !== undefined;
    };
    expect(maneuvers(true)).toBe(true);
    expect(maneuvers(false)).toBe(false);
  });
  it("catches a played aim card and lets it be played once more, then removes it", () => {
    const t = fight(true);
    take(t, (o) => o.startsWith("play:Target Vitals"));
    take(t, (o) => o.endsWith(":catchAim:keep"));
    expect(card(t).stored?.map((c) => c.name)).toEqual(["Target Vitals"]);
    expect(t.state.seats[0]!.ashHeap?.some((c) => c.name === "Target Vitals") ?? false).toBe(false);
    settle(t);
    find(t.state, "V1").locked = false;
    find(t.state, "W").locked = false;
    find(t.state, "V1").bledThisTurn = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("play:Target Vitals"));
    settle(t);
    expect(card(t).stored ?? []).toEqual([]);
    expect(t.state.seats[0]!.ashHeap?.some((c) => c.name === "Target Vitals") ?? false).toBe(false);
  });
});

describe("Polaris Coach", () => {
  const nextUnlock = (t: T) => {
    Object.assign(t.state.frames[0]!, { seat: "Carol", phase: "discard", unlockDone: true });
    t.engine = new VtesEngine(t.state, testRegistry);
  };
  const coach = (t: T) => find(t.state, "V1").attached.find((p) => p.card.name === "Polaris Coach");
  const coached = () => {
    const t = board();
    give(t, "Polaris Coach", "V1", "Alice", "coach");
    return t;
  };
  it("takes 1 blood each unlock phase or burns", () => {
    const t = coached();
    nextUnlock(t);
    take(t, (o) => o.endsWith(":coachFuel:move"));
    expect(coach(t)!.counters).toBe(1);
    expect(find(t.state, "V1").blood).toBe(5);
    nextUnlock(t);
    take(t, (o) => o.endsWith(":coachFuel:burn"));
    expect(coach(t)).toBeUndefined();
  });
  it("spends a counter for stealth while acting", () => {
    const t = coached();
    coach(t)!.counters = 1;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("ability:Polaris Coach"));
    expect(coach(t)!.counters).toBe(0);
  });
  it("bars blocking an action not directed at the bearer", () => {
    const blocks = (c: boolean) => {
      const t = board();
      if (c) give(t, "Polaris Coach", "W", "Bob", "coach");
      take(t, (o) => o === "bleed:V1");
      return until(t, (o) => o === "block:W", 8) !== undefined;
    };
    expect(blocks(false)).toBe(true);
    expect(blocks(true)).toBe(false);
  });
});
