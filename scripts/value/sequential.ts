/**
 * THE SEQUENTIAL PROMOTION BENCH (openspec siec-wartosci-v3, D2).
 *
 * The promotion bench is played in K equal looks of `lookDeals` deals, up to `maxDeals`. After each look the
 * gap is compared with an O'Brien–Fleming boundary `C(K) · sqrt(K / k)` standard errors: strict at the first
 * looks, close to the ordinary 1.96 at the last, so that looking K times keeps the two-sided error at 5% (a
 * false PROMOTION, one side of it, at most 2.5%). C(K) is for equally spaced looks, so the settings must give
 * a whole number K of 1 to 5 (Jennison & Turnbull, Group Sequential Methods, table 2.3).
 *
 * The standard error is per DEAL: the rotations of one deal share its seed, decks and shuffles, so they are
 * one observation, not five (`dealDifferences`).
 *
 * Pure: records in, a summary and a decision out. The runner plays the looks and keeps them
 * (scripts/value/generation.ts); `aibench.mts --sequential` plays them by hand.
 */

import type { GameRecord, MatchSummary } from "../../src/ai/bench.ts";
import { decidePromotion, blundersRose, type PromotionDecision } from "./promotion.ts";

/** O'Brien–Fleming constants for K = 1..5 equally spaced looks, two-sided α = 0.05. */
export const OBF_CONSTANT: Readonly<Record<number, number>> = { 1: 1.96, 2: 1.977, 3: 2.004, 4: 2.024, 5: 2.04 };
export const MAX_LOOKS = 5;

export interface LookSettings {
  lookDeals: number;
  maxDeals: number;
}
export const DEFAULT_LOOKS: LookSettings = { lookDeals: 200, maxDeals: 1000 };

/** The number of looks, or the reason the settings are refused (naming both). */
export function looksOf(s: LookSettings, minDeals: number): { looks: number } | { problem: string } {
  const both = `--look-deals ${s.lookDeals} and --max-deals ${s.maxDeals}`;
  if (!Number.isInteger(s.lookDeals) || !Number.isInteger(s.maxDeals) || s.lookDeals <= 0 || s.maxDeals <= 0) return { problem: `${both}: both must be whole numbers above zero` };
  if (s.lookDeals < minDeals) return { problem: `${both}: a look must have at least ${minDeals} deals (the promotion set's minimum)` };
  if (s.maxDeals % s.lookDeals !== 0) return { problem: `${both}: the maximum must be a whole multiple of the look size, so that the looks are equal` };
  const looks = s.maxDeals / s.lookDeals;
  if (looks > MAX_LOOKS) return { problem: `${both}: that is ${looks} looks; at most ${MAX_LOOKS} are allowed` };
  return { looks };
}

/** The boundary, in standard errors, at look k of K. */
export function boundary(k: number, looks: number): number {
  const c = OBF_CONSTANT[looks];
  if (c === undefined || k < 1 || k > looks) throw new Error(`no boundary for look ${k} of ${looks}`);
  return c * Math.sqrt(looks / k);
}

/** One value per deal: the mean of its games' differences (first policy minus second), games where both policies sat. */
export function dealDifferences(records: readonly GameRecord[]): number[] {
  const byDeal = new Map<number, number[]>();
  for (const r of records) {
    const a: number[] = [];
    const b: number[] = [];
    r.which.forEach((p, i) => (p === 0 ? a : b).push(r.vp[i]!));
    if (a.length === 0 || b.length === 0) continue;
    const d = a.reduce((x, y) => x + y, 0) / a.length - b.reduce((x, y) => x + y, 0) / b.length;
    const list = byDeal.get(r.deal) ?? [];
    list.push(d);
    byDeal.set(r.deal, list);
  }
  return [...byDeal.keys()].sort((x, y) => x - y).map((k) => {
    const l = byDeal.get(k)!;
    return l.reduce((x, y) => x + y, 0) / l.length;
  });
}

