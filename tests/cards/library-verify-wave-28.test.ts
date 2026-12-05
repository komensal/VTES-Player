/** Masters put into play with their own economy (wave 28). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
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

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t.engine).filter((i) => i.startsWith("play:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
}

/** Restart the engine on the same table in another seat's phase. */
function phase(t: T, seat: string, name: string, over: object = {}): T {
  const turn = t.state.frames[0]!;
  Object.assign(turn, { seat, phase: name, unlockDone: false, unlockAbilitiesDone: false, masterActionsLeft: 1, ...over });
  for (const s of t.state.seats) for (const p of s.permanents) { p.phaseUses = 0; p.usedThisPhase = false; }
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const inPlay = (t: T, name: string): PermanentInPlay | undefined => t.state.seats[0]!.permanents.find((p) => p.card.name === name);
const abilities = (t: T, name: string) => ids(t.engine).filter((i) => i.startsWith(`ability:${name}:`));

describe("Acquired Ventrue Assets", () => {
  it("needs a Giovanni, starts with their count and feeds one", () => {
    expect(plays(start("Acquired Ventrue Assets"))).toEqual([]);
    const t = start("Acquired Ventrue Assets", (s) => Object.assign(find(s, "V1"), { clan: "Giovanni", blood: 1, capacity: 8 }));
    play(t);
    expect(inPlay(t, "Acquired Ventrue Assets")?.counters).toBe(1);
    const next = phase(t, "Alice", "master");
    runTrace(next.engine, [["Alice", abilities(next, "Acquired Ventrue Assets")[0]!]]);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(inPlay(t, "Acquired Ventrue Assets")).toBeUndefined();
  });
});

describe("Blood Puppy", () => {
  it("holds 3 blood and offers the three unlock choices", () => {
    const t = start("Blood Puppy");
    play(t);
    expect(inPlay(t, "Blood Puppy")?.counters).toBe(3);
    const next = phase(t, "Alice", "unlock");
    for (let i = 0; i < 10 && abilities(next, "Blood Puppy").length === 0; i++) passive(next);
    expect(abilities(next, "Blood Puppy")).toHaveLength(3);
    const pool = t.state.seats[0]!.pool;
    runTrace(next.engine, [["Alice", abilities(next, "Blood Puppy")[2]!]]);
    expect(t.state.seats[0]!.pool).toBe(pool + 3);
    expect(inPlay(t, "Blood Puppy")).toBeUndefined();
  });
});

describe("Failsafe", () => {
  it("pays out only below 3 pool", () => {
    const t = start("Failsafe");
    play(t);
    expect(abilities(phase(t, "Alice", "master"), "Failsafe")).toEqual([]);
    t.state.seats[0]!.pool = 2;
    const next = phase(t, "Alice", "master");
    runTrace(next.engine, [["Alice", abilities(next, "Failsafe")[0]!]]);
    expect(t.state.seats[0]!.pool).toBe(6);
  });
});

describe("Cultivated Blood Shortage", () => {
  it("taxes a Ventrue's unlock, locking the empty one", () => {
    const t = start("Cultivated Blood Shortage", (s) => {
      Object.assign(find(s, "M"), { clan: "Ventrue", blood: 2 });
      Object.assign(find(s, "W"), { clan: "Ventrue", blood: 0 });
    });
    play(t);
    const next = phase(t, "Bob", "unlock");
    for (let i = 0; i < 20 && (t.state.frames[0] as { phase: string }).phase === "unlock"; i++) passive(next);
    expect([find(t.state, "M").blood, find(t.state, "W").locked]).toEqual([1, true]);
  });
});

describe("Command Performance", () => {
  it("locks to unlock a locked Daughter only", () => {
    const t = start("Command Performance", (s) => (find(s, "V1").clan = "Daughter of Cacophony"));
    play(t);
    expect(abilities(phase(t, "Alice", "minion"), "Command Performance")).toEqual([]);
    find(t.state, "V1").locked = true;
    const next = phase(t, "Alice", "minion");
    runTrace(next.engine, [["Alice", abilities(next, "Command Performance")[0]!]]);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(inPlay(t, "Command Performance")?.locked).toBe(true);
  });
});

describe("Carthage Remembered and Aggressive Tactics", () => {
  it("Carthage gives Brujah princes the bleed-stealth aura", () => {
    expect(plays(start("Carthage Remembered"))).toEqual([]);
    const t = start("Carthage Remembered", (s) => (find(s, "V1").clan = "Brujah"));
    play(t);
    expect(inPlay(t, "Carthage Remembered")?.auras).toHaveLength(2);
  });

  it("Aggressive Tactics shrinks only the chosen hand and may be burned by a vampire", () => {
    const t = start("Aggressive Tactics");
    play(t, plays(t).find((i) => i.includes("Bob"))!);
    expect([handSizeOf(t.state, "Alice"), handSizeOf(t.state, "Bob"), handSizeOf(t.state, "Carol")]).toEqual([7, 6, 7]);
    const next = phase(t, "Bob", "minion");
    expect(ids(next.engine).some((i) => i.startsWith("act:Aggressive Tactics:"))).toBe(true);
  });
});
