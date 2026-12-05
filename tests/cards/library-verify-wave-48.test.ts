/** More political actions that had no effect (wave 48). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const gone = (s: GameState, id: string) => !s.seats.some((x) => x.minions.some((m) => m.id === id));

/** Alice's V1 holds the title the card asks for unless the setup says else. */
function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { sect: "camarilla", title: "justicar", blood: 3, capacity: 9 });
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const terms = (t: T) => ids(t).filter((i) => i.startsWith("terms:"));
const choices = (t: T) => ids(t).filter((i) => i.startsWith("choice:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

/** Plays the card and walks to the moment the terms are chosen. */
function call(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 30 && terms(t).length === 0; i++) passive(t);
  expect(terms(t).length).toBeGreaterThan(0);
}

/** Chooses terms, votes everything Alice has in favour, and finishes. Stops at
 *  a choice the referendum asks of somebody. */
function carry(t: T, term: string | undefined = terms(t)[0]) {
  if (term) runTrace(t.engine, [["Alice", term]]);
  for (let i = 0; i < 60 && t.state.frames.length > 1 && choices(t).length === 0; i++) {
    const dp = t.engine.decision()!;
    const yes = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for") && o.id !== "vote:edge:for") : undefined;
    if (yes) runTrace(t.engine, [["Alice", yes.id]]);
    else passive(t);
  }
}
function answer(t: T, suffix: string) {
  const id = choices(t).find((i) => i.endsWith(suffix))!;
  expect(id).toBeDefined();
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
}
const pools = (s: GameState) => s.seats.map((x) => x.pool);
const uncontrolled = (id: string, over: Partial<MinionState> = {}) => ({ card: makeMinion(id, "Bob", over), counters: 0 });

const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
function finish(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1 && choices(t).length === 0; i++) passive(t);
}
const card = (id: string, name: string, tags: string[]) => ({ card: { id, name }, locked: false, usedThisPhase: false, tags, statics: {} });

const noTerms = (t: T) => { runTrace(t.engine, [["Alice", plays(t)[0]!]]); carry(t); finish(t); };
function at(t: T, over: object): T {
  Object.assign(t.state.frames[0]!, { seat: "Alice", unlockDone: true, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

describe("Hierophant", () => {
  it("gives a Ministry vampire a vote and a price for blocking them", () => {
    expect(plays(start("Hierophant"))).toEqual([]);
    const t = start("Hierophant", (s) => { find(s, "V1").clan = "Ministry"; find(s, "W").clan = "Ministry"; });
    call(t);
    expect(terms(t)).toEqual(["terms:V1", "terms:W"]);
    carry(t, "terms:W");
    expect(find(t.state, "W").attached[0]!.statics).toMatchObject({ votes: 1, blockerBloodBurn: 1 });
  });
});

describe("Political Flux", () => {
  it("sets what the next oust pays", () => {
    const t = start("Political Flux");
    call(t);
    expect(terms(t)).toHaveLength(12);
    carry(t, "terms:2");
    expect(t.state.nextOustReward).toBe(2);
  });
});

describe("Overseer", () => {
  const setup = (sect: "laibon" | "camarilla") =>
    start("Overseer", (s) => { Object.assign(find(s, "V1"), { sect, title: null }); });
  it("needs a Laibon above capacity 4", () => {
    expect(plays(setup("camarilla"))).toEqual([]);
  });
  it.each([["magaji", false], ["primogen", true]] as const)("a %s voting in favour carries it: %s", (title, passes) => {
    const t = setup("laibon");
    t.state.seats[0]!.minions.push(makeMinion("X", "Alice", { sect: title === "magaji" ? "laibon" : "camarilla", title }));
    Object.assign(find(t.state, "M"), { sect: "camarilla", title: "prince" });
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1:"))!]]);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      const vote = dp.options.find((o) =>
        (dp.seat === "Alice" && o.id === "vote:X:for") || (dp.seat === "Alice" && o.id.startsWith("vote:card:") && o.id.endsWith(":for")) ||
        (dp.seat === "Carol" && o.id === "vote:M:against"));
      if (vote) runTrace(t.engine, [[dp.seat, vote.id]]);
      else passive(t);
    }
    expect(find(t.state, "V1").title === "magaji").toBe(passes);
  });
});

describe("Snipe Hunt", () => {
  it("locks the young and keeps them locked", () => {
    const t = start("Snipe Hunt", (s) => { find(s, "W").capacity = 3; find(s, "M").capacity = 4; });
    noTerms(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "M").locked).toBe(false);
    find(t.state, "M").locked = true;
    const bob = at(t, { seat: "Bob", phase: "unlock", unlockDone: false });
    bob.engine.decision();
    expect(find(bob.state, "W").locked).toBe(true);
    expect(find(bob.state, "M").locked).toBe(false);
  });
});

describe("Watchtower: Greatest Fall", () => {
  const name = "Watchtower: Greatest Fall";
  it("needs a Seraph and feeds one Sabbat vampire per lock", () => {
    expect(plays(start(name))).toEqual([]);
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { seraph: true, sect: "sabbat", blood: 2 }); });
    noTerms(t);
    const next = at(t, { phase: "master", masterActionsLeft: 1 });
    const feed = abilities(next, name).find((i) => i.endsWith(":feed:V1"))!;
    expect(feed).toBeDefined();
    runTrace(next.engine, [["Alice", feed]]);
    expect(find(next.state, "V1").blood).toBe(3);
    expect(abilities(next, name)).toEqual([]);
  });
});

describe("Sweeper", () => {
  it("shows the top of every library once in the unlock phase", () => {
    const t = start("Sweeper", (s) => {
      Object.assign(find(s, "V1"), { sect: "anarch", title: "baron" });
      s.seats[1]!.library = [{ id: "b", name: "Sermon of Caine" }];
    });
    call(t);
    carry(t, "terms:V1");
    finish(t);
    const next = at(t, { phase: "unlock", unlockAbilitiesDone: false });
    runTrace(next.engine, [["Alice", abilities(next, "Sweeper")[0]!]]);
    expect(next.engine.decision()!.options[0]!.label).toContain("Bob: Sermon of Caine");
    answer(next, ":ok");
    expect(abilities(next, "Sweeper")).toEqual([]);
  });
});
