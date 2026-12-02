import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(redList = true) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { redList, capacity: 6, blood: 4, locked: false });
  const victim = state.seats[1]!.minions.find((minion) => minion.id === "W")!;
  Object.assign(victim, { inTorpor: true, blood: 1, capacity: 3 });
  state.seats[0]!.hand.push({ id: "rebirth1", name: "Rebirth" });
  state.seats[2]!.minions[0]!.title = "prince";
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function drive(engine: VtesEngine, state: GameState, takeRebirth: boolean): { offered: boolean } {
  let offered = false;
  for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind !== "turn"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const rebirth = takeRebirth
      ? dp.options.find((option) => option.id.startsWith("play:Rebirth"))
      : undefined;
    if (dp.options.some((option) => option.id.startsWith("play:Rebirth"))) offered = true;
    const pick = rebirth ?? dp.options.find((option) => option.id.endsWith(":for")) ??
      dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id.startsWith("choice:"));
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((option) => option.id)}`);
    engine.choose(pick.id);
  }
  return { offered };
}

describe("Rebirth (101565)", () => {
  it("prevents the blood hunt and unlocks a Red List diablerist", () => {
    const { state, actor, engine } = game();
    engine.choose("diablerize:V1:W");
    const { offered } = drive(engine, state, true);

    expect(offered).toBe(true);
    expect(state.eventLog.some((event) => event.type === "DiablerieCommitted")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(false);
    expect(actor.locked).toBe(false);
    expect(actor.playedSinceUnlock).toContain("Rebirth");
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "rebirth1")).toBe(true);
    expect(state.seats[1]!.minions.some((minion) => minion.id === "W")).toBe(false);
  });

  it("is not offered to a non-Red List diablerist, so the blood hunt is called", () => {
    const { state, engine } = game(false);
    engine.choose("diablerize:V1:W");
    const { offered } = drive(engine, state, true);

    expect(offered).toBe(false);
    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(true);
  });

  it("is not offered after a non-action diablerie such as Amaranth [ANK 20190701]", () => {
    const { state, engine } = game();
    // Combat effects call the same public non-action commit path as Amaranth;
    // only a successful diablerise ACTION opens Rebirth's window.
    engine.commitDiablerie("V1", "W");
    const { offered } = drive(engine, state, true);
    expect(offered).toBe(false);
    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(true);
  });

  it("does not allow a second copy in the same turn, even after unlocking", () => {
    const { state, actor, engine } = game();
    state.seats[0]!.hand.push({ id: "rebirth2", name: "Rebirth" });
    engine.choose("diablerize:V1:W");
    expect(drive(engine, state, true).offered).toBe(true);
    expect(actor.locked).toBe(false);

    const second = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
    Object.assign(second, { inTorpor: true, blood: 0, capacity: 2 });
    engine.choose("diablerize:V1:M");
    const { offered } = drive(engine, state, true);

    expect(offered).toBe(false);
    expect(state.eventLog.filter((event) => event.type === "BloodHuntCalled")).toHaveLength(1);
    expect(state.seats[0]!.hand.some((card) => card.id === "rebirth2")).toBe(true);
  });
});
