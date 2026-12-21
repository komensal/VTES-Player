/**
 * PROMOTION (openspec siec-wartosci, D10, task 7.2).
 *
 * A candidate becomes the champion only when a paired, seat-rotated mirror bench against the current
 * champion (or, before there is one, against the Balanced heuristic) proves it better, AND it does not
 * play sloppier. Pure: the bench result in, a decision and its reasons in words out.
 *
 * The rules, in the order they are checked:
 *   1. the bench had engine errors                      -> not promoted (the games are not trustworthy)
 *   2. fewer than `minDeals` deals, or fewer than `minPrecons` precons
 *                                                       -> informational only, never promoted
 *   3. the VP gap is not positive and outside its margin -> not promoted, no proven gain
 *   4. blunders per seat-game rose beyond the margin     -> not promoted, the detectors that rose are named
 *   5. otherwise                                        -> promoted
 */

import type { MatchSummary } from "../../src/ai/bench.ts";

/**
 * The blunder margin. A rate has "risen beyond the margin" when it is higher than the baseline's by more
 * than `absolute` blunders per seat-game AND by more than `relative` of the baseline's own rate. Both: a
 * detector that goes from 0.001 to 0.003 is noise, and one that goes from 0.2 to 0.205 is too.
 */
export const BLUNDER_MARGIN = { absolute: 0.02, relative: 0.25 } as const;

export interface PromotionInput {
  /** Deals the bench played and precons it covered. */
  deals: number;
  precons: number;
  /** Candidate first, baseline second; `blunders` present when the detectors ran. */
  summary: MatchSummary;
  minDeals: number;
  minPrecons: number;
  /** What the candidate is measured against, for the words ("the champion", "the Balanced bot"). */
  against: string;
}

export type PromotionKind = "promoted" | "no-proven-gain" | "informational" | "sloppier" | "bench-errors";

export interface PromotionDecision {
  promote: boolean;
  kind: PromotionKind;
  /** One plain sentence. */
  reason: string;
  /** Detector names whose rate rose beyond the margin (any kind; only `sloppier` is refused on the total). */
  detectorsRisen: string[];
}

const risen = (candidate: number, baseline: number): boolean =>
  candidate - baseline > BLUNDER_MARGIN.absolute && candidate - baseline > BLUNDER_MARGIN.relative * baseline;

/** Whether blunders per seat-game rose beyond the margin (rule 4), as the promotion reads it. */
export function blundersRose(s: MatchSummary): boolean {
  return s.blunders !== undefined && risen(s.blunders.perGame[0], s.blunders.perGame[1]);
}

/** Per seat-game rate by detector kind, of both policies, from the bench summary. */
export function detectorsRisen(s: MatchSummary): string[] {
  if (!s.blunders) return [];
  const games = [Math.max(1, s.policies[0].games), Math.max(1, s.policies[1].games)];
  const kinds = new Set([...Object.keys(s.blunders.byKind[0]), ...Object.keys(s.blunders.byKind[1])]);
  return [...kinds].filter((k) => risen((s.blunders!.byKind[0][k] ?? 0) / games[0]!, (s.blunders!.byKind[1][k] ?? 0) / games[1]!)).sort();
}

export function decidePromotion(i: PromotionInput): PromotionDecision {
  const s = i.summary;
  const names = detectorsRisen(s);
  const gap = `${s.difference >= 0 ? "ahead of" : "behind"} ${i.against} by ${Math.abs(s.difference).toFixed(3)} VP (margin ${s.margin.toFixed(3)})`;
  if (s.errors > 0) {
    return { promote: false, kind: "bench-errors", reason: `the bench had ${s.errors} game(s) that broke on an engine error, so its result is not trusted`, detectorsRisen: names };
  }
  if (i.deals < i.minDeals || i.precons < i.minPrecons) {
    return {
      promote: false,
      kind: "informational",
      reason: `informational only: a promotion needs at least ${i.minDeals} deals on ${i.minPrecons} precons and this bench had ${i.deals} on ${i.precons}; the candidate is ${gap}`,
      detectorsRisen: names,
    };
  }
  if (!(s.difference > 0 && s.significant)) {
    return { promote: false, kind: "no-proven-gain", reason: `no proven gain: the candidate is ${gap}, so the champion stays`, detectorsRisen: names };
  }
  if (s.blunders && risen(s.blunders.perGame[0], s.blunders.perGame[1])) {
    return {
      promote: false,
      kind: "sloppier",
      reason: `stronger but sloppier: the candidate is ${gap}, but blunders per seat-game rose from ${s.blunders.perGame[1].toFixed(3)} to ${s.blunders.perGame[0].toFixed(3)}` +
        (names.length > 0 ? ` (detectors that rose: ${names.join(", ")})` : ""),
      detectorsRisen: names,
    };
  }
  return { promote: true, kind: "promoted", reason: `proven gain: the candidate is ${gap}, and its blunders did not rise beyond the margin`, detectorsRisen: names };
}
