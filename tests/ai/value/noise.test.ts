import { describe, expect, it } from "vitest";
import { forkState, noiseStats, standingSeats } from "../../../scripts/value/noise.ts";
import { buildHandlerRegistry } from "../../../src/cards/effects/cards.ts";
import { playValueGame } from "../../../src/ai/value/selfplay-game.ts";
import { registryVocabulary } from "../../../src/ai/value/registry-vocab.ts";
import { buildGame } from "../../../src/ui/decks.ts";
import { DeckPool, agentsOf, loadMixConfig, makeTable, setupOf } from "../../../scripts/value/tables.ts";

const setup = () => {
  const config = loadMixConfig();
  const pool = new DeckPool(config.generation0);
  const recipe = makeTable(77, 3, config, pool, { plannerShare: 0 });
  return { recipe, pool, state: buildGame(setupOf(recipe, pool)) };
};

describe("noise floor: forkState", () => {
  it("re-shuffles libraries and crypts, keeps their contents, hands, pools and the original", () => {
    const { state } = setup();
    const before = JSON.stringify(state);
    const f = forkState(state, 12345);
    expect(JSON.stringify(state)).toBe(before);
    let moved = 0;
    state.seats.forEach((s, i) => {
      const t = f.seats[i]!;
      expect(t.library.map((c) => c.id).sort()).toEqual(s.library.map((c) => c.id).sort());
      expect(t.crypt.length).toBe(s.crypt.length);
      expect(JSON.stringify(t.hand)).toBe(JSON.stringify(s.hand));
      expect(t.pool).toBe(s.pool);
      if (JSON.stringify(t.library) !== JSON.stringify(s.library)) moved++;
    });
    expect(moved).toBeGreaterThan(0);
    expect(JSON.stringify(forkState(state, 12345))).toBe(JSON.stringify(f));
    expect(JSON.stringify(forkState(state, 999))).not.toBe(JSON.stringify(f));
  });

  it("a forked state plays to the end and reports every seat's final VP", () => {
    const { recipe, state } = setup();
    const played = playValueGame({ index: 0, seed: 1, state: forkState(state, 7), agents: agentsOf({ ...recipe, seed: 7 }), registry: buildHandlerRegistry(), vocab: registryVocabulary(), collector: { turnKeep: 0, quietKeep: 0 } });
    expect(played.error).toBeUndefined();
    expect(Object.keys(played.finalVp).sort()).toEqual(state.seats.map((s) => s.id).sort());
    const total = Object.values(played.finalVp).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
    expect(standingSeats(state).length).toBe(state.seats.length);
  }, 60_000);
});

describe("noise floor: noiseStats", () => {
  it("identical outcomes give a floor of 0; a known spread gives its variance", () => {
    const same = { seats: ["A", "B"], outcomes: [0, 1, 2].map(() => ({ vp: { A: 2, B: 1 }, unfinished: false })) };
    expect(noiseStats([same]).floorRmse).toBe(0);
    // A: 0, 2, 4 -> unbiased variance 4; B always 1 -> 0. Mean variance 2.
    const spread = { seats: ["A", "B"], outcomes: [0, 2, 4].map((a, i) => ({ vp: { A: a, B: 1 }, unfinished: i === 0 })) };
    const s = noiseStats([spread]);
    expect(s.meanVariance).toBeCloseTo(2);
    expect(s.floorRmse).toBeCloseTo(Math.SQRT2);
    expect(s.seatForks).toBe(2);
    expect(s.unfinishedShare).toBeCloseTo(1 / 3);
  });

  it("skips a fork with fewer than two outcomes, and counts only the standing seats it names", () => {
    const one = { seats: ["A"], outcomes: [{ vp: { A: 5 }, unfinished: false }] };
    const two = { seats: ["B"], outcomes: [{ vp: { A: 0, B: 0 }, unfinished: false }, { vp: { A: 9, B: 2 }, unfinished: false }] };
    const s = noiseStats([one, two]);
    expect(s.seatForks).toBe(1);
    expect(s.meanVariance).toBeCloseTo(2);
  });
});
