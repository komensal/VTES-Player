/** Vial of Garou Blood, Shackles, San Nicolás and Zaire River Ferry (wave 82). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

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

function board(arm: Array<{ on: "V1" | "W"; name: string }>, hand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  arm.forEach(({ on, name }, i) => equip(t, on, name, `eq${i}`));
  return t;
}
function equip(t: T, on: "V1" | "W", name: string, id: string) {
  const h = testRegistry[name]!;
  t.engine.putPermanentInPlay({
    card: { id, name }, seat: on === "V1" ? "Alice" : "Bob", attachTo: on,
    statics: { ...h.permanentStatics }, tags: [...(h.permanentTags ?? [])],
  });
}
const fight = (t: T) => {
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
};
const names = (t: T, id: string) => find(t.state, id).attached.map((p) => p.card.name);

describe("Vial of Garou Blood", () => {
  it("gives +1 strength and an additional strike, and bars other equipment", () => {
    const t = board([{ on: "V1", name: "Vial of Garou Blood" }, { on: "V1", name: "Nightstick" }]);
    fight(t);
    take(t, (o) => o === "ability:Vial of Garou Blood:eq0:vial");
    take(t, (o) => o === "strike:hand");
    expect(names(t, "V1")).toEqual(["Nightstick"]);
    settle(t);
    // Two strikes at strength 2.
    expect(find(t.state, "W").blood).toBe(2);
  });
  it("offers the weapon when the vial is not drunk", () => {
    const t = board([{ on: "V1", name: "Nightstick" }]);
    fight(t);
    expect(until(t, (o) => o.startsWith("ability:Nightstick"), 20)).toBeDefined();
  });
});

describe("Shackles of Enkidu", () => {
  it("moves onto the opposing minion, ends combat and bites in the owner's unlock phase", () => {
    const t = board([{ on: "V1", name: "Shackles of Enkidu" }]);
    fight(t);
    take(t, (o) => o === "ability:Shackles of Enkidu:eq0:shackle");
    settle(t);
    expect(names(t, "W")).toEqual(["Shackles of Enkidu"]);
    expect(find(t.state, "W").blood).toBe(6);
    const turn = () => t.state.frames[0] as { seat: string; turnNumber: number };
    const first = turn().turnNumber;
    for (let i = 0; i < 400 && !(turn().seat === "Alice" && turn().turnNumber > first && (turn() as never as { phase: string }).phase === "minion"); i++) {
      expect(ids(t).some((o) => o.endsWith(":shackle"))).toBe(false);
      passive(t);
    }
    expect(find(t.state, "W").blood).toBe(4);
  });
});

describe("San Nicolás de los Servitas", () => {
  it("charges 1 pool for an action directed at its minion", () => {
    const pool = (arm: boolean) => {
      const t = board(arm ? [{ on: "W", name: "San Nicolás de los Servitas" }] : [], ["Bum's Rush"]);
      find(t.state, "W").locked = true;
      t.engine = new VtesEngine(t.state, testRegistry);
      take(t, (o) => o.startsWith("play:Bum's Rush") && o.includes(":W:"));
      settle(t);
      return t.state.seats[0]!.pool;
    };
    expect(pool(false) - pool(true)).toBe(1);
  });
  it("deals 2 unpreventable damage when burned", () => {
    const t = board([{ on: "W", name: "San Nicolás de los Servitas" }]);
    t.engine.burnPermanent("eq0");
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("burns a would-be contestant instead of contesting", () => {
    const t = board([{ on: "W", name: "San Nicolás de los Servitas" }]);
    equip(t, "V1", "San Nicolás de los Servitas", "eq9");
    passive(t);
    expect(names(t, "W")).toEqual(["San Nicolás de los Servitas"]);
    expect(names(t, "V1")).toEqual([]);
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("Zaire River Ferry", () => {
  it("locks to fail an action directed at its minion", () => {
    const t = board([{ on: "W", name: "Zaire River Ferry" }], ["Bum's Rush"]);
    find(t.state, "W").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o.startsWith("play:Bum's Rush") && o.includes(":W:"));
    take(t, (o) => o === "ability:Zaire River Ferry:eq0:lockfail");
    settle(t);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("is not offered against a bleed", () => {
    const t = board([{ on: "W", name: "Zaire River Ferry" }]);
    take(t, (o) => o === "bleed:V1");
    expect(until(t, (o) => o.endsWith(":lockfail"), 12)).toBeUndefined();
  });
  it("locks for +1 stealth for its own minion", () => {
    const t = board([{ on: "V1", name: "Zaire River Ferry" }]);
    fight(t);
    take(t, (o) => o.startsWith("ability:Zaire River Ferry:eq0:stealth"));
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(19);
  });
});
