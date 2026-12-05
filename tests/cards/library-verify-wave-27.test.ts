/** Masters with statics and table-wide rules (wave 27). */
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
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
type T = ReturnType<typeof start>;

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t.engine).filter((i) => i.startsWith("play:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function play(t: T, id: string) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
}

const permanent = (t: T, name: string) => t.state.seats[0]!.permanents.find((p) => p.card.name === name);

describe("Ancestor Spirit", () => {
  it("only goes on a Laibon above capacity 4", () => {
    expect(plays(start("Ancestor Spirit", (s) => void Object.assign(find(s, "V1"), { sect: "laibon", capacity: 4 })))).toEqual([]);
    const t = start("Ancestor Spirit", (s) => void Object.assign(find(s, "V1"), { sect: "laibon", capacity: 5 }));
    play(t, plays(t)[0]!);
    expect(find(t.state, "V1").attached[0]?.statics.bleed).toBe(1);
  });
});

describe("Gangrel Atavism", () => {
  it("is only for a Gangrel", () => {
    expect(plays(start("Gangrel Atavism", (s) => void (find(s, "V1").clan = "Gangrel antitribu")))).toEqual([]);
    const t = start("Gangrel Atavism", (s) => void (find(s, "M").clan = "Gangrel"));
    expect(plays(t)).toHaveLength(1);
  });
});

describe("Dominion", () => {
  it("needs a Black Hand vampire without one already", () => {
    expect(plays(start("Dominion"))).toEqual([]);
    const t = start("Dominion", (s) => void (find(s, "V1").blackHand = true));
    expect(plays(t)).toHaveLength(1);
    play(t, plays(t)[0]!);
    expect(find(t.state, "V1").attached[0]?.statics.blockToll?.amount).toBe(1);
  });
});

describe("Giovanni Discrimination", () => {
  const blockCost = (clan: string) => {
    const t = start("Giovanni Discrimination", (s) => void Object.assign(find(s, "M"), { clan, blood: 3 }));
    play(t, plays(t)[0]!);
    const turn = t.state.frames[0]!;
    Object.assign(turn, { phase: "minion" });
    const next = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    runTrace(next.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(next.engine).includes("block:M"); i++) passive(next);
    runTrace(next.engine, [["Bob", "block:M"]]);
    return 3 - find(t.state, "M").blood;
  };

  it("charges only Giovanni blockers", () => {
    expect(blockCost("Giovanni")).toBe(1);
    expect(blockCost("Brujah")).toBe(0);
  });
});

describe("Gang Territory", () => {
  it("locks in the influence phase to feed an uncontrolled Brujah antitribu", () => {
    const t = start("Gang Territory", (s) => {
      find(s, "V1").clan = "Brujah antitribu";
      s.seats[0]!.uncontrolled = [
        { card: { ...find(s, "V1"), id: "u", name: "U", clan: "Brujah antitribu", attached: [] }, counters: 0 },
        { card: { ...find(s, "V1"), id: "z", name: "Z", clan: "Brujah", attached: [] }, counters: 0 },
      ];
    });
    play(t, plays(t)[0]!);
    Object.assign(t.state.frames[0]!, { phase: "influence", transfersLeft: 0 });
    const next = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    const offered = ids(next.engine).filter((i) => i.startsWith("ability:Gang Territory:"));
    expect(offered).toHaveLength(1);
    runTrace(next.engine, [["Alice", offered[0]!]]);
    expect(t.state.seats[0]!.uncontrolled.map((u) => u.counters)).toEqual([1, 0]);
    expect(permanent(next, "Gang Territory")?.locked).toBe(true);
  });
});

describe("Foundation Exhibit and City Gangrel Connections", () => {
  const own = (s: GameState) => void (find(s, "V1").clan = "Toreador antitribu");
  it("enter play as unique locations with their rules", () => {
    expect(plays(start("Foundation Exhibit"))).toEqual([]);
    const t = start("Foundation Exhibit", own);
    play(t, plays(t)[0]!);
    expect(permanent(t, "Foundation Exhibit")?.aura).toMatchObject({ votes: 1, untitledOnly: true });
    const c = start("City Gangrel Connections", (s) => void (find(s, "V1").clan = "Gangrel antitribu"));
    play(c, plays(c)[0]!);
    const entry = permanent(c, "City Gangrel Connections")!;
    const votes = testRegistry["City Gangrel Connections"]!.referendumControllerVotes!;
    expect(votes(entry, { variant: "political" } as never, c.state)).toBe(1);
    expect(votes(entry, { variant: "bloodHunt" } as never, c.state)).toBe(0);
  });

  it("may be burned by another Methuselah's vampire", () => {
    const t = start("Foundation Exhibit", own);
    play(t, plays(t)[0]!);
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion" });
    find(t.state, "M").blood = 3;
    const next = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    expect(ids(next.engine).some((i) => i.startsWith("act:Foundation Exhibit:"))).toBe(true);
  });
});
