/**
 * The sequential promotion bench (openspec siec-wartosci-v3, D2; tasks 2.1, 2.2, 2.3, 2.5, 2.8).
 *
 * The boundaries are checked by simulation, so a wrong table entry cannot slip in: under no difference the
 * chance of crossing the upper boundary at some look must stay at 2.5% (5% for either side).
 */

import { describe, expect, it } from "vitest";
import { summarizeGames, type GameRecord } from "../../../src/ai/bench.ts";
import { benchSettings, matchOptions, playBenchShard } from "../../../scripts/value/bench-run.ts";
import { OBF_CONSTANT, boundary, dealDifferences, dealStats, decideSequential, looksOf, sequentialSummary, stopAfterLook, DEFAULT_LOOKS } from "../../../scripts/value/sequential.ts";

const SEATS = ["A", "B", "C", "D", "E"];
const BLOCK = [0, 0, 0, 1, 1];

/** Synthetic records: `deals` deals from `first`, five rotations each, the per-deal gap given by `gapOf(deal)`. */
function records(first: number, deals: number, gapOf: (deal: number) => number, extra: { blunders?: [number, number]; errorDeal?: number } = {}): GameRecord[] {
  const out: GameRecord[] = [];
  for (let d = first; d < first + deals; d++) {
    for (let r = 0; r < 5; r++) {
      const which = SEATS.map((_, i) => BLOCK[(i + r) % 5]!);
      const g = gapOf(d);
      out.push({
        deal: d, rotation: r, which, seed: 1 + d,
        vp: which.map((p) => (p === 0 ? 1 + g / 2 : 1 - g / 2)),
        pool: which.map(() => 10),
        winner: null,
        error: extra.errorDeal === d && r === 0 ? "boom" : null,
        ...(extra.blunders ? { blunders: which.map((p) => extra.blunders![p]!), blundersByKind: which.map((p) => ({ "wasted-card": extra.blunders![p]! })) } : {}),
      });
    }
  }
  return out;
}
/** A gap that alternates around `mean` by `sd`, so the per-deal mean is `mean` and the per-deal sd about `sd`. */
const around = (mean: number, sd: number) => (d: number): number => mean + (d % 2 === 0 ? sd : -sd);

function look(recs: GameRecord[], k: number, K: number) {
  const overall = summarizeGames(recs, ["gen", "champion"], SEATS);
  return sequentialSummary(overall, recs, k, K);
}

describe("look settings (2.5)", () => {
  it("defaults to five looks of 200 deals", () => {
    expect(DEFAULT_LOOKS).toEqual({ lookDeals: 200, maxDeals: 1000 });
    expect(looksOf(DEFAULT_LOOKS, 100)).toEqual({ looks: 5 });
  });

  it("refuses uneven looks, more than five looks, and looks under the minimum, naming both settings", () => {
    const uneven = looksOf({ lookDeals: 300, maxDeals: 1000 }, 100);
    expect("problem" in uneven && uneven.problem).toMatch(/--look-deals 300 and --max-deals 1000.*whole multiple/);
    const many = looksOf({ lookDeals: 100, maxDeals: 1000 }, 100);
    expect("problem" in many && many.problem).toMatch(/10 looks; at most 5/);
    const small = looksOf({ lookDeals: 50, maxDeals: 200 }, 100);
    expect("problem" in small && small.problem).toMatch(/at least 100 deals/);
  });

  it("one look is the ordinary fixed bench with the 1.96 boundary", () => {
    expect(looksOf({ lookDeals: 300, maxDeals: 300 }, 100)).toEqual({ looks: 1 });
    expect(boundary(1, 1)).toBe(1.96);
  });
});

describe("boundaries (2.3, 2.8)", () => {
  it("are O'Brien–Fleming: 4.56, 3.23, 2.63, 2.28, 2.04 for five looks", () => {
    expect([1, 2, 3, 4, 5].map((k) => Number(boundary(k, 5).toFixed(2)))).toEqual([4.56, 3.23, 2.63, 2.28, 2.04]);
    expect(() => boundary(6, 5)).toThrow();
    expect(() => boundary(1, 6)).toThrow();
  });

  it("keep a false promotion at 2.5% for every K, by simulation", () => {
    // A seeded normal stream (xorshift + Box–Muller): deterministic, no dependency.
    let x = 0x9e3779b9;
    const uni = (): number => {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      return (x + 0.5) / 4294967296;
    };
    const normal = (): number => Math.sqrt(-2 * Math.log(uni())) * Math.cos(2 * Math.PI * uni());
    const paths = 200_000;
    for (const K of [1, 2, 3, 4, 5]) {
      let up = 0;
      let either = 0;
      for (let n = 0; n < paths; n++) {
        let sum = 0;
        let crossedUp = false;
        let crossed = false;
        for (let k = 1; k <= K; k++) {
          sum += normal();
          const z = sum / Math.sqrt(k);
          const c = OBF_CONSTANT[K]! * Math.sqrt(K / k);
          if (z > c) { crossedUp = true; crossed = true; break; }
          if (z < -c) { crossed = true; break; }
        }
        if (crossedUp) up++;
        if (crossed) either++;
      }
      // Standard error of the estimate is about 0.0005 at 5%.
      expect(either / paths, `K=${K}`).toBeGreaterThan(0.047);
      expect(either / paths, `K=${K}`).toBeLessThan(0.053);
      expect(up / paths, `K=${K}`).toBeLessThan(0.0265);
    }
  });
});

