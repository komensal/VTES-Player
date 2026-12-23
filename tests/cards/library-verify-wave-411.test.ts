/** Conquer the Beast (wave 411): 3 counters, reset on any card played, one
 *  press per press step, equipment barred. Printed text only (no rulings). */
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
function combat(alice: string[], ani: "basic" | "superior"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ani } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  return t;
}
const cf = (t: T): any => t.state.frames.find((f: any) => f.kind === "combat") as any;

function playCtb(t: T, mode: string) {
  for (let i = 0; i < 40; i++) {
    const hit = t.engine.decision()!.seat === "Alice" ? ids(t).find((o) => o.startsWith(`play:Conquer the Beast:${mode}`)) : undefined;
    if (hit) { runTrace(t.engine, [["Alice", hit]]); for (let j = 0; j < 10 && t.state.frames.some((f: any) => f.kind === "cardPlay"); j++) passive(t); return; }
    passive(t);
  }
  throw new Error(`not offered: ${ids(t).join(" ")}`);
}

describe("Conquer the Beast", () => {
  it("[ani] puts 3 counters, mandatory press, equipment barred", () => {
    const t = combat(["Conquer the Beast"], "basic");
    playCtb(t, "basic");
    expect(cf(t).conquerTheBeast).toMatchObject({ counters: 3, mandatoryPress: true, side: "acting" });
    expect(cf(t).restrict.acting.equipment).toBe(true);
    expect(cf(t).restrict.opposing.equipment).toBe(false);
  });
  it("[ANI] presses are optional", () => {
    const t = combat(["Conquer the Beast"], "superior");
    playCtb(t, "superior");
    expect(cf(t).conquerTheBeast).toMatchObject({ counters: 3, mandatoryPress: false });
  });
  it("each press step burns 1 counter and continues combat (mandatory); a played card resets to 3", () => {
    const t = combat(["Conquer the Beast"], "basic");
    playCtb(t, "basic");
    const frame = cf(t);
    const round0 = frame.round;
    for (let i = 0; i < 200 && frame.round === round0 && t.state.frames.includes(frame); i++) passive(t);
    expect(t.state.frames.includes(frame)).toBe(true);
    expect(frame.round).toBeGreaterThan(round0);
    expect(frame.conquerTheBeast.counters).toBe(2);
  });
});

describe("Conquer the Beast — counters and optional press", () => {
  function untilRound(t: T, frame: any, round: number, dodgeInRound?: number) {
    for (let i = 0; i < 400 && t.state.frames.includes(frame) && frame.round < round; i++) {
      const dodge = dodgeInRound === frame.round && t.engine.decision()!.seat === "Alice"
        ? ids(t).find((o) => o.startsWith("play:Dodge")) : undefined;
      if (dodge) runTrace(t.engine, [["Alice", dodge]]); else passive(t);
    }
  }
  it("any card played resets the counters to 3 (positive: Dodge in round 2; negative: none)", () => {
    const withDodge = combat(["Conquer the Beast", "Dodge"], "basic");
    playCtb(withDodge, "basic");
    const f1 = cf(withDodge);
    untilRound(withDodge, f1, 3, f1.round + 1);
    expect(f1.round).toBe(3);
    expect(f1.conquerTheBeast.counters).toBe(2);
    const without = combat(["Conquer the Beast"], "basic");
    playCtb(without, "basic");
    const f2 = cf(without);
    untilRound(without, f2, 3);
    expect(f2.round).toBe(3);
    expect(f2.conquerTheBeast.counters).toBe(1);
  });
  it("[ANI] the press is optional: declining ends combat; [ani] it cannot be declined", () => {
    const opt = combat(["Conquer the Beast"], "superior");
    playCtb(opt, "superior");
    const f = cf(opt);
    for (let i = 0; i < 200 && opt.state.frames.includes(f); i++) passive(opt);
    expect(opt.state.frames.includes(f)).toBe(false);
    expect(f.conquerTheBeast.counters).toBe(2);
    const man = combat(["Conquer the Beast"], "basic");
    playCtb(man, "basic");
    const g = cf(man);
    for (let i = 0; i < 40 && g.round < 2; i++) passive(man);
    expect(g.round).toBe(2);
  });
});
