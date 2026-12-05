/** Patrons, camps and extra votes (wave 44). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { handSizeOf } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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

describe("The British Museum, London", () => {
  const name = "The British Museum, London";
  it("raises hand size, discounts plain equipment and unlocks the equipper", () => {
    const t = start(name);
    const before = handSizeOf(t.state, "Alice");
    play(t);
    expect(handSizeOf(t.state, "Alice")).toBe(before + 1);
    t.state.seats[0]!.hand = [{ id: "fj", name: "Flak Jacket" }];
    const m = phase(t, "Alice", "minion");
    const pool = m.state.seats[0]!.pool;
    runTrace(m.engine, [["Alice", plays(m).find((i) => i.startsWith("play:Flak Jacket"))!]]);
    for (let i = 0; i < 20 && choices(m, name).length === 0 && m.state.frames.length > 1; i++) passive(m);
    runTrace(m.engine, [["Alice", choices(m, name).find((i) => i.endsWith(":yes"))!]]);
    expect(find(m.state, "V1").locked).toBe(false);
    expect(m.state.seats[0]!.pool).toBe(pool);
  });
});

describe("Regenerative Blood", () => {
  const name = "Regenerative Blood";
  const fight = (cast: boolean) => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { clan: "Samedi", blood: 1 }); Object.assign(find(s, "M"), { strength: 2 }); });
    if (cast) play(t, plays(t).find((i) => i.includes("V1"))!);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 60 && m.state.frames.length > 1; i++) passive(m);
    return { torpor: find(m.state, "V1").inTorpor === true, blood: find(m.state, "V1").blood };
  };
  it("mends two damage with one blood", () => {
    expect(fight(false).torpor).toBe(true);
    expect(fight(true)).toEqual({ torpor: false, blood: 0 });
  });
});

describe("Twilight Camp", () => {
  const name = "Twilight Camp";
  const cast = () => {
    const t = start(name);
    play(t);
    expect(entries(t.state, name)[0]!.counters).toBe(4);
    return t;
  };
  it("turns a newly arrived vampire Anarch and burns when empty", () => {
    const t = cast();
    entries(t.state, name)[0]!.counters = 1;
    t.state.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice") } as never);
    const m = phase(t, "Alice", "minion");
    (m.engine as unknown as { emit(e: object): void }).emit({ type: "VampireEnteredPlay", seat: "Alice", minion: "U", blood: 1 });
    runTrace(m.engine, [["Alice", choices(m, name)[0]!]]);
    expect(find(m.state, "U").sect).toBe("anarch");
    expect(entries(m.state, name)).toEqual([]);
  });
  it("feeds an Anarch with a master action", () => {
    const t = cast();
    Object.assign(find(t.state, "V1"), { sect: "anarch", blood: 1 });
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":camp:V1"))!]]);
    expect(find(m.state, "V1").blood).toBe(2);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Joseph Pander", () => {
  const name = "Joseph Pander";
  const cast = () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Pander"; });
    play(t);
    return t;
  };
  it("lets the chosen Pander enter combat", () => {
    const t = cast();
    expect(acts(phase(t, "Alice", "minion"), name)).toEqual([]);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":pick:V1"))!]]);
    expect(acts(phase(m, "Alice", "minion"), name).some((i) => i.endsWith(":V1:M"))).toBe(true);
  });
  it("fails an action directed at a Pander", () => {
    const t = cast();
    const c = phase(t, "Carol", "minion");
    const pool = c.state.seats[0]!.pool;
    runTrace(c.engine, [["Carol", "bleed:N"]]);
    Object.assign(c.state.frames.find((f) => f.kind === "action")!, { targetMinion: "V1", directed: true });
    for (let i = 0; i < 30 && c.state.frames.length > 1; i++) {
      const a = abilities(c, name).find((x) => x.endsWith(":fail"));
      if (a) runTrace(c.engine, [["Alice", a]]); else passive(c);
    }
    expect(c.state.seats[0]!.pool).toBe(pool - 1);
    expect(entries(c.state, name)[0]!.locked).toBe(true);
  });
});

describe("Vox Senis", () => {
  const name = "Vox Senis";
  const referendum = (t: T) => {
    t.state.seats[0]!.hand.push({ id: "krc1", name: "Kine Resources Contested" });
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", plays(m).find((i) => i.startsWith("play:Kine"))!]]);
    for (let i = 0; i < 30 && !ids(m).some((x) => x.startsWith("terms:")); i++) passive(m);
    runTrace(m.engine, [["Alice", "terms:Bob=2,Carol=2"]]);
    return m;
  };
  it("gives every Methuselah a vote while in play", () => {
    const t = start(name);
    play(t);
    const m = referendum(t);
    const offered: string[] = [];
    for (let i = 0; i < 20 && m.state.frames.length > 1; i++) {
      const dp = m.engine.decision()!;
      if (ids(m).some((x) => x.startsWith("vote:grant:c:"))) offered.push(dp.seat);
      passive(m);
    }
    expect([...new Set(offered)].sort()).toEqual(["Alice", "Bob", "Carol"]);
  });
  it("is not played from hand on your own turn", () => {
    const m = referendum(start(name));
    expect(plays(m).filter((i) => i.startsWith("play:Vox"))).toEqual([]);
  });
});
