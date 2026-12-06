/** Mummify, Creeping Infection and friends (wave 91). */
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);
const reopen = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "minion", unlockDone: true });
  t.engine = new VtesEngine(t.state, testRegistry);
};

describe("Mummify", () => {
  const wrapped = (level: "basic" | "superior") => {
    const t = fight(["Mummify"], { disciplines: { ser: level } });
    take(t, card(`Mummify:${level}`));
    settle(t);
    return t;
  };
  it("ends combat and lays the vampire in torpor under the card", () => {
    const t = wrapped("basic");
    expect(find(t.state, "V1")).toMatchObject({ inTorpor: true, locked: false, blood: 6 });
    expect(find(t.state, "W").blood).toBe(6);
    expect(has(t, "V1", "Mummify")).toBe(true);
    reopen(t, "Alice");
    expect(ids(t)).not.toContain("leave:V1");
  });
  it("lets the superior vampire leave, burning the card", () => {
    const t = wrapped("superior");
    reopen(t, "Alice");
    take(t, (o) => o === "leave:V1");
    settle(t);
    expect(find(t.state, "V1").inTorpor).toBe(false);
    expect(has(t, "V1", "Mummify")).toBe(false);
  });
});

describe("Creeping Infection", () => {
  const infected = (level: "basic" | "superior") => {
    const t = fight(["Creeping Infection"], { disciplines: { thn: level } });
    take(t, card(`Creeping Infection:${level}`));
    settle(t);
    find(t.state, "V1").locked = false;
    find(t.state, "W").locked = false;
    reopen(t, "Alice");
    return t;
  };
  it("rides a hand strike onto the foe and can be burned to bar the block", () => {
    const t = infected("basic");
    expect(has(t, "W", "Creeping Infection")).toBe(true);
    expect(find(t.state, "W").blood).toBe(5);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("ability:Creeping Infection"));
    expect(everOffered(t, (o) => o === "block:W")).toBe(false);
    expect(has(t, "W", "Creeping Infection")).toBe(false);
  });
  it("adds a bleed against the host's controller at superior", () => {
    const bleed = (level: "basic" | "superior") => {
      const t = infected(level);
      const pool = t.state.seats[1]!.pool;
      take(t, (o) => o === "bleed:V1");
      settle(t);
      return pool - t.state.seats[1]!.pool;
    };
    expect(bleed("superior")).toBe(bleed("basic") + 1);
  });
});

describe("Primal Instincts", () => {
  it("lets the acting vampire choose a new strike", () => {
    const t = fight(["Primal Instincts"], { disciplines: { aus: "superior" } });
    take(t, card("Primal Instincts:superior"));
    expect(until(t, (o) => o === "strike:hand", 6)).toBeDefined();
    expect(t.engine.decision()!.seat).toBe("Alice");
    settle(t);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Tranquility", () => {
  const frenzied = (dom: "basic" | "superior" | null) => {
    const t = board(["Terror Frenzy"], { disciplines: { ani: "basic" } }, {}, ["Tranquility"]);
    Object.assign(find(t.state, "M"), { locked: false, blood: 3, disciplines: dom ? { dom } : {} });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, card("Terror Frenzy"));
    return t;
  };
  it("lets an outside vampire cancel a frenzy card", () => {
    const t = frenzied("basic");
    take(t, card("Tranquility:basic"));
    expect(until(t, (o) => o === "strike:hand", 20)).toBeDefined();
    const cf = t.state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind === "combat" && cf.restrict.opposing.press).toBe(false);
  });
  it("is not offered without Dominate", () => {
    expect(everOffered(frenzied(null), card("Tranquility"))).toBe(false);
  });
});

describe("Orgy of Blood", () => {
  it("feeds the family when an ally burns", () => {
    const t = board(["Orgy of Blood"]);
    t.state.seats[1]!.library.push({ id: "wg", name: "War Ghoul" });
    t.engine.putAllyFromZone({ seat: "Bob", cardId: "wg", zone: "library" });
    Object.assign(find(t.state, "wg"), { blood: 1, locked: false });
    find(t.state, "W").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:wg");
    take(t, card("Orgy of Blood"));
    settle(t);
    expect(t.state.seats[1]!.minions.some((m) => m.id === "wg")).toBe(false);
    // 6 - 4 damage + 3 pool the ghoul cost.
    expect(find(t.state, "V1").blood).toBe(5);
  });
});

describe("Kraken's Kiss", () => {
  const kissed = (strength: number) => {
    const t = fight(["Kraken's Kiss"], { disciplines: { vic: "basic" } }, { strength });
    take(t, card("Kraken's Kiss"));
    settle(t);
    return { v1: find(t.state, "V1"), w: find(t.state, "W") };
  };
  it("hits for strength plus one and drops a battered striker", () => {
    expect(kissed(1).w.blood).toBe(4);
    expect(kissed(1).v1.inTorpor).toBe(false);
    expect(kissed(4).v1.inTorpor).toBe(true);
  });
});
