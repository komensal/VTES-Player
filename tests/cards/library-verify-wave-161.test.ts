/**
 * Wave 161 — gaps left by waves 154/155 (owner re-opened 3.138, 3.153):
 *  - Basilisk's Touch: "hand strikes" — a WEAPON strike's damage does not fire it.
 *  - Bestial Vengeance: effective at long range (LSJ 20090610) and inflicted
 *    even when the opposing strike burns the retainer (LSJ 20090616).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const act = (t: T, o: string) => runTrace(t.engine, [[t.engine.decision()!.seat, o]]);
const combat = (t: T) => {
  const f = t.state.frames.filter((x) => x.kind === "combat").pop();
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
};
function base(aliceHand: string[], bobHand: string[], v1: Partial<MinionState>, w: Partial<MinionState>): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = aliceHand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 0, ...v1 });
  Object.assign(find(state, "W"), { capacity: 5, blood: 6, strength: 0, locked: false, disciplines: {}, ...w });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  act(t, "bleed:V1");
  for (let i = 0; i < 12 && !ids(t).includes("block:W"); i++) passive(t);
  act(t, "block:W");
  for (let i = 0; i < 12 && t.engine.decision()?.window !== "combat.beforeRange"; i++) passive(t);
  return t;
}
const attach = (state: GameState, minion: string, card: MinionState["attached"][number]) =>
  find(state, minion).attached.push(card);

describe("Basilisk's Touch — a weapon strike is not a hand strike", () => {
  it("[myt]: damage from a weapon strike does not torpor; control: a hand strike does", () => {
    const run = (weapon: boolean) => {
      const t = base(["Basilisk's Touch"], [], { disciplines: { myt: "basic" }, strength: 2 }, {});
      if (weapon) {
        attach(t.state, "V1", {
          card: { id: "bat", name: "Baseball Bat" }, locked: false, usedThisPhase: false,
          statics: {}, tags: ["equipment", "weapon", "melee"],
        } as never);
      }
      act(t, ids(t).find((o) => o.startsWith("play:Basilisk's Touch:basic") && o.includes(":myt:"))!);
      for (let i = 0; i < 12 && !ids(t).some((o) => o.startsWith("strike:")); i++) passive(t);
      const strike = weapon ? ids(t).find((o) => o.startsWith("ability:Baseball Bat:bat:strike")) : "strike:hand";
      if (!strike) throw new Error(`no weapon strike: ${ids(t).join(" ")}`);
      act(t, strike);
      settle(t);
      return { w: find(t.state, "W"), blood: find(t.state, "W").blood };
    };
    const hand = run(false);
    expect(hand.w.inTorpor).toBe(true);
    const wpn = run(true);
    expect(wpn.blood).toBeLessThan(6); // the weapon did land damage
    expect(wpn.w.inTorpor).toBe(false);
  });
});

describe("Bestial Vengeance — long range and a burned retainer", () => {
  const raven = { card: { id: "r1", name: "Raven Spy" }, locked: false, usedThisPhase: false,
    statics: {}, tags: ["retainer"], controller: "Alice" } as never;
  const setup = (bob: string[] = [], w: Partial<MinionState> = {}) => {
    const t = base(["Bestial Vengeance"], bob, { sect: "laibon", disciplines: { ani: "basic" } } as never,
      { capacity: 8, ...w });
    attach(t.state, "V1", raven);
    return t;
  };
  const bvOpt = (t: T) => ids(t).find((o) => o.startsWith("play:Bestial Vengeance:basic:"))!;
  it("deals its damage when the combat is at long range [LSJ 20090610]", () => {
    const t = setup();
    const start = find(t.state, "W").blood;
    act(t, bvOpt(t));
    for (let i = 0; i < 12 && !ids(t).some((o) => o.startsWith("strike:")); i++) passive(t);
    combat(t).range = "long";
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 1);
  });
  it("deals its damage even if the opposing strike burns the retainer [LSJ 20090616]", () => {
    const t = setup(["Mask Empathy"], { disciplines: { pre: "basic" } });
    const start = find(t.state, "W").blood;
    act(t, bvOpt(t));
    for (let i = 0; i < 12 && !ids(t).some((o) => o.startsWith("strike:")); i++) passive(t);
    if (t.engine.decision()!.seat !== "Bob") act(t, ids(t).find((o) => o === "strike:hand")!);
    const burn = ids(t).find((o) => o.startsWith("play:Mask Empathy:basic:")); if (!burn) throw new Error(t.engine.decision()!.seat + ": " + ids(t).join(" "));
    expect(burn).toBeDefined();
    act(t, burn!);
    settle(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "r1")).toBe(false); // retainer burned
    expect(find(t.state, "W").blood).toBe(start - 1);
  });
});
