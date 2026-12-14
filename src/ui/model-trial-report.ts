/**
 * THE MODEL TRIAL'S REPORT (openspec boty-2-liga, task 4.8; design D7b).
 *
 * Pure: it reads a `TrialStore` and says, for Balanced and for each model,
 * how many games were played, how reliable the provider and the model were,
 * what the safety layer and the detectors found, how many victory points the
 * model scored beyond Balanced on the SAME deals (with its 95% margin), and
 * whether it is kept or eliminated, with the reason.
 *
 * It never overclaims. A kept model is called better than Balanced only when
 * the whole margin lies above zero; a verdict from fewer than
 * `TRIAL_MIN_PAIRED` paired games is not made; and retries are the
 * provider's unreliability, so they are shown beside the failures and never
 * held against the model's play. The same store prints the same report.
 */

import { mean, standardError } from "../ai/bench.ts";
import { mergeUsage, type LlmUsageSnapshot } from "../ai/llm-usage.ts";
import {
  TRIAL_CHECK_DEALS, TRIAL_FAILURE_LIMIT, TRIAL_MAX_CHOICES, TRIAL_MIN_PAIRED, TRIAL_REFERENCE_LABEL,
  playedGames, type TrialGame, type TrialModelStore, type TrialPlayed, type TrialStore,
} from "./model-trial-store.ts";

/** A mean difference over paired games, with its 95% margin. */
export interface PairedStat {
  n: number;
  mean: number;
  margin: number;
}

export type TrialVerdict = "reference" | "kept" | "eliminated" | "pending";

export interface TrialRow {
  /** The model's name, or the reference's label. */
  name: string;
  reference: boolean;
  /** Deals asked for. */
  planned: number;
  played: number;
  /** Games set aside after a request failed after its deadline, and waiting to be resumed. */
  failedGames: number;
  /** Games over the choice cap: the model did not finish them. */
  overCap: number;
  errors: number;
  meanVp: number | null;
  wins: number;
  choices: number;
  blunderPer100: number | null;
  suspiciousPer100: number | null;
  replaced: number;
  requests: number;
  failedRequests: number;
  retries: number;
  /** Answers cut off at the token limit or at one try's time, and asked again. */
  cut: number;
  meanAnswerMs: number | null;
  promptTokens: number;
  completionTokens: number;
  tokensReported: boolean;
  /** Victory points beyond Balanced on the same deals. */
  vp: PairedStat | null;
  /** Blunder hits beyond Balanced on the same deals. */
  blunders: PairedStat | null;
  verdict: TrialVerdict;
  reasons: string[];
  /** The whole margin lies above zero. */
  better: boolean;
  /** What the report says about a kept model's standing. */
  note: string;
  usage: LlmUsageSnapshot;
}

export interface TrialPairing {
  a: string;
  b: string;
  stat: PairedStat;
  /** `a`, `b` or null when the margin does not separate them. */
  better: string | null;
}

export interface TrialReport {
  seed: number;
  deals: number;
  reference: TrialRow;
  models: TrialRow[];
  /** Kept models against one another, on the deals both played. */
  pairings: TrialPairing[];
  usage: LlmUsageSnapshot;
}

/** Counts a reliability judgement needs. */
export interface ReliabilityCounts {
  played: number;
  failed: number;
  overCap: number;
}

/**
 * Why a model cannot be relied on, from the games it has settled; empty when
 * it can, and empty while fewer than `minGames` have settled: a rate over one
 * or two games says nothing (one failed game is 100%).
 */
export function reliabilityProblems(c: ReliabilityCounts, minGames = TRIAL_CHECK_DEALS): string[] {
  const total = c.played + c.failed + c.overCap;
  if (total === 0 || total < minGames) return [];
  const out: string[] = [];
  const pct = Math.round(TRIAL_FAILURE_LIMIT * 100);
  if (c.overCap / total > TRIAL_FAILURE_LIMIT) out.push(`It cannot finish its games: ${c.overCap} of ${total} went over ${TRIAL_MAX_CHOICES} choices (the limit is ${pct}% of games).`);
  if (c.failed / total > TRIAL_FAILURE_LIMIT) out.push(`Its failure rate is above the limit: a request failed in ${c.failed} of ${total} games (the limit is ${pct}% of games).`);
  return out;
}

