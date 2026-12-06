/** Equipment that had no effect (wave 57). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { capacityOf, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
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
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  state.seats[0]!.pool = 20;
  const v = find(state, "V1");
  v.capacity = 9;
  v.blood = 6;
  const w = find(state, "W");
  w.capacity = 9;
  w.blood = 6;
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
function equip(name: string, setup: (s: GameState) => void = () => {}, until?: (t: T) => boolean): T {
  const t = start(name, setup);
  const id = plays(t).find((i) => i.includes(":V1"));
  if (!id) throw new Error(`not offered: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", id]]);
  settle(t, until);
  return t;
}
function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
function fight(t: T): T {
  find(t.state, "V1").locked = false;
  const m = phase(t, "minion");
  runTrace(m.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(m).includes("block:W"); i++) passive(m);
  runTrace(m.engine, [["Bob", "block:W"]]);
  settle(m, (x) => x.engine.decision()?.seat === "Alice" && ids(x).includes("strike:hand"));
  return m;
}
const entry = (t: T, name: string) =>
  t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).find((p) => p.card.name === name);
const strikeWith = (t: T, name: string) =>
  runTrace(t.engine, [["Alice", abilities(t, name).find((i) => i.endsWith(":strike"))!]]);

describe("Elixir of Distillation", () => {
  const name = "Elixir of Distillation";
  const anarch = (s: GameState) => { find(s, "V1").sect = "anarch"; };
  it("needs an anarch; distils blood and capacity until the controller locks the victim", () => {
    expect(plays(start(name))).toEqual([]);
    const m = fight(equip(name, anarch));
    strikeWith(m, name);
    settle(m);
    expect(find(m.state, "W").blood).toBe(5);
    expect(capacityOf(find(m.state, "W"))).toBe(8);
    expect(entry(m, name)).toBeUndefined();
    find(m.state, "W").locked = false;
    const b = phase(m, "master", { masterActionsLeft: 1 }, "Bob");
    runTrace(b.engine, [["Bob", "restore:W"]]);
    expect(capacityOf(find(b.state, "W"))).toBe(9);
    expect(find(b.state, "W").locked).toBe(true);
  });
});

describe("Garrote", () => {
  const name = "Garrote";
  const strong = (s: GameState) => { find(s, "V1").strength = 3; find(s, "W").blood = 1; };
  it("may burn a vampire going to torpor", () => {
    const m = fight(equip(name, strong));
    strikeWith(m, name);
    settle(m, (x) => choices(x, name).length > 0);
    runTrace(m.engine, [["Alice", choices(m, name).find((i) => i.endsWith(":burn"))!]]);
    settle(m);
    expect(m.state.seats[1]!.minions.some((x) => x.id === "W")).toBe(false);
    expect(entry(m, name)).toBeUndefined();
  });
  it("is a close-range strike only", () => {
    const m = fight(equip(name, strong));
    expect(abilities(m, name).some((i) => i.endsWith(":strike"))).toBe(true);
    const cf = m.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.range = "long";
    expect(abilities(m, name).some((i) => i.endsWith(":strike"))).toBe(false);
  });
  it("or let them go to torpor", () => {
    const m = fight(equip(name, strong));
    strikeWith(m, name);
    settle(m, (x) => choices(x, name).length > 0);
    runTrace(m.engine, [["Alice", choices(m, name).find((i) => i.endsWith(":spare"))!]]);
    settle(m);
    expect(find(m.state, "W").inTorpor).toBe(true);
    expect(entry(m, name)).toBeDefined();
  });
});

describe("Gran Madre di Dio, Italy", () => {
  const name = "Gran Madre di Dio, Italy";
  const ally = (s: GameState) => { s.seats[1]!.ashHeap = [{ id: "a", name: "Informant" }]; };
  it("locks a minion the prey puts in play", () => {
    const t = equip(name, ally);
    const m = phase(t, "minion");
    m.engine.returnAllyFromAshHeap("Bob", "a");
    expect(find(m.state, "a").locked).toBe(true);
  });
  it("but not during an unlock phase", () => {
    const t = equip(name, ally);
    const u = phase(t, "unlock");
    u.engine.returnAllyFromAshHeap("Bob", "a");
    expect(find(u.state, "a").locked).toBe(false);
  });
});

describe("Orb of Ulain", () => {
  it("carries both of its protections", () => {
    const t = equip("Orb of Ulain");
    const e = entry(t, "Orb of Ulain")!;
    expect(e.statics.untargetableByDisciplines).toContain("aus");
    expect(e.statics.playCostMod?.whileBearerActing).toBe(true);
  });
});

describe("Learjet", () => {
  const name = "Learjet";
  it("offers an extra draw after the bearer plays a card while acting", () => {
    const t = equip(name);
    find(t.state, "V1").locked = false;
    t.state.seats[0]!.hand.push({ id: "g", name: ".44 Magnum" });
    t.state.seats[0]!.library = [{ id: "x1", name: "Sermon of Caine" }, { id: "x2", name: "Sermon of Caine" }];
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", plays(m).find((i) => i.includes(":V1") && i.endsWith(":g"))!]]);
    settle(m, (x) => choices(x, name).length > 0);
    expect(choices(m, name)).toHaveLength(1);
  });
});

describe("Pier 13, Port of Baltimore", () => {
  const name = "Pier 13, Port of Baltimore";
  it("equips from hand in the influence phase", () => {
    const t = equip(name);
    t.state.seats[0]!.hand = [{ id: "g", name: ".44 Magnum" }];
    const pool = t.state.seats[0]!.pool;
    const i = phase(t, "influence", { transfersLeft: 0 });
    runTrace(i.engine, [["Alice", abilities(i, name)[0]!]]);
    expect(find(i.state, "V1").attached.some((p) => p.card.id === "g")).toBe(true);
    expect(i.state.seats[0]!.pool).toBe(pool - 2);
  });
});

describe("Mokolé Blood", () => {
  const name = "Mokolé Blood";
  it("takes Serpentis cards from library and ash heap onto itself", () => {
    const t = equip(name, (s) => {
      find(s, "V1").clan = "Ministry";
      s.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }, { id: "s1", name: "Typhonic Beast" }, { id: "n", name: "Sermon of Caine" }];
      s.seats[0]!.ashHeap = [{ id: "s2", name: "Typhonic Beast" }];
    }, (x) => choices(x, name).length > 0);
    expect(choices(t, name).map((i) => i.split(":").pop()).sort()).toEqual(["none", "s1", "s2"]);
    runTrace(t.engine, [["Alice", choices(t, name).find((i) => i.endsWith(":s1"))!]]);
    runTrace(t.engine, [["Alice", choices(t, name).find((i) => i.endsWith(":s2"))!]]);
    settle(t);
    expect(entry(t, name)?.stored?.length).toBe(2);
  });
});

describe("Codex of the Damned", () => {
  const name = "Codex of the Damned";
  it("raises Blood Sorcery and feeds the others after a diablerie", () => {
    const t = equip(name, (s) => {
      find(s, "V1").disciplines = { tha: "basic" };
      s.seats[0]!.minions.push(makeMinion("Y", "Alice", { capacity: 2, blood: 1 }), makeMinion("T", "Alice", { capacity: 5, blood: 0, inTorpor: true }));
      s.seats[0]!.ashHeap = [{ id: "d", name: "Celerity" }];
    });
    expect(disciplinesOf(find(t.state, "V1"))["tha"]).toBe("superior");
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "diablerize:V1:T"]]);
    settle(m, (x) => choices(x, name).length > 0);
    expect(find(m.state, "Y").blood).toBe(2);
    runTrace(m.engine, [["Alice", choices(m, name)[0]!]]);
    expect(find(m.state, "Y").attached.some((p) => p.card.name === "Celerity")).toBe(true);
  });
});
