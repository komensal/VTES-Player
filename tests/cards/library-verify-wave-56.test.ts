/** Allies that had no effect (wave 56). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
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
  v.capacity = 11;
  v.blood = 8;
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
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T, until: (t: T) => boolean = () => false) {
  for (let i = 0; i < 80 && t.state.frames.length > 1 && !until(t); i++) passive(t);
}
function recruit(name: string, setup: (s: GameState) => void, pick: (id: string) => boolean = () => true, until?: (t: T) => boolean): T {
  const t = start(name, setup);
  const id = plays(t).find((i) => i.includes(":V1") && pick(i));
  if (!id) throw new Error(`not offered: ${plays(t).join(" ")}`);
  runTrace(t.engine, [["Alice", id]]);
  settle(t, until);
  return t;
}
function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const ally = (t: T, name: string) => t.state.seats.flatMap((s) => s.minions).find((m) => m.name === name);
/** Starts Alice's turn afresh, so her unlock sweep runs. */
function unlockPhase(t: T): T {
  const u = phase(t, "unlock", { unlockDone: false });
  u.engine.decision();
  return u;
}

describe("Bima", () => {
  const ministry = (s: GameState) => { find(s, "V1").clan = "Ministry"; s.seats[0]!.hand.push({ id: "cel", name: "Celerity" }); };
  it("takes a master Discipline from hand and has its basic level", () => {
    const t = recruit("Bima", ministry, undefined, (x) => choices(x, "Bima").length > 0);
    runTrace(t.engine, [["Alice", choices(t, "Bima").find((i) => i.endsWith(":cel"))!]]);
    expect(disciplinesOf(ally(t, "Bima")!)["cel"]).toBe("basic");
    expect(t.state.seats[0]!.hand.some((c) => c.id === "cel")).toBe(false);
  });
  it("may be burned instead, and is without a card", () => {
    const t = recruit("Bima", (s) => { find(s, "V1").clan = "Ministry"; });
    expect(ally(t, "Bima")).toBeUndefined();
  });
});

describe("Infernal Servitor", () => {
  const name = "Infernal Servitor";
  const infernal = (s: GameState) => { find(s, "V1").disciplines = { dai: "superior" }; find(s, "V1").infernal = true; };
  it("needs an infernal vampire and leaves when none remains", () => {
    expect(plays(start(name, (s) => { find(s, "V1").disciplines = { dai: "superior" }; }))).toEqual([]);
    const t = recruit(name, infernal, (i) => i.includes(":superior:"));
    expect(disciplinesOf(ally(t, name)!)).toEqual({ dai: "basic", obf: "basic" });
    find(t.state, "V1").infernal = false;
    const m = phase(t, "minion");
    m.engine.decision();
    expect(ally(m, name)).toBeUndefined();
  });
  it("is removed after a successful action", () => {
    const t = recruit(name, infernal, (i) => i.includes(":basic:"));
    const a = ally(t, name)!;
    expect(a.cannotActThisTurn ?? false).toBe(false);
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", `bleed:${a.id}`]]);
    settle(m);
    expect(ally(m, name)).toBeUndefined();
  });
});

describe("Nocturn", () => {
  const name = "Nocturn";
  const obt = (s: GameState) => { find(s, "V1").disciplines = { obt: "superior" }; s.seats[0]!.hand.push({ id: "d", name }); };
  it("may be recruited again at superior, a blood dearer", () => {
    const t = recruit(name, obt, (i) => i.includes(":superior:") && i.endsWith(":c"));
    expect(find(t.state, "V1").blood).toBe(7);
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    const again = plays(m).find((i) => i.includes(":basic:V1") && i.endsWith(":d"))!;
    expect(again).toBeDefined();
    runTrace(m.engine, [["Alice", again]]);
    settle(m);
    expect(find(m.state, "V1").blood).toBe(5);
  });
  it("is not offered again after a basic recruit", () => {
    const t = recruit(name, obt, (i) => i.includes(":basic:") && i.endsWith(":c"));
    find(t.state, "V1").locked = false;
    expect(plays(phase(t, "minion")).filter((i) => i.includes(":V1"))).toEqual([]);
  });
  it("burns in the unlock phase", () => {
    const t = recruit(name, obt, (i) => i.includes(":basic:") && i.endsWith(":c"));
    expect(ally(unlockPhase(t), name)).toBeUndefined();
  });
});

describe("Puppeteer", () => {
  const name = "Puppeteer";
  const nec = (s: GameState) => { find(s, "V1").disciplines = { nec: "superior" }; find(s, "W").capacity = 4; find(s, "W").blood = 2; find(s, "M").capacity = 5; };
  it("borrows a small vampire until the end of the turn", () => {
    const t = recruit(name, nec, (i) => i.includes(":superior:"));
    const p = ally(t, name)!;
    expect(p.blood).toBe(2);
    p.locked = false;
    p.cannotActThisTurn = false;
    const m = phase(t, "minion");
    const acts = ids(m).filter((i) => i.startsWith(`act:${name}:`));
    expect(acts.some((i) => i.endsWith(":M"))).toBe(false);
    runTrace(m.engine, [["Alice", acts.find((i) => i.endsWith(":W"))!]]);
    settle(m);
    expect(find(m.state, "W").controller).toBe("Alice");
  });
});

describe("Reanimated Corpse", () => {
  const name = "Reanimated Corpse";
  const thn = (s: GameState) => { find(s, "V1").disciplines = { thn: "superior" }; };
  it("costs X blood and lives X unlock phases", () => {
    const t = recruit(name, thn, (i) => i.includes(":basic:V1:x2:"));
    expect(find(t.state, "V1").blood).toBe(6);
    const entry = () => ally(t, name)?.attached.find((p) => p.card.name === name);
    expect(entry()?.counters).toBe(2);
    unlockPhase(t);
    expect(entry()?.counters).toBe(1);
    unlockPhase(t);
    expect(ally(t, name)).toBeUndefined();
  });
  it("is gone at once with X = 0 at basic", () => {
    const t = recruit(name, thn, (i) => i.includes(":basic:V1:x0:"));
    expect(ally(t, name)).toBeUndefined();
  });
  it("gets 2 more at superior", () => {
    const t = recruit(name, thn, (i) => i.includes(":superior:V1:x1:"));
    expect(ally(t, name)!.attached.find((p) => p.card.name === name)?.counters).toBe(3);
  });
});