function pairedStat(diffs: number[]): PairedStat | null {
  if (diffs.length === 0) return null;
  return { n: diffs.length, mean: mean(diffs), margin: diffs.length < 2 ? 0 : 1.96 * standardError(diffs) };
}

/** `pick` of the model's game minus the reference's, per deal both played. */
function paired(model: Map<number, TrialPlayed>, reference: Map<number, TrialPlayed>, pick: (g: TrialPlayed) => number): number[] {
  const out: number[] = [];
  for (const [deal, g] of [...model.entries()].sort((x, y) => x[0] - y[0])) {
    const r = reference.get(deal);
    if (r) out.push(pick(g) - pick(r));
  }
  return out;
}

const sig = (n: number): string => (n >= 0 ? "+" : "-") + Math.abs(n).toFixed(2);
const per100 = (n: number, games: number): number | null => (games === 0 ? null : (n / games) * 100);

function usageOf(games: TrialGame[], partials: Array<{ usage: LlmUsageSnapshot }>): LlmUsageSnapshot {
  let usage: LlmUsageSnapshot = [];
  for (const g of games) usage = mergeUsage(usage, g.usage);
  for (const p of partials) usage = mergeUsage(usage, p.usage);
  return usage;
}

function rowFor(name: string, reference: boolean, games: Record<string, TrialGame>, ms: TrialModelStore | null, planned: number, refPlayed: Map<number, TrialPlayed>): TrialRow {
  const within = Object.values(games).filter((g) => g.deal < planned);
  const played = playedGames(games);
  const done = [...played.values()].filter((g) => g.deal < planned);
  const partials = Object.entries(ms?.partial ?? {}).filter(([deal]) => Number(deal) < planned).map(([, p]) => p);
  const failedGames = partials.filter((p) => p.state === "failed").length;
  const overCap = within.filter((g) => g.status === "over-cap").length;
  const errors = within.filter((g) => g.status === "error").length;
  const usage = usageOf(within, partials);
  let requests = 0, failedRequests = 0, retries = 0, cut = 0, answered = 0, latencyMs = 0, prompt = 0, completion = 0, tokenReports = 0;
  for (const u of usage) {
    requests += u.requests; failedRequests += u.failures; retries += u.retries; cut += u.cut ?? 0; answered += u.answered; latencyMs += u.latencyMs;
    prompt += u.promptTokens; completion += u.completionTokens; tokenReports += u.tokenReports;
  }
  const blunders = done.reduce((s, g) => s + g.blunders, 0);
  const suspicious = done.reduce((s, g) => s + g.suspicious, 0);
  const row: TrialRow = {
    name, reference, planned, played: done.length, failedGames, overCap, errors,
    meanVp: done.length ? mean(done.map((g) => g.vp)) : null,
    wins: done.filter((g) => g.win).length,
    choices: done.reduce((s, g) => s + g.choices, 0),
    blunderPer100: per100(blunders, done.length), suspiciousPer100: per100(suspicious, done.length),
    replaced: done.reduce((s, g) => s + g.replaced, 0),
    requests, failedRequests, retries, cut, meanAnswerMs: answered ? latencyMs / answered : null,
    promptTokens: prompt, completionTokens: completion, tokensReported: tokenReports > 0,
    vp: null, blunders: null, verdict: reference ? "reference" : "pending", reasons: [], better: false, note: "", usage,
  };
  if (reference) return row;

  const mine = new Map(done.map((g) => [g.deal, g]));
  row.vp = pairedStat(paired(mine, refPlayed, (g) => g.vp));
  row.blunders = pairedStat(paired(mine, refPlayed, (g) => g.blunders));

  const reasons: string[] = [];
  if (ms?.stopped) reasons.push(ms.stopped.reason);
  for (const r of reliabilityProblems({ played: done.length, failed: failedGames, overCap })) if (!reasons.includes(r)) reasons.push(r);
  if (row.blunders && row.blunders.n >= TRIAL_MIN_PAIRED && row.blunders.mean - row.blunders.margin > 0) {
    reasons.push(`It makes more blunder hits than Balanced: ${sig(row.blunders.mean)} per game, the whole 95% margin (±${row.blunders.margin.toFixed(2)}) above zero.`);
  }
  if (row.vp && row.vp.n >= TRIAL_MIN_PAIRED && row.vp.mean + row.vp.margin < 0) {
    reasons.push(`It scores fewer victory points than Balanced: ${sig(row.vp.mean)} VP, the whole 95% margin (±${row.vp.margin.toFixed(2)}) below zero.`);
  }
  row.reasons = reasons;
  if (reasons.length > 0) row.verdict = "eliminated";
  else if (done.length === 0) { row.verdict = "pending"; row.note = "No finished game yet."; }
  else {
    row.verdict = "kept";
    row.better = !!row.vp && row.vp.n >= TRIAL_MIN_PAIRED && row.vp.mean - row.vp.margin > 0;
    const v = row.vp;
    if (!v || v.n < TRIAL_MIN_PAIRED) row.note = `Too few finished games to say anything about its victory points (${v?.n ?? 0} paired, ${TRIAL_MIN_PAIRED} needed).`;
    else if (row.better) row.note = `Better than Balanced: ${sig(v.mean)} VP with a margin of ±${v.margin.toFixed(2)}, the whole margin above zero.`;
    else row.note = `Not shown better than Balanced: ${sig(v.mean)} VP with a margin of ±${v.margin.toFixed(2)}. There are too few games to call it better${v.mean < 0 ? " or worse" : ""}.`;
  }
  return row;
}

