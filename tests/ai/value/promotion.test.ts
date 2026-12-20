/** Promotion decisions (openspec siec-wartosci 7.2): promote, no proven gain, too few deals, stronger but sloppier. */
import { describe, expect, it } from "vitest";
import type { MatchSummary } from "../../../src/ai/bench.ts";
import { decidePromotion, detectorsRisen, type PromotionInput } from "../../../scripts/value/promotion.ts";

function summary(over: Partial<MatchSummary> & { perGame?: [number, number]; byKind?: [Record<string, number>, Record<string, number>] } = {}): MatchSummary {
  const games = 1500;
  const perGame = over.perGame ?? [0.1, 0.1];
  const byKind = over.byKind ?? [{ "wasted-card": 100 }, { "wasted-card": 100 }];
  const { perGame: _p, byKind: _b, ...rest } = over;
  return {
    policies: [
      { name: "candidate", games, meanVictoryPoints: 2.2, standardError: 0.05, wins: 0, ousted: 0 },
      { name: "champion", games, meanVictoryPoints: 2.0, standardError: 0.05, wins: 0, ousted: 0 },
    ],
    difference: 0.2, margin: 0.08, significant: true, games: 2 * games, draws: 0, errors: 0, meanVictoryPointsBySeat: [], errorSeeds: {},
    blunders: { total: [perGame[0] * games, perGame[1] * games], perGame, byKind },
    ...rest,
  } as MatchSummary;
}
const input = (s: MatchSummary, over: Partial<PromotionInput> = {}): PromotionInput => ({ deals: 100, precons: 3, summary: s, minDeals: 100, minPrecons: 3, against: "the champion", ...over });

describe("promotion (7.2)", () => {
  it("promotes a proven gain with no rise in blunders", () => {
    const d = decidePromotion(input(summary()));
    expect(d).toMatchObject({ promote: true, kind: "promoted" });
  });

  it("does not promote when the gap is inside its margin, or negative, and says why", () => {
    const inside = decidePromotion(input(summary({ difference: 0.05, margin: 0.08, significant: false })));
    expect(inside).toMatchObject({ promote: false, kind: "no-proven-gain" });
    expect(inside.reason).toMatch(/no proven gain.*0\.050 VP \(margin 0\.080\).*champion stays/);
    const behind = decidePromotion(input(summary({ difference: -0.4, margin: 0.08, significant: true })));
    expect(behind).toMatchObject({ promote: false, kind: "no-proven-gain" });
    expect(behind.reason).toContain("behind the champion by 0.400 VP");
  });

  it("is informational only with fewer than 100 deals or fewer than three precons, however good the gap", () => {
    for (const over of [{ deals: 99 }, { precons: 2 }, { deals: 10, precons: 1 }]) {
      const d = decidePromotion(input(summary({ difference: 3, significant: true }), over));
      expect(d).toMatchObject({ promote: false, kind: "informational" });
      expect(d.reason).toContain("informational only");
    }
    // The positive control: the same summary at exactly the minimum is promoted.
    expect(decidePromotion(input(summary({ difference: 3 }), { deals: 100, precons: 3 })).promote).toBe(true);
  });

  it("refuses a stronger but sloppier candidate and names the detectors that rose", () => {
    const s = summary({ perGame: [0.16, 0.1], byKind: [{ "wasted-card": 100, "self-oust": 140 }, { "wasted-card": 100, "self-oust": 50 }] });
    const d = decidePromotion(input(s));
    expect(d).toMatchObject({ promote: false, kind: "sloppier" });
    expect(d.detectorsRisen).toEqual(["self-oust"]);
    expect(d.reason).toContain("self-oust");
    expect(d.reason).toContain("0.100 to 0.160");
  });

  it("a rise inside the margin is not a rise: small absolute or small relative changes pass", () => {
    expect(decidePromotion(input(summary({ perGame: [0.115, 0.1] }))).promote).toBe(true);
    expect(decidePromotion(input(summary({ perGame: [0.5, 0.49] }))).promote).toBe(true);
    expect(detectorsRisen(summary({ byKind: [{ a: 3 }, { a: 1 }] }))).toEqual([]);
  });

  it("a bench with engine errors is never trusted", () => {
    expect(decidePromotion(input(summary({ errors: 2 })))).toMatchObject({ promote: false, kind: "bench-errors" });
  });
});
