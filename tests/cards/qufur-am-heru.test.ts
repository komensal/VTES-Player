/**
 * Qufur am-Heru (G2): "If Qufur is burned from play, you can move him from
 * your ash heap to your uncontrolled region during your next influence
 * phase." docs/ash-heap-abilities-design.md
 *
 * Driven to resolution, with the negative space: the offer belongs to ONE
 * influence phase (the first of yours to begin after the burn), to the
 * Methuselah whose ash heap he went to while controlling him, and to a
 * card that was BURNED FROM PLAY (not one discarded or never in play).
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const QUFUR = "Qufur am-Heru (G2)";
const OFFER = `ability:${QUFUR}:Q:return`;

function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

/** Alice controls Qufur ("Q") in her minion phase. */
function gameWithQufur(): GameState {
  const state = threeSeatGame();
  state.seats[0]!.minions.push(makeMinion("Q", "Alice", { name: QUFUR, capacity: 7, blood: 2, clan: "Ministry" }));
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.phase = "minion";
  return state;
}

/** Choose options until Alice's influence phase is the open decision. */
function walkToAliceInfluence(engine: VtesEngine, state: GameState, maxSteps = 400): void {
  for (let i = 0; i < maxSteps; i++) {
    const tf = state.frames[0];
    if (state.frames.length === 1 && tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "influence") return;
    const ids = optionIds(engine);
    const pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "end") ??
      ids.find((id) => id.startsWith("hunt:")) ?? ids.find((id) => id.startsWith("discard:")) ?? ids[0]!;
    engine.choose(pick);
  }
  throw new Error("never reached Alice's influence phase");
}

describe("Qufur am-Heru", () => {
  it("returns from the ash heap to the uncontrolled region in the next influence phase", () => {
    const state = gameWithQufur();
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine)).not.toContain(OFFER);
    engine.burnMinion("Q");
    const alice = state.seats[0]!;
    expect((alice.ashHeap ?? []).some((c) => c.id === "Q")).toBe(true);
    // Not during the minion phase he burned in.
    expect(optionIds(engine)).not.toContain(OFFER);
    walkToAliceInfluence(engine, state);
    expect(optionIds(engine)).toContain(OFFER);
    // Offered ONCE (the influence decision used to add this window's handler options twice; self-play pilot 2026-12-29).
    expect(optionIds(engine).filter((id) => id === OFFER)).toHaveLength(1);
    // Bob is never offered Alice's Qufur.
    expect(engine.decision()?.seat).toBe("Alice");
    engine.choose(OFFER);
    expect((alice.ashHeap ?? []).some((c) => c.id === "Q")).toBe(false);
    const u = alice.uncontrolled.find((x) => x.card.id === "Q");
    expect(u).toBeDefined();
    expect(u!.counters).toBe(0);
    expect(u!.card.blood).toBe(0);
    expect(alice.minions.some((m) => m.id === "Q")).toBe(false);
    expect(optionIds(engine)).not.toContain(OFFER);
  });

  it("is offered in one influence phase only: declined, it is gone next turn", () => {
    const state = gameWithQufur();
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("Q");
    walkToAliceInfluence(engine, state);
    expect(optionIds(engine)).toContain(OFFER);
    engine.choose("pass"); // end the influence phase without moving him
    walkToAliceInfluence(engine, state);
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" && tf.turnNumber > 1).toBe(true);
    expect(optionIds(engine)).not.toContain(OFFER);
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.id === "Q")).toBe(true);
  });

  it("burned during your own influence phase, he waits for the next one", () => {
    const state = gameWithQufur();
    const engine = new VtesEngine(state, testRegistry);
    walkToAliceInfluence(engine, state);
    engine.burnMinion("Q");
    expect(optionIds(engine)).not.toContain(OFFER);
    engine.choose("pass");
    walkToAliceInfluence(engine, state);
    expect(optionIds(engine)).toContain(OFFER);
  });

  it("is not offered for a Qufur that was never burned from play, or burned under another Methuselah's control", () => {
    for (const scenario of ["discarded", "otherController"] as const) {
      const state = gameWithQufur();
      state.seats[0]!.minions = state.seats[0]!.minions.filter((m) => m.id !== "Q");
      const snapshot = makeMinion("Q", "Alice", { name: QUFUR, capacity: 7, clan: "Ministry" });
      state.seats[0]!.ashHeap = [{
        id: "Q", name: QUFUR, crypt: true, capacity: 7, burntVampire: snapshot,
        ...(scenario === "otherController" ? { burnedAt: 0, burnedBy: "Bob" as const } : {}),
      }];
      const engine = new VtesEngine(state, testRegistry);
      walkToAliceInfluence(engine, state);
      expect(optionIds(engine), scenario).not.toContain(OFFER);
    }
  });

  it("a different vampire burned the same way gets no such offer", () => {
    const state = gameWithQufur();
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("V1");
    walkToAliceInfluence(engine, state);
    expect(optionIds(engine).some((id) => id.includes(":return") && id.includes("V1"))).toBe(false);
  });
});
