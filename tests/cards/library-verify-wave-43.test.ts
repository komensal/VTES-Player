/** Black Hand masters, penalties and shadows (wave 43). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentIntercept } from "../../src/engine/derived.ts";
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

const blockedBleed = (t: T, used: string[] = []) => {
  const m = phase(t, "Alice", "minion");
  runTrace(m.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
  runTrace(m.engine, [["Bob", "block:M"]]);
  for (let i = 0; i < 60 && m.state.frames.length > 1; i++) {
    used.push(...ids(m));
    passive(m);
  }
  return m;
};

describe("Census Taker", () => {
  const name = "Census Taker";
  const bleed = (sect: "sabbat" | "camarilla") => {
    const t = start(name, (s) => { find(s, "V1").blackHand = true; });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    find(t.state, "W").sect = sect;
    const m = phase(t, "Bob", "minion");
    runTrace(m.engine, [["Bob", "bleed:W"]]);
    const pool = m.state.seats[2]!.pool;
    let used = false;
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) {
      const a = abilities(m, name).find((x) => x.endsWith(":bleed"));
      if (a) { used = true; runTrace(m.engine, [["Alice", a]]); } else passive(m);
    }
    return { used, lost: pool - m.state.seats[2]!.pool };
  };
  it("adds bleed to another Sabbat vampire only", () => {
    expect(bleed("sabbat")).toEqual({ used: true, lost: 2 });
    expect(bleed("camarilla")).toEqual({ used: false, lost: 1 });
  });
});

describe("Code of Samiel", () => {
  const name = "Code of Samiel";
  it("unlocks a Salubri antitribu who torpored a vampire, after the minion phase", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Salubri antitribu"; find(s, "M").blood = 0; });
    play(t);
    const m = blockedBleed(t);
    expect(find(m.state, "M").inTorpor).toBe(true);
    expect(find(m.state, "V1").locked).toBe(true);
    for (let i = 0; i < 10 && find(m.state, "V1").locked; i++) passive(m);
    expect(find(m.state, "V1").locked).toBe(false);
  });
});

describe("Communal Haven: Temple", () => {
  const name = "Communal Haven: Temple";
  const intercept = (sect: "sabbat" | "camarilla") => {
    const t = start(name);
    play(t);
    for (const m of t.state.seats[0]!.minions) m.sect = sect;
    const c = phase(t, "Carol", "minion");
    runTrace(c.engine, [["Carol", "bleed:N"]]);
    const af = c.state.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    Object.assign(af, { targetMinion: "V1", directed: true });
    return currentIntercept(c.state, af.actionId, "V1");
  };
  it("helps Sabbat block for Sabbat", () => {
    expect(intercept("sabbat")).toBe(1);
    expect(intercept("camarilla")).toBe(0);
  });
});

describe("Corporal Reservoir", () => {
  const name = "Corporal Reservoir";
  it("locks for blood and stays locked until paid", () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { blackHand: true, blood: 2 }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":gain"))!]]);
    expect(find(m.state, "V1").blood).toBe(3);
    const u = phase(m, "Alice", "unlock", { unlockDone: false });
    const unlock = abilities(u, name).find((i) => i.endsWith(":unlock"))!;
    expect(entries(u.state, name)[0]!.locked).toBe(true);
    runTrace(u.engine, [["Alice", unlock]]);
    expect(entries(u.state, name)[0]!.locked).toBe(false);
    expect(find(u.state, "V1").blood).toBe(2);
  });
});

describe("Fear of Mekhet", () => {
  const name = "Fear of Mekhet";
  const cast = (blood: number) => {
    const t = start(name, (s) => {
      Object.assign(find(s, "V1"), { title: "justicar", capacity: 9, blood });
      find(s, "M").title = "innerCircle";
    });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    expect(find(t.state, "V1").locked).toBe(true);
    const u = phase(t, "Alice", "unlock", { unlockDone: false });
    u.engine.decision();
    return u;
  };
  it("burns 5 blood and moves on", () => {
    const u = cast(8);
    expect(find(u.state, "V1").blood).toBe(3);
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":M"))!]]);
    expect(find(u.state, "M").attached.some((p) => p.card.name === name)).toBe(true);
  });
  it("burns a vampire who cannot pay", () => {
    expect(cast(3).state.seats[0]!.minions.some((x) => x.id === "V1")).toBe(false);
  });
  it("needs a justicar or Inner Circle member", () => {
    expect(plays(start(name, (s) => { find(s, "V1").title = "prince"; }))).toEqual([]);
  });
});

describe("Forest of Shadows", () => {
  const name = "Forest of Shadows";
  it("raises stealth to one above the blocker's intercept", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Malkavian"; });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 6 && abilities(m, name).length === 0; i++) passive(m);
    const offered = abilities(m, name);
    expect(offered.map((i) => i.split(":").pop())).toEqual(["1"]);
    runTrace(m.engine, [["Alice", offered[0]!]]);
    expect(find(m.state, "V1").turnStealth).toBe(1);
  });
});

describe("Blood Turnip", () => {
  const name = "Blood Turnip";
  it("moves with a blood to the opposing minion", () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { sect: "anarch", blood: 4 }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    const m = blockedBleed(t);
    expect(find(m.state, "M").attached.some((p) => p.card.name === name)).toBe(true);
    expect(find(m.state, "V1").attached).toEqual([]);
  });
});

describe("Insurance Scam", () => {
  const name = "Insurance Scam";
  it("burns locations for pool, one at a time", () => {
    const t = start(name);
    play(t);
    for (const id of ["l1", "l2"]) {
      t.state.seats[0]!.permanents.push({ card: { id, name: "Communal Haven: Temple" }, tags: ["location"], statics: {}, locked: false } as unknown as PermanentInPlay);
    }
    const m = phase(t, "Alice", "minion");
    const pool = m.state.seats[0]!.pool;
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":scam:l1"))!]]);
    runTrace(m.engine, [["Alice", choices(m, name).find((i) => i.endsWith(":l2"))!]]);
    expect(m.state.seats[0]!.pool).toBe(pool + 2);
    expect(abilities(m, name)).toEqual([]);
  });
});
