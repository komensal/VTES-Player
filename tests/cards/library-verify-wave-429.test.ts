/**
 * Edge of the World (3.613, 100613): "Usable by a ready Guruhi you control,
 * acting or not. Only usable if you have gained a victory point during this
 * action. You gain 4 pool. If this Guruhi is acting, he or she unlocks and
 * gains enough blood from the bank to reach full capacity. Only one Edge of
 * the World can be played each action." No rulings exist (rules:lookup empty).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function afterBleed(opts: { bobPool: number; clan?: string; copies?: number; second?: boolean; torpor?: boolean }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: opts.clan ?? "Guruhi", capacity: 8, blood: 3 });
  
  if (opts.second || opts.torpor) {
    const v2 = makeMinion("V9", "Alice", { clan: "Guruhi", capacity: 7, blood: 2, locked: true, inTorpor: opts.torpor === true });
    state.seats[0]!.minions.push(v2);
  }
  state.seats[1]!.pool = opts.bobPool;
  for (let i = 0; i < (opts.copies ?? 1); i++) state.seats[0]!.hand.push({ id: `e${i}`, name: "Edge of the World" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
const plays = (e: VtesEngine) =>
  e.decision()?.window === "action.afterResolution"
    ? e.decision()!.options.filter((o) => o.id.startsWith("play:Edge of the World"))
    : [];

describe("Edge of the World", () => {
  it("offered after an action in which its player gained a victory point; acting Guruhi unlocks, fills, +4 pool", () => {
    const { state, engine } = afterBleed({ bobPool: 1 });
    const alice0 = state.seats[0]!.victoryPoints;
    expect(alice0).toBeGreaterThan(0);
    const o = plays(engine).find((x) => x.id.includes(":V1"));
    expect(o).toBeDefined();
    const pool = state.seats[0]!.pool;
    playOut(engine, o!.id);
    expect(state.seats[0]!.pool).toBe(pool + 4);
    expect(find(state, "V1").blood).toBe(8);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("not offered when no victory point was gained this action (positive control above)", () => {
    const { state, engine } = afterBleed({ bobPool: 10 });
    expect(state.seats[0]!.victoryPoints).toBe(0);
    expect(plays(engine)).toEqual([]);
  });

  it("not offered to a non-Guruhi acting vampire", () => {
    const { engine } = afterBleed({ bobPool: 1, clan: "Brujah" });
    expect(plays(engine)).toEqual([]);
  });

  it("a non-acting ready Guruhi plays it: +4 pool, the acting vampire is untouched", () => {
    const { state, engine } = afterBleed({ bobPool: 1, second: true });
    const o = plays(engine).find((x) => x.id.includes(":V9"));
    expect(o).toBeDefined();
    const pool = state.seats[0]!.pool;
    const v1 = { blood: find(state, "V1").blood, locked: find(state, "V1").locked };
    playOut(engine, o!.id);
    expect(state.seats[0]!.pool).toBe(pool + 4);
    expect(find(state, "V9").blood).toBe(2);
    expect(find(state, "V9").locked).toBe(true);
    expect({ blood: find(state, "V1").blood, locked: find(state, "V1").locked }).toEqual(v1);
  });

  it("only one Edge of the World each action: a second copy is not offered", () => {
    const { state, engine } = afterBleed({ bobPool: 1, copies: 2, second: true });
    expect(plays(engine).some((x) => x.id.includes(":V9"))).toBe(true); // positive control: a second Guruhi could play a copy
    const o = plays(engine).find((x) => x.id.includes(":V1"))!;
    playOut(engine, o!.id);
    expect(state.seats[0]!.hand.some((c) => c.name === "Edge of the World")).toBe(true);
    expect(plays(engine)).toEqual([]);
  });

  it("not played by a vampire in torpor", () => {
    const { engine } = afterBleed({ bobPool: 1, torpor: true });
    expect(plays(engine).filter((x) => x.id.includes(":V1")).length).toBe(1);
    expect(plays(engine).filter((x) => x.id.includes(":V9"))).toEqual([]);
  });
});

/** Play the option, then pass whoever is asked until the card has resolved. */
function playOut(engine: VtesEngine, id: string): void {
  runTrace(engine, [["Alice", id]]);
  for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) {
    const d = engine.decision()!;
    runTrace(engine, [[d.seat as "Alice", "pass"]]);
  }
}
