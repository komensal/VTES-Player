/** Nightstick, Meat Hook, Starshell and Enhanced Coagulant (wave 81). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, playCostFor } from "../../src/engine/index.ts";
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
/** Passes until `seat` is asked for a strike. */
const toStrike = (t: T, seat: string) => {
  for (let i = 0; i < 60; i++) {
    const dp = t.engine.decision()!;
    if (dp.seat === seat && dp.window === "combat.chooseStrike") return;
    passive(t);
  }
  throw new Error("no strike decision");
};

function board(arm: Array<{ on: "V1" | "W"; name: string }>, bobPot = false): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: bobPot ? { pot: "basic" } : {} });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  arm.forEach(({ on, name }, i) => {
    const h = testRegistry[name]!;
    t.engine.putPermanentInPlay({
      card: { id: `eq${i}`, name }, seat: on === "V1" ? "Alice" : "Bob", attachTo: on,
      statics: h.permanentStatics ?? {}, tags: [...(h.permanentTags ?? [])],
    });
  });
  return t;
}
const fight = (t: T) => {
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
};

describe("Nightstick", () => {
  it("parries the opposing hand strike instead of dealing damage", () => {
    const t = board([{ on: "V1", name: "Nightstick" }]);
    fight(t);
    take(t, (o) => o === "ability:Nightstick:eq0:altStrike");
    settle(t);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("strikes for strength+1 otherwise and takes the return blow", () => {
    const t = board([{ on: "V1", name: "Nightstick" }]);
    fight(t);
    take(t, (o) => o === "ability:Nightstick:eq0:strike");
    settle(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "W").blood).toBe(4);
  });
});

describe("Meat Hook", () => {
  const pressOffered = (strike: string) => {
    const t = board([{ on: "V1", name: "Meat Hook" }]);
    fight(t);
    take(t, (o) => o === strike);
    return until(t, (o) => o === "press:continue", 20) !== undefined;
  };
  it("gives a continue press after a close strike with it", () => {
    expect(pressOffered("ability:Meat Hook:eq0:strike")).toBe(true);
  });
  it("gives none for a hand strike", () => {
    expect(pressOffered("strike:hand")).toBe(false);
  });
  it("can be destroyed by an opposing vampire with Potence, first strike", () => {
    const t = board([{ on: "V1", name: "Meat Hook" }], true);
    fight(t);
    take(t, (o) => o === "ability:Meat Hook:eq0:strike");
    take(t, (o) => o === "strike:burnEquipment:eq0:foe");
    settle(t);
    expect(find(t.state, "V1").attached).toHaveLength(0);
    // 1 blood for the strike; the weapon was gone before it could hit back.
    expect(find(t.state, "W").blood).toBe(5);
  });
  it("offers no such strike without Potence", () => {
    const t = board([{ on: "V1", name: "Meat Hook" }]);
    fight(t);
    take(t, (o) => o === "ability:Meat Hook:eq0:strike");
    toStrike(t, "Bob");
    expect(ids(t).some((o) => o.includes(":foe"))).toBe(false);
  });
});

describe("Starshell Grenade Launcher", () => {
  it("locks the bearer to take 1 stealth off the actor", () => {
    const t = board([{ on: "W", name: "Starshell Grenade Launcher" }]);
    take(t, (o) => o === "hunt:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o === "ability:Starshell Grenade Launcher:eq0:dazzle");
    expect(find(t.state, "W").locked).toBe(true);
    // LSJ 20010702 / RTR 19941006 / LSJ 19991025 / LSJ 20100527 (G00136, in
    // this card's ruling groups): a minion who is attempting to block and is
    // locked fails the block (unless they woke earlier in the action), so the
    // bearer locking itself mid-attempt means no combat.
    expect(until(t, (o) => o === "strike:hand", 20)).toBeUndefined();
  });
  it("is not offered when intercept already suffices", () => {
    const t = board([{ on: "W", name: "Starshell Grenade Launcher" }]);
    fight(t);
    expect(until(t, (o) => o.endsWith(":dazzle"), 20)).toBeUndefined();
  });
  it("cannot be fired at close range", () => {
    const t = board([{ on: "V1", name: "Starshell Grenade Launcher" }]);
    fight(t);
    toStrike(t, "Alice");
    expect(ids(t).some((o) => o.startsWith("ability:Starshell"))).toBe(false);
  });
});

describe("Enhanced Coagulant", () => {
  const strike = (t: T) => {
    take(t, (o) => o === "hunt:V1" || o === "bleed:V1");
    take(t, (o) => o === "block:W");
  };
  it("inflicts 3 and moves to the opposing vampire, taxing Discipline cards", () => {
    const t = board([{ on: "V1", name: "Enhanced Coagulant" }]);
    fight(t);
    take(t, (o) => o === "ability:Enhanced Coagulant:eq0:strike");
    settle(t);
    const w = find(t.state, "W");
    expect(w.blood).toBe(3);
    expect(w.attached.map((p) => p.card.name)).toEqual(["Enhanced Coagulant"]);
    const priced = (requires: string[]) => playCostFor(t.state,
      { name: "x", types: ["combat"], requires, bloodCost: 1, poolCost: 0 } as never, w, null, null).blood;
    expect(priced(["cel"])).toBe(2);
    expect(priced([])).toBe(1);
  });
  it("burns after the new bearer hunts successfully", () => {
    const t = board([{ on: "W", name: "Enhanced Coagulant" }]);
    strike(t);
    take(t, (o) => o === "ability:Enhanced Coagulant:eq0:strike");
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) passive(t);
    expect(find(t.state, "V1").attached).toHaveLength(1);
    find(t.state, "V1").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "hunt:V1");
    settle(t);
    expect(find(t.state, "V1").attached).toHaveLength(0);
  });
});
