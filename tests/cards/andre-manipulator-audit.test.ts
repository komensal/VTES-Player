import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function setup() {
  const state = threeSeatGame();
  const andre = find(state, "V1");
  Object.assign(andre, { name: "André the Manipulator (G5)", blood: 4, capacity: 6 });
  const self = testRegistry["André the Manipulator (G5)"]!.cryptEntry!();
  andre.attached.push({ card: { id: "andre", name: "André the Manipulator (G5)" }, locked: false,
    usedThisPhase: false, statics: self.statics, tags: self.tags });
  // Give Alice some cards in library
  state.seats[0]!.library = [
    { id: "lib1", name: "Conditioning" },
    { id: "lib2", name: "Conditioning" },
    { id: "lib3", name: "Conditioning" },
  ];
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function walkToDiscardPhase(e: VtesEngine) {
  for (let i = 0; i < 100; i++) {
    const dp = e.decision()!;
    if (dp.window === "turn.discard") return;
    e.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  throw new Error("never reached discard phase");
}

describe("André the Manipulator (G5)", () => {
  it("has +2 hand size exactly while ready, and none in torpor", () => {
    const { state } = setup();
    const withAndre = handSizeOf(state, "Alice");
    find(state, "V1").inTorpor = true;
    const inTorpor = handSizeOf(state, "Alice");
    expect(withAndre - inTorpor).toBe(2);
  });

  it("prints no draw/discard clause: the discard phase draws nothing extra", () => {
    const { state, engine } = setup();
    walkToDiscardPhase(engine);
    const hand = state.seats[0]!.hand.length;
    const lib = state.seats[0]!.library.length;
    engine.choose(engine.decision()!.options.find((o) => o.id === "pass")?.id ?? engine.decision()!.options[0]!.id);
    expect(state.seats[0]!.library.length).toBe(lib);
    expect(state.seats[0]!.hand.length).toBeLessThanOrEqual(hand);
    expect(state.eventLog.some((e) => e.type === "DiscardPhaseDrawDiscard")).toBe(false);
  });
});
