/** Reactions of a blocker (wave 61). */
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
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const choices = (t: T) => ids(t).filter((i) => i.startsWith("choice:"));
const combat = (t: T) => t.state.frames.find((f) => f.kind === "combat") as Record<string, unknown> | undefined;

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}
const over = (t: T) => until(t, (x) => x.state.frames.length === 1);

function acting(name: string, setup: (s: GameState) => void, block = true): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [{ id: "r", name }];
  state.seats[1]!.library = [{ id: "f", name: "Sermon of Caine" }, { id: "g", name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 4, blood: 3 });
  for (const id of ["W", "M"]) Object.assign(find(state, id), { capacity: 9, blood: 5, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  if (block) {
    until(t, (x) => ids(x).includes("block:W"));
    runTrace(t.engine, [["Bob", "block:W"]]);
  }
  return t;
}
const bob = (t: T) => until(t, (x) => x.engine.decision()?.seat === "Bob" && plays(x).length > 0);
const use = (t: T, match: string) => runTrace(t.engine, [["Bob", plays(t).find((i) => i.includes(match))!]]);

describe("Mental Maze", () => {
  it("ends the action; only the basic locks the blocker, and Ministry plays it free", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = acting("Mental Maze", (s) => Object.assign(find(s, "W"), { disciplines: { obf: level }, clan: "Ministry" }));
      const pool = t.state.seats[1]!.pool;
      bob(t);
      use(t, `:${level}:`);
      over(t);
      expect(find(t.state, "W").locked).toBe(level === "basic");
      expect(find(t.state, "W").blood).toBe(5);
      expect(t.state.seats[1]!.pool).toBe(pool);
    }
  });
});

describe("Bloodstorm of Chorazin", () => {
  it("hurts the actor and ends the action", () => {
    const t = acting("Bloodstorm of Chorazin", (s) => { find(s, "W").clan = "Baali"; });
    bob(t);
    use(t, ":r");
    over(t);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(find(t.state, "W").locked).toBe(true);
  });
});

describe("Guardian Vigil", () => {
  it("offers every mix the vampire has, and blocks without locking", () => {
    const t = acting("Guardian Vigil", (s) => Object.assign(find(s, "W"), { sect: "anarch", disciplines: { cel: "basic", for: "basic" } }), false);
    bob(t);
    const mine = plays(t).filter((i) => i.split(":")[3] === "W");
    expect(mine.length).toBe(3);
    use(t, "cel+for");
    until(t, (x) => !!combat(x));
    expect(find(t.state, "W").locked).toBe(false);
  });
});

describe("Hard Case", () => {
  const armed = (level: string) => (s: GameState) => {
    find(s, "W").disciplines = { for: level as "basic" };
    find(s, "V1").attached.push({ card: { id: "gun", name: ".44 Magnum" }, tags: ["equipment", "weapon"], statics: {}, locked: false, counters: 0 } as never);
  };
  it("cancels the combat, and superior takes the gun", () => {
    for (const level of ["basic", "superior"]) {
      const t = acting("Hard Case", armed(level));
      bob(t);
      use(t, `:${level}:`);
      if (level === "superior") {
        until(t, (x) => choices(x).length > 0);
        runTrace(t.engine, [["Bob", choices(t)[0]!]]);
      }
      over(t);
      expect(find(t.state, "V1").attached.length).toBe(level === "basic" ? 1 : 0);
      expect(find(t.state, "V1").blood).toBe(3);
      expect(find(t.state, "W").blood).toBe(4);
    }
  });
});

describe("Veil of Silence", () => {
  it("superior strikes first and bars the dodge", () => {
    const t = acting("Veil of Silence", (s) => { find(s, "W").disciplines = { qui: "superior" }; });
    bob(t);
    use(t, ":superior:");
    until(t, (x) => !!combat(x)?.["noDodgeFirstRound"]);
    expect(combat(t)!["noDodgeFirstRound"]).toEqual({ acting: true, opposing: false });
    expect(combat(t)!["firstStrikeHandMeleeRound"]).toEqual({ acting: false, opposing: true });
  });
});
