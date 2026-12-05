/** More masters: locations, a table aura and one-shots (wave 30). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "master", masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = ReturnType<typeof start>;

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
}

function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: false, unlockAbilitiesDone: false, masterActionsLeft: 1, ...over });
  for (const s of t.state.seats) for (const p of s.permanents) { p.phaseUses = 0; p.usedThisPhase = false; }
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const uncontrolled = (s: GameState, over: Partial<MinionState>[]) => {
  s.seats[0]!.uncontrolled = over.map((o, i) => ({
    card: { ...find(s, "V1"), id: `u${i}`, name: `U${i}`, attached: [], ...o },
    counters: 0,
  }));
};

describe("Ishtarri Warlord", () => {
  it("gives its Ishtarri one maneuver-or-press in combat", () => {
    expect(plays(start("Ishtarri Warlord"))).toEqual([]);
    const t = start("Ishtarri Warlord", (s) => void (find(s, "V1").clan = "Ishtarri"));
    play(t);
    expect(find(t.state, "V1").attached[0]?.statics.eitherPerCombat).toBe(1);
    const next = phase(t, "Alice", "minion");
    runTrace(next.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(next).includes("block:M"); i++) passive(next);
    runTrace(next.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 12 && !next.state.frames.some((f) => f.kind === "combat"); i++) passive(next);
    const cf = next.state.frames.find((f) => f.kind === "combat")!;
    expect(cf.kind === "combat" && cf.eitherCredits).toEqual({ acting: 1, opposing: 0 });
  });
});

describe("locations", () => {
  it("Metro Underground unlocks for 1 pool in the discard phase", () => {
    const t = start("Metro Underground");
    play(t);
    find(t.state, "V1").locked = true;
    const next = phase(t, "Alice", "discard", { discardActionsLeft: 1 });
    const pool = next.state.seats[0]!.pool;
    runTrace(next.engine, [["Alice", abilities(next, "Metro Underground")[0]!]]);
    expect([find(next.state, "V1").locked, next.state.seats[0]!.pool]).toEqual([false, pool - 1]);
  });

  it("Mbare Market feeds only an uncontrolled Laibon", () => {
    const t = start("Mbare Market, Harare", (s) => uncontrolled(s, [{ sect: "laibon" }, { sect: "camarilla" }]));
    play(t);
    const next = phase(t, "Alice", "minion");
    expect(abilities(next, "Mbare Market, Harare")).toHaveLength(1);
    runTrace(next.engine, [["Alice", abilities(next, "Mbare Market, Harare")[0]!]]);
    expect(next.state.seats[0]!.uncontrolled.map((u) => u.counters)).toEqual([1, 0]);
  });

  it("Information Network is a unique location-style lock", () => {
    const t = start("Information Network", (s) => void (find(s, "V1").clan = "Nosferatu antitribu"));
    play(t);
    expect(t.state.seats[0]!.permanents[0]?.card.name).toBe("Information Network");
  });
});

describe("The Malkavian Seven Miseries", () => {
  it("lowers stealth of political actions for the whole table", () => {
    const t = start("The Malkavian Seven Miseries", (s) => void (find(s, "V1").clan = "Malkavian"));
    play(t);
    expect(t.state.seats[0]!.permanents[0]?.aura).toMatchObject({ scope: "global", politicalStealth: -1 });
  });
});

describe("The Eternals of Sirius", () => {
  it("offers nothing without a Ministry vampire anywhere", () => {
    expect(plays(start("The Eternals of Sirius"))).toEqual([]);
  });
  it("gains pool at exactly 4 pool", () => {
    const t = start("The Eternals of Sirius", (s) => {
      find(s, "V1").clan = "Ministry";
      s.seats[0]!.pool = 5;
    });
    expect(plays(t)).toHaveLength(1);
    play(t);
    expect(t.state.seats[0]!.pool).toBe(6);
  });
  it("feeds only a big uncontrolled Ministry", () => {
    const t = start("The Eternals of Sirius", (s) => uncontrolled(s, [{ clan: "Ministry", capacity: 8 }, { clan: "Ministry", capacity: 9 }]));
    expect(plays(t)).toHaveLength(1);
    play(t);
    expect(t.state.seats[0]!.uncontrolled.map((u) => u.counters)).toEqual([0, 5]);
  });
});

describe("Framing an Ancient Grudge", () => {
  it("strips a prince free and a justicar for 3 pool", () => {
    expect(plays(start("Framing an Ancient Grudge", (s) => void (find(s, "V1").clan = "Ventrue antitribu")))).toEqual([]);
    const t = start("Framing an Ancient Grudge", (s) => {
      find(s, "V1").clan = "Ventrue antitribu";
      find(s, "M").title = "justicar";
    });
    const pool = t.state.seats[0]!.pool;
    play(t);
    expect([find(t.state, "M").title, t.state.seats[0]!.pool]).toEqual([null, pool - 3]);
  });
});

describe("Gird Minions", () => {
  it("moves pool one blood at a time until done, never the last", () => {
    const t = start("Gird Minions", (s) => {
      s.seats[0]!.pool = 3;
      Object.assign(find(s, "V1"), { blood: 0, capacity: 8 });
    });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 10 && !ids(t).some((x) => x.includes(":gird:")); i++) passive(t);
    const give = () => ids(t).find((x) => x.endsWith(":gird:V1"));
    runTrace(t.engine, [["Alice", give()!]]);
    runTrace(t.engine, [["Alice", give()!]]);
    expect(give()).toBeUndefined();
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.endsWith(":gird:done"))!]]);
    expect([t.state.seats[0]!.pool, find(t.state, "V1").blood]).toEqual([1, 2]);
  });
});
