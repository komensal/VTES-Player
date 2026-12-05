/** Scalpel, Seal and two equipment locations (wave 80). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const entry = (t: T, name: string) => find(t.state, "V1").attached.find((p) => p.card.name === name);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function equipped(name: string, clan: string, capacity = 8): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a0", name }];
  state.seats[0]!.pool = 20;
  for (const s of state.seats) s.library = [1, 2, 3, 4, 5].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  Object.assign(find(state, "V1"), { capacity, blood: 3, clan, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o.startsWith(`play:${name}:`) && o.includes(":V1"));
  for (let i = 0; i < 60 && !(entry(t, name) && t.state.frames.length === 1); i++) passive(t);
  expect(entry(t, name)).toBeDefined();
  find(t.state, "V1").locked = false;
  return t;
}

describe("Ritual Scalpel", () => {
  it("harms a mortal to gain 2 blood", () => {
    const t = equipped("Ritual Scalpel", "Nagaraja");
    t.engine.putPermanentInPlay({ card: { id: "m1", name: "Sermon of Caine" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["retainer", "mortal"] });
    find(t.state, "W").attached.find((p) => p.card.id === "m1")!.life = 1;
    take(t, (o) => o.startsWith("act:Ritual Scalpel") && o.endsWith(":harmr:m1"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "m1")).toBe(false);
  });
  it("offers nothing without a mortal", () => {
    const t = equipped("Ritual Scalpel", "Nagaraja");
    expect(ids(t).some((o) => o.startsWith("act:Ritual Scalpel"))).toBe(false);
  });
});

describe("Seal of Veddartha", () => {
  it("counters grant Dominate then Fortitude, one level each", () => {
    const t = equipped("Seal of Veddartha", "Ventrue");
    const seal = entry(t, "Seal of Veddartha")!;
    const at = (n: number) => { seal.counters = n; return disciplinesOf(find(t.state, "V1")); };
    expect(at(0)).toEqual({});
    expect(at(1)).toEqual({ dom: "basic" });
    expect(at(3)).toEqual({ dom: "superior", for: "basic" });
    expect(at(4)).toEqual({ dom: "superior", for: "superior" });
  });
  it("offers the bleed only to a vampire of capacity above 5", () => {
    const offered = (cap: number) => ids(equipped("Seal of Veddartha", "Ventrue", cap)).some((o) => o.startsWith("act:Seal of Veddartha"));
    expect(offered(6)).toBe(true);
    expect(offered(5)).toBe(false);
  });
});

describe("Ruins of Ceoris", () => {
  it("is a location giving a maneuver or press each combat", () => {
    const t = equipped("Ruins of Ceoris", "Tremere antitribu");
    expect(entry(t, "Ruins of Ceoris")!.statics.eitherPerCombat).toBe(1);
    expect(entry(t, "Ruins of Ceoris")!.tags).not.toContain("equipment");
  });
});

describe("San Lorenzo de El Escorial", () => {
  it("steals 2 blood from the predator's uncontrolled vampire", () => {
    const t = equipped("San Lorenzo de El Escorial, Spain", "Ventrue");
    const carol = t.state.seats[2]!;
    carol.uncontrolled = [{ card: { id: "u1", name: "Anson" }, counters: 3 } as never];
    t.engine = new VtesEngine(t.state, testRegistry);
    const before = find(t.state, "V1").blood;
    take(t, (o) => o.startsWith("act:San Lorenzo") && o.endsWith(":drain:u1"));
    settle(t);
    expect(carol.uncontrolled[0]!.counters).toBe(1);
    expect(find(t.state, "V1").blood).toBe(before + 2);
  });
});
