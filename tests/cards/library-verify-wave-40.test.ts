/** Sect changes and new arrivals (wave 40). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth, vampireVotes } from "../../src/engine/derived.ts";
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
const rf = (callingMinion: string | null) => ({ callingMinion }) as unknown as ReferendumFrame;

describe("Into the Fire / Out of the Frying Pan", () => {
  it("turns a vampire Sabbat, suspending a Camarilla title", () => {
    const t = start("Into the Fire", (s) => { Object.assign(find(s, "V1"), { sect: "camarilla", title: "prince" }); });
    play(t);
    expect(find(t.state, "V1")).toMatchObject({ sect: "sabbat", title: null, dormantTitle: "prince" });
    t.state.seats[0]!.hand = [{ id: "o", name: "Out of the Frying Pan" }];
    const back = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    play(back);
    expect(find(back.state, "V1")).toMatchObject({ sect: "camarilla", title: "prince" });
  });
  it("needs the right starting sect", () => {
    expect(plays(start("Into the Fire", (s) => { find(s, "V1").sect = "sabbat"; }))).toEqual([]);
    expect(plays(start("Out of the Frying Pan", (s) => { find(s, "V1").sect = "anarch"; }))).toEqual([]);
  });
});

describe("Seattle Committee", () => {
  it("locks to make an untitled vampire Anarch", () => {
    const t = start("Seattle Committee", (s) => { find(s, "V1").sect = "camarilla"; });
    play(t);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(m.engine, [["Alice", abilities(m, "Seattle Committee")[0]!]]);
    expect(find(m.state, "V1").sect).toBe("anarch");
    expect(entry(m.state, "Seattle Committee")!.locked).toBe(true);
  });
});

describe("Galaric's Legacy", () => {
  const name = "Galaric's Legacy";
  it("skips titled and Anarch vampires", () => {
    expect(plays(start(name, (s) => { find(s, "V1").title = "prince"; }))).toEqual([]);
    expect(plays(start(name, (s) => { find(s, "V1").sect = "anarch"; }))).toEqual([]);
  });
  it("makes the bearer Anarch and burns when the sect changes", () => {
    const t = start(name, (s) => { s.seats[0]!.library = [{ id: "i", name: "Into the Fire" }]; });
    play(t);
    expect(find(t.state, "V1").sect).toBe("anarch");
    const next = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    play(next);
    expect(entry(next.state, name)).toBeUndefined();
  });
});

const arrived = (s: GameState) => {
  s.seats[0]!.lastTurnEnded = 1;
  (s.frames[0] as { turnNumber: number }).turnNumber = 4;
  Object.assign(find(s, "V1"), { capacity: 8, influencedTurn: 1 });
};

describe("Legendary Vampire", () => {
  const name = "Legendary Vampire";
  it("needs a vampire who arrived in your last influence phase", () => {
    expect(plays(start(name, (s) => { find(s, "V1").capacity = 8; }))).toEqual([]);
  });
  it("gives bleed and votes", () => {
    const t = start(name, arrived);
    const before = vampireVotes(t.state, rf(null), find(t.state, "V1")).votes;
    play(t);
    expect(vampireVotes(t.state, rf(null), find(t.state, "V1")).votes).toBe(before + 2);
    const pool = t.state.seats[1]!.pool;
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    settle(m);
    expect(m.state.seats[1]!.pool).toBe(pool - 3);
  });
});

describe("Paragon", () => {
  const setup = (s: GameState) => { arrived(s); find(s, "V1").clan = "Ventrue"; find(s, "M").capacity = 3; };
  it("adds a vote only against younger callers and bites younger blockers", () => {
    const t = start("Paragon", setup);
    const young = () => vampireVotes(t.state, rf("M"), find(t.state, "V1")).votes;
    const before = young();
    play(t);
    expect(young()).toBe(before + 1);
    expect(vampireVotes(t.state, rf("V1"), find(t.state, "V1")).votes).toBe(before);
    const m = phase(t, "Alice", "minion");
    const blood = find(m.state, "M").blood;
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 30 && !m.state.eventLog.some((e) => e.type === "BlockSucceeded"); i++) passive(m);
    expect(find(m.state, "M").blood).toBe(blood - 1);
  });
});

describe("New in Town", () => {
  const name = "New in Town";
  it("slows a newcomer, who may burn it", () => {
    expect(plays(start(name, (s) => { find(s, "M").capacity = 3; }))).toEqual([]);
    const t = start(name, (s) => { arrived(s); Object.assign(find(s, "M"), { capacity: 3, influencedTurn: 3 }); });
    play(t, plays(t).find((i) => i.includes(":M:"))!);
    const b = phase(t, "Bob", "minion");
    expect(ids(b).some((i) => i.startsWith(`act:${name}:`) && i.endsWith(":M"))).toBe(true);
    expect(ids(b).some((i) => i.startsWith(`act:${name}:`) && i.endsWith(":W"))).toBe(false);
    runTrace(b.engine, [["Bob", "bleed:M"]]);
    const af = b.state.frames.find((f) => f.kind === "action")!;
    expect(currentStealth(b.state, af.kind === "action" ? af.actionId : "")).toBe(-1);
  });
});
