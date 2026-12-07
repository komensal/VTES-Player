/**
 * Wave 178 — Anesthetic Touch (100066): LSJ 20011210-1, -2, -3. The [obe]
 * strike is an ordinary hand strike; combat ends AFTER its resolution, a dodge
 * does not stop that, and the damage can be prevented as normal.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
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
const inCombat = (t: T) => t.state.frames.some((f) => f.kind === "combat");
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function fight(v1: Partial<MinionState>, w: Partial<MinionState>, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = [{ id: "at", name: "Anesthetic Touch" }];
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 2, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, strength: 1, locked: false, disciplines: {}, ...w });
  const t: T = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}

describe("Anesthetic Touch [obe]", () => {
  it("LSJ 20011210-1: is still just a hand strike — it deals damage — and combat ends after it resolves", () => {
    const t = fight({ disciplines: { obe: "basic" } }, {});
    take(t, card("Anesthetic Touch:basic"));
    // Offered as a hand strike: the foe is hit for the vampire's strength.
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    // The foe's simultaneous hand strike lands as well.
    expect(find(t.state, "V1").blood).toBe(5);
    expect(inCombat(t)).toBe(false);
  });

  it("LSJ 20011210-1: the combat does not end as the strike is chosen — only after resolution (no end before the foe's strike)", () => {
    const t = fight({ disciplines: { obe: "basic" } }, {});
    take(t, card("Anesthetic Touch:basic"));
    // Strike chosen, not yet resolved: combat still on.
    expect(inCombat(t)).toBe(true);
  });

  it("LSJ 20011210-2: a dodge does not prevent combat from ending after strike resolution", () => {
    const t = fight({ disciplines: { obe: "basic" } }, {}, ["Dodge"]);
    until(t, (o) => o.startsWith("strike:"));
    const cf = t.state.frames.filter((f) => f.kind === "combat").pop();
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.presses.acting = 1;
    take(t, card("Anesthetic Touch:basic"));
    take(t, card("Dodge"));
    // The dodge cancels the damage...
    expect(until(t, (o) => o.startsWith("press:continue"))).toBeUndefined();
    settle(t);
    expect(find(t.state, "W").blood).toBe(6);
    // ...but combat is over anyway.
    expect(inCombat(t)).toBe(false);
  });

  it("LSJ 20011210-3: the damage can be prevented as normal, and combat still ends", () => {
    const t = fight({ disciplines: { obe: "basic" } }, { disciplines: { for: "basic" } }, ["Skin of Steel"]);
    take(t, card("Anesthetic Touch:basic"));
    take(t, card("Skin of Steel"));
    settle(t);
    // Skin of Steel costs 1 blood; the 2 damage was prevented.
    expect(find(t.state, "W").blood).toBe(5);
    expect(inCombat(t)).toBe(false);
  });

  it("[OBE] superior is the same hand strike with first strike", () => {
    const t = fight({ disciplines: { obe: "superior" } }, {});
    take(t, card("Anesthetic Touch:superior"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(inCombat(t)).toBe(false);
  });

  it("[aus] is a plain dodge: it does not end combat (negative)", () => {
    const t = fight({ disciplines: { aus: "basic" } }, {});
    until(t, (o) => o.startsWith("strike:"));
    const cf = t.state.frames.filter((f) => f.kind === "combat").pop();
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.presses.acting = 1;
    take(t, card("Anesthetic Touch:basic"));
    expect(until(t, (o) => o.startsWith("press:continue"))).toBeDefined();
    expect(find(t.state, "V1").blood).toBe(6);
  });

  it("is not usable at long range (negative)", () => {
    const t = fight({ disciplines: { obe: "basic" } }, {});
    until(t, (o) => o.startsWith("strike:"));
    const cf = t.state.frames.filter((f) => f.kind === "combat").pop();
    if (cf?.kind !== "combat") throw new Error("no combat");
    expect(ids(t).some(card("Anesthetic Touch:basic"))).toBe(true);
    cf.range = "long";
    expect(ids(t).some(card("Anesthetic Touch"))).toBe(false);
  });
});