/**
 * The report for the first `deals` deals of a store, for the models named
 * (default: every model in the store, in the order they were added).
 */
export function trialReport(store: TrialStore, opts: { deals: number; models?: string[] }): TrialReport {
  const refPlayed = new Map([...playedGames(store.reference)].filter(([deal]) => deal < opts.deals));
  const reference = rowFor(TRIAL_REFERENCE_LABEL, true, store.reference, null, opts.deals, refPlayed);
  const names = (opts.models ?? store.order).filter((m) => store.models[m]);
  const models = names.map((m) => rowFor(m, false, store.models[m]!.games, store.models[m]!, opts.deals, refPlayed));

  const pairings: TrialPairing[] = [];
  const kept = models.filter((m) => m.verdict === "kept");
  for (let i = 0; i < kept.length; i++) {
    for (let j = i + 1; j < kept.length; j++) {
      const a = playedGames(store.models[kept[i]!.name]!.games), b = playedGames(store.models[kept[j]!.name]!.games);
      const stat = pairedStat(paired(new Map([...a].filter(([d]) => d < opts.deals)), new Map([...b].filter(([d]) => d < opts.deals)), (g) => g.vp));
      if (!stat) continue;
      const decided = stat.n >= TRIAL_MIN_PAIRED && Math.abs(stat.mean) > stat.margin;
      pairings.push({ a: kept[i]!.name, b: kept[j]!.name, stat, better: decided ? (stat.mean > 0 ? kept[i]!.name : kept[j]!.name) : null });
    }
  }

  let usage: LlmUsageSnapshot = [];
  for (const m of models) usage = mergeUsage(usage, m.usage);
  return { seed: store.seed, deals: opts.deals, reference, models, pairings, usage };
}

const n1 = (n: number | null): string => (n === null ? "-" : n.toFixed(1));
const secs = (ms: number | null): string => (ms === null ? "-" : `${(ms / 1000).toFixed(1)} s`);
const grouped = (n: number): string => n.toLocaleString("en-US");

/** `+0.20 ±0.90`, or a dash. */
export function vpDifference(row: TrialRow): string {
  return row.vp ? `${sig(row.vp.mean)} ±${row.vp.margin.toFixed(2)}` : "-";
}

/** How a verdict reads in the report. */
export function verdictWords(row: TrialRow): string {
  if (row.verdict === "reference") return "reference";
  if (row.verdict === "pending") return "no verdict yet";
  if (row.verdict === "eliminated") return "eliminated";
  return row.better ? "kept, better than Balanced" : "kept";
}

