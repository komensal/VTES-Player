/** Weapons that had no effect (wave 52). */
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
function equip(t: T) {
  runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1"))!]]);
  settle(t, (x) => choices(x, "Dagger").length > 0);
}
/** Equips the weapon, then bleeds into a block by Bob's W, up to V1's strike. */
function fight(name: string, setup: (s: GameState) => void = () => {}): T {
  const t = start(name, setup);
  equip(t);
  settle(t);
  find(t.state, "V1").locked = false;
  Object.assign(t.state.frames[0]!, { phase: "minion" });
  const m = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
  runTrace(m.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(m).includes("block:W"); i++) passive(m);
  runTrace(m.engine, [["Bob", "block:W"]]);
  settle(m, (x) => x.engine.decision()?.seat === "Alice" && ids(x).includes("strike:hand"));
  return m;
}
const use = (t: T, name: string, suffix: string) =>
  runTrace(t.engine, [["Alice", abilities(t, name).find((i) => i.endsWith(suffix))!]]);
const entry = (t: T, name: string) =>
  t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).find((p) => p.card.name === name);

describe("Rowan Ring", () => {
  const name = "Rowan Ring";
  it("sends the opposing vampire to torpor and goes with them", () => {
    const t = fight(name);
    use(t, name, ":strike");
    settle(t);
    const w = find(t.state, "W");
    expect(w.inTorpor).toBe(true);
    expect(w.blood).toBe(6);
    expect(w.noUnlockWhileTorpor).toBe(true);
    expect(w.attached.some((p) => p.card.name === name)).toBe(true);
  });
});

describe("Wooden Stake", () => {
  const name = "Wooden Stake";
  it("torpors a vampire who takes more than 1 damage from it", () => {
    const t = fight(name, (s) => { find(s, "V1").strength = 2; });
    use(t, name, ":strike");
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
    expect(find(t.state, "W").attached.some((p) => p.card.name === name)).toBe(true);
  });
  it("does not on a single point", () => {
    const t = fight(name, (s) => { find(s, "V1").strength = 1; });
    use(t, name, ":strike");
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

describe("Sword of Nuln", () => {
  const name = "Sword of Nuln";
  it("is a Tremere weapon whose damage costs double to heal", () => {
    expect(plays(start(name))).toEqual([]);
    const t = fight(name, (s) => { find(s, "V1").clan = "Tremere"; find(s, "V1").strength = 2; });
    use(t, name, ":strike");
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

describe("Dagger", () => {
  const name = "Dagger";
  it("offers a second Dagger from the ash heap when equipped from hand", () => {
    const t = start(name, (s) => { s.seats[0]!.ashHeap = [{ id: "d2", name }]; });
    equip(t);
    runTrace(t.engine, [["Alice", choices(t, name)[0]!]]);
    settle(t);
    expect(find(t.state, "V1").attached.filter((p) => p.card.name === name)).toHaveLength(2);
    expect(t.state.seats[0]!.ashHeap).toEqual([]);
  });
  it("has a ranged alternative that puts it aside", () => {
    const t = fight(name, (s) => { find(s, "V1").strength = 1; });
    const alt = abilities(t, name).find((i) => i.endsWith(":altStrike"))!;
    runTrace(t.engine, [["Alice", alt]]);
    expect(entry(t, name)?.setAside).toBeDefined();
  });
});

describe("Talith", () => {
  const name = "Talith";
  it("offers a Ravnos a first strike against the opposing weapon", () => {
    const t = fight(name, (s) => {
      find(s, "V1").clan = "Ravnos";
      find(s, "W").attached.push({ card: { id: "x", name: "Poker" }, statics: {}, tags: ["equipment", "weapon", "melee"], locked: false, usedThisPhase: false });
    });
    use(t, name, ":destroy:x");
    settle(t);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "x")).toBe(false);
  });
  it("offers none with no weapon to destroy", () => {
    const t = fight(name, (s) => { find(s, "V1").clan = "Ravnos"; });
    expect(abilities(t, name).some((i) => i.includes(":destroy:"))).toBe(false);
  });
});

describe("Blade of Enoch", () => {
  const name = "Blade of Enoch";
  it("strikes only above capacity 5", () => {
    expect(abilities(fight(name), name).some((i) => i.endsWith(":strike"))).toBe(true);
    expect(abilities(fight(name, (s) => { find(s, "V1").capacity = 5; find(s, "V1").blood = 3; }), name)).toEqual([]);
  });
});

describe("Tinglestripe", () => {
  const name = "Tinglestripe";
  it("does nothing without Mytherceria, and offers 1R only at superior", () => {
    expect(abilities(fight(name), name)).toEqual([]);
    const basic = abilities(fight(name, (s) => { find(s, "V1").disciplines = { myt: "basic" }; }), name);
    expect(basic.map((i) => i.split(":").pop())).toEqual(["strike"]);
    const sup = abilities(fight(name, (s) => { find(s, "V1").disciplines = { myt: "superior" }; }), name);
    expect(sup.map((i) => i.split(":").pop()).sort()).toEqual(["altStrike", "strike"]);
  });
});

describe("Poker and Kerrie", () => {
  it("Poker strikes at strength+1", () => {
    const t = fight("Poker", (s) => { find(s, "V1").strength = 1; });
    use(t, "Poker", ":strike");
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("Kerrie needs a Laibon", () => {
    expect(plays(start("Kerrie"))).toEqual([]);
    expect(plays(start("Kerrie", (s) => { find(s, "V1").sect = "laibon"; })).length).toBeGreaterThan(0);
  });
});
