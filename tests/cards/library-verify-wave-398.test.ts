/**
 * Claiming the Body (100352), docs/claiming-the-body-design.md.
 * "Requires a ready unlocked Blood Brother of the same circle as another
 * one who has just been blocked, before block resolution.
 * [san] Lock the blocking minion and end the action.
 * [SAN] As above, and unlock the acting Blood Brother."
 *
 * G00003 [LSJ 20020609]: a vampire with no circle designation is in his
 * own unique circle. G00166 [RTR 20180719] [ANK 20200207]: the action ends
 * unsuccessfully immediately, no other modifier or reaction afterwards.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};

interface Opts {
  helper?: Partial<MinionState>;
  actor?: Partial<MinionState>;
  helperLevel?: "basic" | "superior";
}

function game(o: Opts = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, clan: "Blood Brother", printedCircle: "Chicago", ...o.actor });
  state.seats[0]!.minions.push(
    makeMinion("BB2", "Alice", {
      blood: 3, clan: "Blood Brother", printedCircle: "Chicago",
      disciplines: { san: o.helperLevel ?? "superior" }, ...o.helper,
    }),
  );
  state.seats[0]!.hand.push({ id: "cb", name: "Claiming the Body" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}

const offered = (engine: VtesEngine): string[] =>
  engine.decision()!.options.filter((x) => x.id.includes("Claiming the Body")).map((x) => x.id);

function settle(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 30; i++) {
    const dp = engine.decision();
    if (!dp || !state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt")) break;
    runTrace(engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
  }
}

describe("Claiming the Body (100352)", () => {
  it("[san] is played by the OTHER Blood Brother: locks the blocker, ends the action, actor stays locked", () => {
    const { state, engine } = game({ helperLevel: "basic" });
    expect(offered(engine)).toContain("play:Claiming the Body:basic:BB2:cb");
    runTrace(engine, [["Alice", "play:Claiming the Body:basic:BB2:cb"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    settle(engine, state);
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "BB2").blood).toBe(2); // pays its 1 blood
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("[SAN] also unlocks the acting Blood Brother", () => {
    const { state, engine } = game();
    expect(offered(engine)).toContain("play:Claiming the Body:superior:BB2:cb");
    runTrace(engine, [["Alice", "play:Claiming the Body:superior:BB2:cb"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    settle(engine, state);
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("LSJ 20020609: a different circle may not play it (positive control above)", () => {
    const { engine } = game({ helper: { printedCircle: "Kiev" } });
    expect(offered(engine)).toEqual([]);
  });

  it("LSJ 20020609: a Blood Brother with no circle is in his own circle", () => {
    const { engine } = game({ helper: { printedCircle: "" } });
    expect(offered(engine)).toEqual([]);
  });

  it("the acting vampire must be a Blood Brother", () => {
    const { engine } = game({ actor: { clan: "Brujah", printedCircle: "" } });
    expect(offered(engine)).toEqual([]);
  });

  it("the playing vampire must be a Blood Brother", () => {
    const { engine } = game({ helper: { clan: "Brujah" } });
    expect(offered(engine)).toEqual([]);
  });

  it("the playing vampire must be unlocked", () => {
    const { engine } = game({ helper: { locked: true } });
    expect(offered(engine)).toEqual([]);
  });

  it("the actor itself cannot play it", () => {
    const { engine } = game();
    expect(offered(engine).some((id) => id.includes(":V1:"))).toBe(false);
  });

  it("needs the san Discipline", () => {
    const { engine } = game({ helper: { disciplines: {} } });
    expect(offered(engine)).toEqual([]);
  });

  it("needs 1 blood", () => {
    const { state, engine } = game();
    expect(offered(engine)).not.toEqual([]); // positive control
    find(state, "BB2").blood = 0;
    expect(offered(engine)).toEqual([]);
  });

  it("is not offered before any block attempt", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, clan: "Blood Brother", printedCircle: "Chicago" });
    state.seats[0]!.minions.push(makeMinion("BB2", "Alice", {
      blood: 3, clan: "Blood Brother", printedCircle: "Chicago", disciplines: { san: "superior" } }));
    state.seats[0]!.hand.push({ id: "cb", name: "Claiming the Body" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(offered(engine)).toEqual([]);
  });

  // RTR 20180719 / ANK 20200207 (G00166): the action ends immediately —
  // asserted by the absence of combat and of any further bleed resolution.
  it("RTR 20180719: the action ends unsuccessfully — no bleed lands", () => {
    const { state, engine } = game();
    const pool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "play:Claiming the Body:superior:BB2:cb"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    settle(engine, state);
    expect(state.seats[1]!.pool).toBe(pool);
  });
  // ANK 20200207: see the test above (same group G00166).
});
