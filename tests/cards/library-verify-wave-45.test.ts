/** Luanda, High Museum, Glass Walker Pact, Treatment, Ephor (wave 45). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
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
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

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
const holder = (s: GameState, name: string) =>
  s.seats.find((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)].some((p) => p.card.name === name))?.id;
const entries = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).filter((p) => p.card.name === name);

describe("Powerbase: Luanda", () => {
  const name = "Powerbase: Luanda";
  it("locks to let one vampire fight this turn", () => {
    const t = start(name, (s) => { find(s, "V1").sect = "laibon"; });
    play(t);
    const fights = (x: T) => acts(x, name).filter((i) => i.includes(":rush:"));
    expect(fights(phase(t, "Alice", "minion"))).toEqual([]);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":pick:V1"))!]]);
    expect(entries(m.state, name)[0]!.locked).toBe(true);
    expect(acts(phase(m, "Alice", "minion"), name).some((i) => i.endsWith(":V1:M"))).toBe(true);
  });
});

describe("High Museum of Art, Atlanta", () => {
  const name = "High Museum of Art, Atlanta";
  it("pays 4 while held and takes it back on a steal", () => {
    const t = start(name);
    const pool = t.state.seats[0]!.pool;
    const bob = t.state.seats[1]!.pool;
    play(t);
    expect(t.state.seats[0]!.pool).toBe(pool + 4);
    const m = phase(t, "Bob", "minion");
    runTrace(m.engine, [["Bob", acts(m, name).find((i) => i.endsWith(":M"))!]]);
    settle(m);
    expect(holder(m.state, name)).toBe("Bob");
    expect(m.state.seats[0]!.pool).toBe(pool);
    expect(m.state.seats[1]!.pool).toBe(bob + 4);
  });
});

describe("Glass Walker Pact", () => {
  const name = "Glass Walker Pact";
  const cast = (top: string) => {
    const t = start(name, (s) => { find(s, "V1").clan = "Giovanni"; find(s, "V1").blood = 1; });
    play(t);
    t.state.seats[0]!.library = [{ id: "top", name: top }];
    Object.assign(find(t.state, "M"), { locked: true, blood: 3 });
    const u = phase(t, "Alice", "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name).find((i) => i.endsWith(":from:M"))!]]);
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":V1"))!]]);
    return u;
  };
  it("moves blood and survives a minion card", () => {
    const u = cast("Sermon of Caine");
    expect(find(u.state, "M").blood).toBe(2);
    expect(find(u.state, "V1").blood).toBe(2);
    expect(u.state.seats[0]!.library).toEqual([]);
  });
  it("burns itself on a master", () => {
    expect(entries(cast("Insurance Scam").state, name)).toEqual([]);
  });
});

describe("The Treatment", () => {
  const name = "The Treatment";
  const bledBy = (s: GameState) => { find(s, "V1").clan = "Ravnos"; Object.assign(find(s, "M"), { title: "prince", bledSeats: { Alice: 99 } }); };
  it("wounds the prince on unlock", () => {
    const t = start(name, bledBy);
    play(t, plays(t).find((i) => i.includes(":M"))!);
    Object.assign(find(t.state, "M"), { locked: true, blood: 3 });
    const u = phase(t, "Bob", "unlock", { unlockDone: false });
    u.engine.decision();
    expect(find(u.state, "M")).toMatchObject({ locked: false, blood: 2 });
  });
  it("needs a prince who has bled you", () => {
    expect(plays(start(name, (s) => { find(s, "V1").clan = "Ravnos"; find(s, "M").title = "prince"; }))).toEqual([]);
  });
});

describe("Ephor", () => {
  const name = "Ephor";
  it("forces a contested title to be yielded", () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { clan: "Ventrue", capacity: 9 }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    Object.assign(find(t.state, "M"), { titleContest: { title: "prince", city: "Chicago" } });
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", acts(m, name).find((i) => i.endsWith(":M"))!]]);
    settle(m);
    expect((find(m.state, "M") as { titleContest?: unknown }).titleContest).toBeUndefined();
  });
});
