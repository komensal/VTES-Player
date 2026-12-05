/** Small table masters (wave 35). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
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

describe("Malkavian Derangement: Paranoia", () => {
  it("stops a Malkavian antitribu acting; others cannot bear it", () => {
    expect(plays(start("Malkavian Derangement: Paranoia"))).toEqual([]);
    const t = start("Malkavian Derangement: Paranoia", (s) => { find(s, "M").clan = "Malkavian antitribu"; });
    play(t);
    const b = phase(t, "Bob", "minion");
    expect(ids(b)).not.toContain("bleed:M");
    expect(ids(b)).toContain("bleed:W");
    expect(ids(b).some((i) => i.startsWith("act:Malkavian Derangement: Paranoia:"))).toBe(true);
  });
});

describe("Oath of Loyalty", () => {
  it("stops the bearer bleeding the player", () => {
    const t = start("Oath of Loyalty", (s) => { find(s, "N").clan = "Banu Haqim"; });
    const before = ids(phase(t, "Carol", "minion"));
    expect(before).toContain("bleed:N");
    const back = phase(t, "Alice", "master");
    play(back);
    expect(ids(phase(back, "Carol", "minion"))).not.toContain("bleed:N");
  });
});

describe("Out of Control", () => {
  it("burns only a small Brujah antitribu", () => {
    const t = start("Out of Control", (s) => {
      Object.assign(find(s, "M"), { clan: "Brujah antitribu", capacity: 5 });
      Object.assign(find(s, "W"), { clan: "Brujah antitribu", capacity: 6 });
    });
    expect(plays(t)).toHaveLength(1);
    play(t);
    expect(t.state.seats[1]!.minions.map((m) => m.id)).toEqual(["W"]);
  });
});

describe("Palace Hunting Ground", () => {
  it("feeds a Guruhi only if they already have blood", () => {
    const t = start("Palace Hunting Ground", (s) => { Object.assign(find(s, "V1"), { clan: "Guruhi", blood: 1, capacity: 5 }); });
    play(t);
    expect(abilities(phase(t, "Alice", "unlock", { unlockDone: true }), "Palace Hunting Ground")).toHaveLength(1);
    find(t.state, "V1").blood = 0;
    expect(abilities(phase(t, "Alice", "unlock"), "Palace Hunting Ground")).toEqual([]);
  });
});

describe("Protected Resources", () => {
  const bled = (amount: number) => {
    const t = start("Protected Resources", (s) => { find(s, "N").bleedAmount = amount; });
    play(t);
    const c = phase(t, "Carol", "minion");
    const pool = c.state.seats[0]!.pool;
    runTrace(c.engine, [["Carol", "bleed:N"]]);
    settle(c);
    return { lost: pool - c.state.seats[0]!.pool, t: c };
  };
  it("caps the pool burned at 2", () => expect(bled(4).lost).toBe(2));
  it("burns itself after its controller's successful bleed", () => {
    const { t } = bled(1);
    expect(entry(t.state, "Protected Resources")).toBeDefined();
    const a = phase(t, "Alice", "minion");
    runTrace(a.engine, [["Alice", "bleed:V1"]]);
    settle(a);
    expect(entry(a.state, "Protected Resources")).toBeUndefined();
  });
});

describe("Strained Vitae Supply", () => {
  it("strips the stealth of the basic hunt", () => {
    const t = start("Strained Vitae Supply", (s) => { find(s, "V1").blood = 1; });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "hunt:V1"]]);
    const af = m.state.frames.find((f) => f.kind === "action")!;
    expect(currentStealth(m.state, af.kind === "action" ? af.actionId : "")).toBe(0);
  });
  it("burns once every Methuselah's worth of counters is on it", () => {
    const t = start("Strained Vitae Supply");
    play(t);
    for (const [seat, left] of [["Bob", 1], ["Carol", 1], ["Alice", 1]] as const) {
      const m = phase(t, seat, "master", { masterActionsLeft: left });
      const pool = m.state.seats.find((s) => s.id === seat)!.pool;
      runTrace(m.engine, [[seat, abilities(m, "Strained Vitae Supply")[0]!]]);
      expect(m.state.seats.find((s) => s.id === seat)!.pool).toBe(pool - 1);
    }
    expect(entry(t.state, "Strained Vitae Supply")).toBeUndefined();
  });
});

describe("Nocturn Theater", () => {
  it("locks a vampire of yours to lock one of your prey's", () => {
    const t = start("Nocturn Theater");
    play(t);
    const u = phase(t, "Alice", "unlock");
    const offered = abilities(u, "Nocturn Theater");
    expect(offered.every((i) => i.includes(":V1:"))).toBe(true);
    runTrace(u.engine, [["Alice", offered.find((i) => i.endsWith(":M"))!]]);
    expect(find(u.state, "M").locked).toBe(true);
    expect(find(u.state, "V1").locked).toBe(true);
  });
});

describe("Pentex Loves You!", () => {
  it("lets the chosen Sabbat vampire burn blood for bleed", () => {
    const name = "Pentex™ Loves You!";
    const t = start(name, (s) => { Object.assign(find(s, "N"), { sect: "sabbat", blood: 2 }); });
    play(t);
    const c = phase(t, "Carol", "minion");
    const pool = c.state.seats[0]!.pool;
    runTrace(c.engine, [["Carol", "bleed:N"]]);
    let used = false;
    for (let i = 0; i < 40 && c.state.frames.length > 1; i++) {
      const a = abilities(c, name)[0];
      const yes = ids(c).find((x) => x.includes(":offerBleed:yes"));
      if (a && !used) { used = true; runTrace(c.engine, [["Alice", a]]); }
      else if (yes) runTrace(c.engine, [["Carol", yes]]);
      else passive(c);
    }
    expect(used).toBe(true);
    expect(pool - c.state.seats[0]!.pool).toBe(2);
    expect(find(c.state, "N").blood).toBe(1);
  });
});

describe("Sense Vibrations", () => {
  it("needs a Laibon with Auspex", () => {
    expect(plays(start("Sense Vibrations", (s) => { find(s, "V1").sect = "laibon"; }))).toEqual([]);
    const t = start("Sense Vibrations", (s) => { Object.assign(find(s, "V1"), { sect: "laibon", disciplines: { aus: "basic" } }); });
    expect(plays(t)).toHaveLength(1);
  });
});

describe("Paris Opera House", () => {
  it("gives a Daughter stealth against a block attempt, not before one", () => {
    const t = start("Paris Opera House", (s) => { Object.assign(find(s, "V1"), { clan: "Daughter of Cacophony" }); });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) {
      expect(abilities(m, "Paris Opera House")).toEqual([]);
      passive(m);
    }
    runTrace(m.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 12 && abilities(m, "Paris Opera House").length === 0; i++) passive(m);
    runTrace(m.engine, [["Alice", abilities(m, "Paris Opera House")[0]!]]);
    expect(m.state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Paris Opera House")).toBe(true);
  });
});