/** The report in plain words, for the terminal. No clock times: the same store prints the same report. */
export function formatTrialReport(r: TrialReport): string {
  const rows = [r.reference, ...r.models];
  const out: string[] = [];
  out.push(`MODEL TRIAL: seed ${r.seed}, ${r.deals} deal${r.deals === 1 ? "" : "s"}. Each deal is a random table of five precons; the model sits in one seat and Balanced in the other four; the seat under test rotates.`);
  out.push("");
  const w = Math.max(...rows.map((x) => x.name.length), 5);
  out.push(`${"Model".padEnd(w)}  ${"Games".padStart(9)}  ${"Mean VP".padStart(7)}  ${"VP vs Balanced (95%)".padStart(20)}  ${"Wins".padStart(4)}  Verdict`);
  for (const x of rows) {
    out.push(`${x.name.padEnd(w)}  ${`${x.played}/${x.planned}`.padStart(9)}  ${(x.meanVp === null ? "-" : x.meanVp.toFixed(2)).padStart(7)}  ${vpDifference(x).padStart(20)}  ${String(x.wins).padStart(4)}  ${verdictWords(x)}`);
  }
  for (const x of rows) {
    out.push("");
    out.push(`${x.name}`);
    const aside: string[] = [];
    if (x.failedGames) aside.push(`${x.failedGames} set aside after a failed request (not scored; resume plays them again)`);
    if (x.overCap) aside.push(`${x.overCap} stopped over ${TRIAL_MAX_CHOICES} model choices (not finished by the model)`);
    if (x.errors) aside.push(`${x.errors} ended on an engine error`);
    out.push(`  games: ${x.played} of ${x.planned} played and scored${aside.length ? `; ${aside.join("; ")}` : ""}.`);
    const ref = r.reference;
    out.push(`  blunder hits: ${n1(x.blunderPer100)} per 100 seat-games${x.reference ? "" : ` (Balanced ${n1(ref.blunderPer100)})`}; suspicious hits: ${n1(x.suspiciousPer100)} per 100${x.reference ? "" : ` (Balanced ${n1(ref.suspiciousPer100)})`}.`);
    out.push(`  choices replaced by the safety layer: ${x.replaced} of ${grouped(x.choices)}${x.choices ? ` (${((x.replaced / x.choices) * 100).toFixed(2)}%)` : ""}.`);
    if (!x.reference) {
      out.push(`  requests: ${grouped(x.requests)}; failed: ${x.failedRequests}; retries (the provider's unreliability, not the model's play): ${grouped(x.retries)}${x.cut ? `, of them ${grouped(x.cut)} answers cut off and asked again` : ""}; mean answer time ${secs(x.meanAnswerMs)}.`);
      out.push(`  tokens: ${x.tokensReported ? `${grouped(x.promptTokens)} prompt + ${grouped(x.completionTokens)} answer` : "not reported by the provider"}.`);
      if (x.blunders) out.push(`  blunder hits beyond Balanced: ${sig(x.blunders.mean)} per game ±${x.blunders.margin.toFixed(2)} (${x.blunders.n} paired games).`);
      if (x.vp) out.push(`  victory points beyond Balanced: ${sig(x.vp.mean)} ±${x.vp.margin.toFixed(2)} (${x.vp.n} paired games).`);
      if (x.verdict === "eliminated") for (const reason of x.reasons) out.push(`  verdict: ELIMINATED. ${reason}`);
      else out.push(`  verdict: ${x.verdict === "kept" ? "KEPT" : "NO VERDICT YET"}. ${x.note}`);
    }
  }
  if (r.pairings.length > 0) {
    out.push("");
    out.push("Kept models against one another (victory points, same deals):");
    for (const p of r.pairings) {
      out.push(`  ${p.a} against ${p.b}: ${sig(p.stat.mean)} ±${p.stat.margin.toFixed(2)} over ${p.stat.n} deals. ${p.better ? `${p.better} is better.` : "The margin does not separate them."}`);
    }
  }
  out.push("");
  out.push(`The owner makes the final choice. Within the first ${TRIAL_CHECK_DEALS} deals only reliability is judged; victory points never stop a model early.`);
  return out.join("\n");
}

/** `2 h 14 min`, `35 min`, `50 s`: a duration for a person. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, "0")} min`;
}

/** The estimate for one model, in plain words (the pilot's numbers, then what a full run takes). */
export function estimateWords(model: string, e: {
  games: number; requestsPerGame: number; requests: number; meanAnswerMs: number; parallel: number; rpm: number | null;
  byAnswersMs: number; byRateMs: number | null; totalMs: number;
}): string {
  const head = `${model}: ${e.games} games still to play, about ${Math.round(e.requestsPerGame)} requests each and ${grouped(e.requests)} in all; answers took ${secs(e.meanAnswerMs)} on average.`;
  const bounds = `With ${e.parallel} games at once that is about ${formatDuration(e.byAnswersMs)} by the answers' time${e.byRateMs !== null ? ` and ${formatDuration(e.byRateMs)} by the limit of ${e.rpm} requests a minute` : ""}: ${formatDuration(e.totalMs)} at least.`;
  return `${head} ${bounds}`;
}
