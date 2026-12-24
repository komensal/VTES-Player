/**
 * Wave 462 — ruling tests, no source change.
 *
 * 3.660 Esbat (100660): G00081 (ANK 20210124, LSJ 20070411, LSJ 20090514)
 * — an unblocked action aimed at an unlocked minion that is locked by
 * resolution fizzles: cost paid, counts as successful, no effect.
 * 3.636 Emergency Preparations (100636): cancel rulings G00058 / G00155.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const blood = (state: GameState, id: string): number =>
  state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!.blood;
const mn = (state: GameState, id: string) => state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!;

function esbatGame(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, { sect: "sabbat", capacity: 8, blood: 1 });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { sect: "sabbat", capacity: 6, blood: 1 }));
  state.seats[0]!.hand.push({ id: "es", name: "Esbat" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const p3 = (): Array<[string, string]> => [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];
const toAnnounced: Array<[string, string]> = [["Alice", "play:Esbat:basic:V1:V2"], ...p3(), ...p3()];

describe("Esbat G00081", () => {
  it("ANK 20210124 / LSJ 20070411 / LSJ 20090514: target locked before resolution — fizzles, successful, no blood moved", () => {
    const { state, engine } = esbatGame();
    runTrace(engine, toAnnounced);
    mn(state, "V2").locked = true;
    runTrace(engine, [...p3(), ...p3()]);
    expect(state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
    expect(blood(state, "V2")).toBe(1);
    // Positive control: same fixture, target stays unlocked.
    const ok = esbatGame();
    runTrace(ok.engine, [...toAnnounced, ...p3(), ...p3()]);
    expect(blood(ok.state, "V2")).toBe(3);
  });
});

describe("Emergency Preparations rulings (G00058, G00155)", () => {
  function epGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const t = state.frames[0]!;
    if (t.kind !== "turn") throw new Error("fixture");
    t.phase = "discard";
    t.discardActionsLeft = 1;
    state.seats[0]!.hand.push({ id: "ev1", name: "Thirst" });
    state.seats[2]!.hand.push({ id: "ep1", name: "Emergency Preparations" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const play: Array<[string, string]> = [
    ["Alice", "play:Thirst"], ["Alice", "pass"], ["Bob", "pass"],
    ["Carol", "play:Emergency Preparations"],
    ...p3(), ...p3(),
  ];

  it("ANK 20190104 / LSJ 19980212: a canceled card still counts as played", () => {
    const { state, engine } = epGame();
    runTrace(engine, play);
    expect(state.eventsPlayed).toContain("Thirst");
    expect((state.seats[0]!.ashHeap ?? []).map((c) => c.name)).toEqual(["Thirst"]);
  });

  it("LSJ 20061207 / LSJ 20061013: the cancel happens as played — no effect of the card is applied", () => {
    const { state, engine } = epGame();
    runTrace(engine, play);
    expect(state.seats.flatMap((s) => s.permanents)).toEqual([]);
    expect(state.seats[2]!.pool).toBe(9); // only the 1 pool burn
    // Positive control: without the cancel Thirst enters play.
    const c = epGame();
    c.state.seats[2]!.hand = [];
    runTrace(c.engine, [["Alice", "play:Thirst"], ...p3()]);
    expect(c.state.seats.flatMap((s) => s.permanents).length).toBe(1);
  });

  // ANK 20260216: not applicable — no Gehenna event in the pool prints a pool or blood cost (checked against registry.json), so there is no cost to pay or refund.
  // LSJ 20080630 / LSJ 20011023: not applicable — "do not replace until" is printed by Gehenna events, but replacement is shared cancel machinery already named in out-of-turn-cancels.test.ts (Misdirection/Wash); Emergency Preparations adds no code path.
  // LSJ 20030224: not applicable — Gehenna events print no limited effect.
  // LSJ 20060106: not applicable — Emergency Preparations is played from hand; no "as if from hand" Gehenna card exists.
});
