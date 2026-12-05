/** Carnivale, Cairo Airport, Obsession, Lazarene Inquisitor (wave 36). */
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
  // The first card replaces the played one (p. 7).
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const acts = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`act:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}
function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  settle(t);
}
function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const entry = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.name === name);

describe("Carnivale", () => {
  it("burns for stealth only once a block makes it matter", () => {
    const t = start("Carnivale", (s) => { find(s, "V1").clan = "Toreador"; });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) {
      expect(abilities(m, "Carnivale")).toEqual([]);
      passive(m);
    }
    runTrace(m.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 12 && abilities(m, "Carnivale").length === 0; i++) passive(m);
    runTrace(m.engine, [["Alice", abilities(m, "Carnivale")[0]!]]);
    expect(entry(m.state, "Carnivale")).toBeUndefined();
    expect(m.state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Carnivale")).toBe(true);
  });
});

describe("Cairo Int'l Airport", () => {
  const name = "Cairo Int'l Airport";
  it("burns a counter off the prey's uncontrolled minion", () => {
    const t = start(name, (s) => {
      s.seats[1]!.uncontrolled = [{ card: { ...find(s, "M"), id: "u1" }, counters: 2 }];
      s.seats[2]!.uncontrolled = [{ card: { ...find(s, "N"), id: "u2" }, counters: 2 }];
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    const offered = acts(m, name);
    expect(offered).toHaveLength(1);
    runTrace(m.engine, [["Alice", offered[0]!]]);
    settle(m);
    expect(m.state.seats[1]!.uncontrolled[0]!.counters).toBe(1);
  });
  it("offers nothing against a bare uncontrolled minion", () => {
    const t = start(name, (s) => { s.seats[1]!.uncontrolled = [{ card: { ...find(s, "M"), id: "u1" }, counters: 0 }]; });
    play(t);
    expect(acts(phase(t, "Alice", "minion"), name)).toEqual([]);
  });
});

describe("Obsession", () => {
  const unlock = (blood: number) => {
    const t = start("Obsession", (s) => { Object.assign(find(s, "M"), { clan: "Toreador antitribu", blood, locked: true }); });
    play(t);
    const c = phase(t, "Alice", "influence", { transfersLeft: 0 });
    for (let i = 0; i < 40 && !ids(c).some((x) => x.includes(":obsession:")); i++) passive(c);
    return c;
  };
  it("asks for a blood to unlock", () => {
    const c = unlock(2);
    expect(c.engine.decision()!.seat).toBe("Bob");
    expect(find(c.state, "M").locked).toBe(true);
    runTrace(c.engine, [["Bob", ids(c).find((x) => x.endsWith(":obsession:pay"))!]]);
    expect(find(c.state, "M")).toMatchObject({ locked: false, blood: 1 });
  });
  it("burns a bloodless bearer", () => {
    const c = unlock(0);
    expect(ids(c).filter((x) => x.includes(":obsession:"))).toHaveLength(1);
    runTrace(c.engine, [["Bob", ids(c).find((x) => x.endsWith(":obsession:burn"))!]]);
    expect(c.state.seats[1]!.minions.map((m) => m.id)).toEqual(["W"]);
  });
});

describe("Lazarene Inquisitor", () => {
  const name = "Lazarene Inquisitor";
  it("burns up to two blood from a chosen vampire at +1 stealth", () => {
    expect(plays(start(name))).toEqual([]);
    const t = start(name, (s) => { find(s, "V1").clan = "Harbinger of Skulls"; });
    play(t);
    const m = phase(t, "Alice", "minion");
    const before = find(m.state, "W").blood;
    runTrace(m.engine, [["Alice", acts(m, name).find((i) => i.includes(":drain:W:2:"))!]]);
    settle(m);
    expect(find(m.state, "W").blood).toBe(before - 2);
    expect(find(m.state, "V1").locked).toBe(true);
  });
});