/** Mean and standard error of the per-deal values. */
export function dealStats(values: readonly number[]): { mean: number; se: number } {
  const n = values.length;
  if (n === 0) return { mean: 0, se: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean, se: 0 };
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1);
  return { mean, se: Math.sqrt(variance / n) };
}

export type LookStop = "bench-errors" | "worse" | "better" | "futility" | "last";

export interface LookRow {
  look: number;
  looks: number;
  deals: number;
  gap: number;
  se: number;
  /** In standard errors. */
  boundary: number;
  /** Null: carry on to the next look. */
  stop: LookStop | null;
}

/**
 * The summary of all looks so far with the sequential margin: `difference` is the per-deal mean, `margin` the
 * look's boundary in VP, `significant` whether it is crossed. Everything else (VP, wins, ousted, seats, draws,
 * blunders) is the ordinary summary of the same records.
 */
export function sequentialSummary(overall: MatchSummary, records: readonly GameRecord[], look: number, looks: number): { summary: MatchSummary; row: Omit<LookRow, "stop"> } {
  const values = dealDifferences(records);
  const { mean, se } = dealStats(values);
  const z = boundary(look, looks);
  const margin = z * se;
  return {
    summary: { ...overall, difference: mean, margin, significant: Math.abs(mean) > margin },
    row: { look, looks, deals: values.length, gap: mean, se, boundary: z },
  };
}

/** Where the bench stops after look k, in the order of design D2. */
export function stopAfterLook(summary: MatchSummary, look: number, looks: number): LookStop | null {
  if (summary.errors > 0) return "bench-errors";
  if (summary.significant && summary.difference < 0) return "worse";
  if (summary.significant && summary.difference > 0) return "better";
  if (look >= 2 && summary.difference <= 0) return "futility";
  if (look === looks) return "last";
  return null;
}

export interface SequentialDecision {
  promotion: PromotionDecision;
  /** The candidate becomes the generator (design D1). */
  generator: boolean;
  generatorReason: string;
}

/**
 * The promotion and generator decisions once the bench stopped. The promotion keeps the rules of
 * `decidePromotion` (errors, too few deals, no proven gain, sloppier); with a champion, a candidate that ran
 * to the last look unrejected becomes the generator; without one, only a promotion does.
 */
export function decideSequential(stop: LookStop, summary: MatchSummary, deals: number, precons: number, minDeals: number, minPrecons: number, against: string, hasChampion: boolean): SequentialDecision {
  const base = decidePromotion({ deals, precons, summary, minDeals, minPrecons, against });
  const looked = (why: string): PromotionDecision => ({ ...base, promote: false, kind: base.kind === "promoted" ? "no-proven-gain" : base.kind, reason: why });
  let promotion = base;
  if (stop === "futility") promotion = looked(`no proven gain: the candidate was not ahead of ${against} at a look after the first (gap ${summary.difference.toFixed(3)} VP), so the bench stopped early and the champion stays`);
  else if (stop === "worse") promotion = looked(`the candidate is proven worse than ${against}: behind by ${Math.abs(summary.difference).toFixed(3)} VP (boundary ${summary.margin.toFixed(3)}), so the champion stays`);
  if (promotion.promote) return { promotion, generator: true, generatorReason: "promoted" };
  if (!hasChampion) return { promotion, generator: false, generatorReason: "no champion yet: only a promoted candidate becomes the generator" };
  if (stop === "last" && promotion.kind === "no-proven-gain") {
    if (blundersRose(summary)) return { promotion, generator: false, generatorReason: "reached the last look, but its blunders rose beyond the margin" };
    return { promotion, generator: true, generatorReason: "reached the last look without being rejected" };
  }
  const why: Record<LookStop, string> = {
    "bench-errors": "the bench had engine errors",
    worse: "proven worse than the champion",
    better: "stronger but sloppier",
    futility: "stopped for futility",
    last: promotion.reason,
  };
  return { promotion, generator: false, generatorReason: why[stop] };
}