describe("the standard error is per deal (2.2)", () => {
  it("counts the five rotations of a deal as one observation", () => {
    const recs = records(0, 200, around(0.1, 0.5));
    const values = dealDifferences(recs);
    expect(values).toHaveLength(200);
    const { mean, se } = dealStats(values);
    expect(mean).toBeCloseTo(0.1, 10);
    expect(se).toBeCloseTo(0.5 / Math.sqrt(200), 2);
    // The per-game margin would divide by sqrt(1000): it is narrower than the per-deal one.
    const overall = summarizeGames(recs, ["gen", "champion"], SEATS);
    expect(overall.margin).toBeLessThan(1.96 * se);
  });

  it("the look's summary keeps the ordinary numbers and swaps in the per-deal gap and the boundary", () => {
    const recs = records(0, 200, around(0.1, 0.5));
    const { summary, row } = look(recs, 1, 5);
    expect(summary.policies[0].games).toBe(3000); // seat-games: three seats in each of 1,000 games
    expect(summary.difference).toBeCloseTo(0.1, 10);
    expect(summary.margin).toBeCloseTo(4.56 * row.se, 2);
    expect(row).toMatchObject({ look: 1, looks: 5, deals: 200 });
  });
});

describe("stop rules (2.3, 2.8)", () => {
  it("a large gain stops at the first look and is promoted, and becomes the generator", () => {
    const recs = records(0, 200, around(0.4, 0.5));
    const { summary } = look(recs, 1, 5);
    expect(stopAfterLook(summary, 1, 5)).toBe("better");
    const d = decideSequential("better", summary, 200, 3, 100, 3, "the champion", true);
    expect(d.promotion).toMatchObject({ promote: true, kind: "promoted" });
    expect(d.generator).toBe(true);
  });

  it("a small gain carries on at the first look", () => {
    const { summary } = look(records(0, 200, around(0.05, 0.6)), 1, 5);
    expect(stopAfterLook(summary, 1, 5)).toBeNull();
  });

  it("an error in the first look stops the bench; nothing is promoted and the generator stays", () => {
    const { summary } = look(records(0, 200, around(0.4, 0.5), { errorDeal: 3 }), 1, 5);
    expect(stopAfterLook(summary, 1, 5)).toBe("bench-errors");
    const d = decideSequential("bench-errors", summary, 200, 3, 100, 3, "the champion", true);
    expect(d.promotion.kind).toBe("bench-errors");
    expect(d.generator).toBe(false);
  });

  it("proven worse stops", () => {
    const { summary } = look(records(0, 200, around(-0.4, 0.5)), 1, 5);
    expect(stopAfterLook(summary, 1, 5)).toBe("worse");
    const d = decideSequential("worse", summary, 200, 3, 100, 3, "the champion", true);
    expect(d.promotion).toMatchObject({ promote: false, kind: "no-proven-gain" });
    expect(d.promotion.reason).toMatch(/proven worse/);
    expect(d.generator).toBe(false);
  });

  it("futility: not ahead at the second look stops; not at the first", () => {
    const at1 = look(records(0, 200, around(-0.01, 0.6)), 1, 5).summary;
    expect(stopAfterLook(at1, 1, 5)).toBeNull();
    const at2 = look(records(0, 400, around(-0.01, 0.6)), 2, 5).summary;
    expect(stopAfterLook(at2, 2, 5)).toBe("futility");
    const d = decideSequential("futility", at2, 400, 3, 100, 3, "the champion", true);
    expect(d.promotion.kind).toBe("no-proven-gain");
    expect(d.generator).toBe(false);
  });

  it("the last look without a crossing: champion stays, the candidate becomes the generator", () => {
    const { summary } = look(records(0, 1000, around(0.03, 0.6)), 5, 5);
    expect(stopAfterLook(summary, 5, 5)).toBe("last");
    const d = decideSequential("last", summary, 1000, 3, 100, 3, "the champion", true);
    expect(d.promotion).toMatchObject({ promote: false, kind: "no-proven-gain" });
    expect(d.generator).toBe(true);
  });

  it("the last look with risen blunders: champion stays, the generator does not change", () => {
    const { summary } = look(records(0, 1000, around(0.03, 0.6), { blunders: [0.2, 0.05] }), 5, 5);
    const d = decideSequential("last", summary, 1000, 3, 100, 3, "the champion", true);
    expect(d.promotion.kind).toBe("no-proven-gain");
    expect(d.generator).toBe(false);
    expect(d.generatorReason).toMatch(/blunders rose/);
  });

  it("stronger but sloppier at a crossing: not promoted, not the generator", () => {
    const { summary } = look(records(0, 200, around(0.4, 0.5), { blunders: [0.2, 0.05] }), 1, 5);
    expect(stopAfterLook(summary, 1, 5)).toBe("better");
    const d = decideSequential("better", summary, 200, 3, 100, 3, "the champion", true);
    expect(d.promotion.kind).toBe("sloppier");
    expect(d.generator).toBe(false);
  });

  it("without a champion only a promotion makes a generator", () => {
    const { summary } = look(records(0, 1000, around(0.03, 0.6)), 5, 5);
    expect(decideSequential("last", summary, 1000, 3, 100, 3, "the Balanced bot", false).generator).toBe(false);
  });
});

describe("a look is a bench over its own deals (2.1)", () => {
  it("firstDeal plays exactly the deals a fixed bench plays at those indexes", () => {
    const precons = ["Fifth Edition|Toreador"];
    const fixed = benchSettings({ precons, challenger: "random", baseline: "random", deals: 2, maxTurns: 8 });
    const later = benchSettings({ precons, challenger: "random", baseline: "random", deals: 1, firstDeal: 1, maxTurns: 8 });
    const all = playBenchShard(matchOptions(fixed), fixed, 0);
    const one = playBenchShard(matchOptions(later), later, 0);
    expect(one.map((r) => r.deal)).toEqual([1, 1, 1, 1, 1]);
    expect(one).toEqual(all.filter((r) => r.deal === 1));
  }, 120_000);
});
