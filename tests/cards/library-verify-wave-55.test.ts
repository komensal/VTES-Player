/** Retainers and an ally that had no effect (wave 55). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { capacityOf, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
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
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  state.seats[0]!.pool = 20;
  const v = find(state, "V1");
  v.capacity = 9;
  v.blood = 6;
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T, until: (t: T) => boolean = () => false) {
  for (let i = 0; i < 80 && t.state.frames.length > 1 && !until(t); i++) passive(t);
}
function employ(name: string, setup: (s: GameState) => void = () => {}, pick: (id: string) => boolean = () => true): T {
  const t = start(name, setup);
  runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1") && pick(i))!]]);
  settle(t);
  return t;
}
function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
/** V1 bleeds and Bob's W blocks. */
function blocked(t: T): T {
  find(t.state, "V1").locked = false;
  const m = phase(t, "minion");
  runTrace(m.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(m).includes("block:W"); i++) passive(m);
  runTrace(m.engine, [["Bob", "block:W"]]);
  return m;
}
const attached = (t: T, minion: string, name: string) => find(t.state, minion).attached.find((p) => p.card.name === name);
const weapon = (id: string, name: string) => ({ card: { id, name }, statics: {}, tags: ["equipment", "weapon", "gun"], locked: false, usedThisPhase: false });

describe("Redcap Wilder", () => {
  const name = "Redcap Wilder";
  const myt = (level: "basic" | "superior") => (s: GameState) => { find(s, "V1").disciplines = { myt: level }; find(s, "W").blood = 2; };
  it("makes a small vampire burn a blood to attempt a block", () => {
    const t = employ(name, myt("basic"));
    expect(find(t.state, "V1").blood).toBe(4);
    const m = blocked(t);
    expect(find(m.state, "W").blood).toBe(1);
  });
  it("is free for a vampire of capacity 7", () => {
    const t = employ(name, (s) => { myt("basic")(s); find(s, "W").capacity = 7; });
    const m = blocked(t);
    expect(find(m.state, "W").blood).toBe(2);
  });
  it("costs 1 less at superior", () => {
    const t = employ(name, myt("superior"), (i) => i.includes(":superior:"));
    expect(find(t.state, "V1").blood).toBe(5);
  });
});

describe("Spiritual Protector", () => {
  const name = "Spiritual Protector";
  it("needs a Giovanni and stops the blocker using equipment", () => {
    expect(plays(start(name))).toEqual([]);
    const t = employ(name, (s) => { find(s, "V1").clan = "Giovanni"; find(s, "W").attached.push(weapon("g", ".44 Magnum")); });
    const m = blocked(t);
    settle(m, (x) => x.engine.decision()?.seat === "Bob" && ids(x).includes("strike:hand"));
    expect(ids(m).some((i) => i.includes("g"))).toBe(false);
  });
  it("without it the blocker may shoot", () => {
    const t = start("Sermon of Caine", (s) => { find(s, "W").attached.push(weapon("g", ".44 Magnum")); });
    const m = blocked(t);
    settle(m, (x) => x.engine.decision()?.seat === "Bob" && ids(x).includes("strike:hand"));
    expect(ids(m).some((i) => i.includes(":g"))).toBe(true);
  });
});

describe("Camarilla Vitae Slave", () => {
  const name = "Camarilla Vitae Slave";
  it("adds capacity and a level until the next master phase", () => {
    const t = employ(name, (s) => { find(s, "V1").clan = "Lasombra"; find(s, "V1").disciplines = { pot: "basic", dom: "superior" }; });
    expect(capacityOf(find(t.state, "V1"))).toBe(10);
    const m = phase(t, "master", { masterActionsLeft: 1 });
    expect(abilities(m, name).map((i) => i.split(":").pop())).toEqual(["pot"]);
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(disciplinesOf(find(m.state, "V1"))["pot"]).toBe("superior");
    m.engine.burnPermanent(attached(m, "V1", name)!.card.id);
    expect(disciplinesOf(find(m.state, "V1"))["pot"]).toBe("superior");
  });
});

describe("Duma Rafiki", () => {
  const name = "Duma Rafiki";
  const akunanse = (s: GameState) => { find(s, "V1").clan = "Akunanse"; find(s, "W").capacity = 9; find(s, "W").blood = 6; find(s, "V1").strength = 0; };
  it("may burn the opposing weapon instead of its damage", () => {
    const t = employ(name, (s) => { akunanse(s); find(s, "W").attached.push(weapon("g", ".44 Magnum")); });
    const m = blocked(t);
    settle(m, (x) => choices(x, name).length > 0);
    runTrace(m.engine, [["Alice", choices(m, name).find((i) => i.endsWith(":g"))!]]);
    settle(m);
    expect(attached(m, "W", ".44 Magnum")).toBeUndefined();
    expect(find(m.state, "W").blood).toBe(6);
  });
  it("inflicts 1 damage on an unarmed opponent", () => {
    const t = employ(name, akunanse);
    const m = blocked(t);
    settle(m);
    expect(find(m.state, "W").blood).toBe(5);
  });
});

describe("Emerald Legionnaire", () => {
  const name = "Emerald Legionnaire";
  const heap = (n: number) => [{ id: "e2", name }, ...Array.from({ length: n }, (_, i) => ({ id: `x${i}`, name: "Sermon of Caine" }))];
  const harbinger = (n: number) => (s: GameState) => { find(s, "V1").clan = "Harbinger of Skulls"; s.seats[0]!.ashHeap = heap(n); };
  function recruited(n: number): T {
    const t = employ(name, harbinger(n));
    const ally = t.state.seats[0]!.minions.find((x) => x.name === name)!;
    expect(ally).toBeDefined();
    return t;
  }
  it("offers nothing with as many copies as Harbingers", () => {
    expect(abilities(phase(recruited(7), "unlock"), name)).toEqual([]);
  });
  it("removes 7 cards to return another when a Harbinger is unmatched", () => {
    const t = recruited(7);
    t.state.seats[0]!.minions.push({ ...structuredClone(find(t.state, "V1")), id: "H2", name: "Second Harbinger" });
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    for (let i = 0; i < 7; i++) runTrace(u.engine, [["Alice", choices(u, name)[0]!]]);
    expect(u.state.seats[0]!.minions.filter((x) => x.name === name)).toHaveLength(2);
    expect(u.state.seats[0]!.ashHeap).toEqual([]);
  });
  it("needs seven other cards", () => {
    const t = recruited(6);
    t.state.seats[0]!.minions.push({ ...structuredClone(find(t.state, "V1")), id: "H2", name: "Second Harbinger" });
    expect(abilities(phase(t, "unlock"), name)).toEqual([]);
  });
});
