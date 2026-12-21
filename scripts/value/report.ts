/**
 * THE GENERATION REPORT (openspec siec-wartosci, task 7.3): plain words, one Markdown file per generation.
 *
 * It holds every item the spec lists: the settings, the data size, the training device and duration, the
 * validation error, the bench results per precon and overall, the blunder-detector counts against the
 * previous champion, the engine errors, and the promotion decision. For the first generation it also says
 * plainly whether the planner and value search beat the heuristic. Pure: data in, text out.
 */

import type { MatchSummary } from "../../src/ai/bench.ts";
import { benchWords, duration, type LiveBench } from "./live.ts";
import type { PromotionDecision } from "./promotion.ts";
import type { LookRow, LookStop } from "./sequential.ts";
import type { RunSummary } from "./selfplay-run.ts";

/** One finished bench, stored in the generation's state file (plain JSON). */
export interface BenchOutcome {
  /** "vs-random", "vs-balanced", "search-vs-balanced", "vs-champion". */
  key: string;
  title: string;
  /** Names of the two sides, model side first. */
  names: [string, string];
  deals: number;
  precons: string[];
  overall: MatchSummary;
  perPrecon: Array<{ precon: string; deals: number; summary: MatchSummary }>;
  seconds: number;
  /** A sequential bench (siec-wartosci-v3, D2): every look, and why it stopped. `overall.margin` is then the last look's boundary in VP. */
  looks?: LookRow[];
  stop?: LookStop;
}

export interface TrainingReport {
  device: string;
  torch: string;
  samplesTrain: number;
  samplesValidation: number;
  games: number;
  gamesHeldOut: number;
  unfinishedShare: number;
  epochs: number;
  bestEpoch: number;
  durationSeconds: number;
  validationVpRmse: number;
  baselineVpRmse: number;
  beatsBaseline: boolean;
  oustAccuracy: number;
  baselineOustAccuracy: number;
  roundTripDrift?: number;
}

export interface ReportData {
  generation: number;
  startedAt: string;
  finishedAt: string;
  settings: Array<[string, string]>;
  selfplay: RunSummary;
  /** Names of the files of the self-play errors, with the message. */
  selfplayErrors: Array<{ index: number; seed: number; message: string }>;
  training: TrainingReport | null;
  /** Gigabytes of training cache that were removed after the export. */
  benches: BenchOutcome[];
  /** The bench the promotion was decided on, and what it was measured against. */
  promotion: { benchKey: string; against: string; decision: PromotionDecision; previousChampion: string | null; newChampionFile: string | null; generator?: { becomesGenerator: boolean; reason: string; generatorFile: string | null } };
  parity: { positions: number; maxDrift: number } | null;
}

const f2 = (x: number): string => x.toFixed(2);
const f3 = (x: number): string => x.toFixed(3);
const gbText = (b: number): string => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);

export function liveBenchOf(b: BenchOutcome): LiveBench {
  return {
    title: b.title,
    deals: b.deals,
    difference: b.overall.difference,
    margin: b.overall.margin,
    significant: b.overall.significant,
    modelVp: b.overall.policies[0].meanVictoryPoints,
    otherVp: b.overall.policies[1].meanVictoryPoints,
    otherName: b.names[1],
  };
}

function benchSection(b: BenchOutcome): string[] {
  const o = b.overall;
  const lines = [
    `### ${b.title}`,
    "",
    `${b.deals} deals on ${b.precons.length} precon(s), every deal played once per seating (${o.games} games), ${duration(b.seconds)}.`,
    `${b.names[0]} scored ${f2(o.policies[0].meanVictoryPoints)} victory points a game, ${b.names[1]} ${f2(o.policies[1].meanVictoryPoints)}.`,
    `Gap ${f3(o.difference)} VP, margin ${f3(o.margin)}. ${benchWords(liveBenchOf(b))}`,
    "",
    ...(b.looks && b.looks.length > 0 ? ["The precon rows are descriptive: per game, at a plain 95%, with no correction for the looks; only the \"all\" row decides.", ""] : []),
    "| precon | deals | gap (VP) | margin | verdict |",
    "| --- | --- | --- | --- | --- |",
    ...b.perPrecon.map((p) => `| ${p.precon.replace(/\|/g, "\\|")} | ${p.deals} | ${f3(p.summary.difference)} | ${f3(p.summary.margin)} | ${p.summary.significant ? (p.summary.difference > 0 ? "model ahead" : "model behind") : "no difference proven"} |`),
    `| **all** | ${b.deals} | ${f3(o.difference)} | ${f3(o.margin)} | ${o.significant ? (o.difference > 0 ? "model ahead" : "model behind") : "no difference proven"} |`,
    "",
  ];
  if (b.looks && b.looks.length > 0) {
    const why: Record<LookStop, string> = { "bench-errors": "stopped: engine errors", worse: "stopped: proven worse", better: "stopped: proven better", futility: "stopped: not ahead (futility)", last: "last look" };
    lines.push(
      "A sequential bench (siec-wartosci-v3): the gap and its standard error are per deal (a deal's seatings are one observation), and each look has its own boundary; the margin of the \"all\" row is the last look's boundary.",
      "",
      "| look | deals so far | gap (VP) | standard error | boundary (VP) | decision |",
      "| --- | --- | --- | --- | --- | --- |",
      ...b.looks.map((l) => `| ${l.look} of ${l.looks} | ${l.deals} | ${f3(l.gap)} | ${f3(l.se)} | ${f3(l.boundary * l.se)} (${l.boundary.toFixed(2)} SE) | ${l.stop ? why[l.stop] : "carry on"} |`),
      "",
    );
  }
  return lines;
}

/** A sentence that answers "does it beat the heuristic?" for one bench against the Balanced bot. */
export function beatsHeuristic(b: BenchOutcome): string {
  const o = b.overall;
  const what = `${b.title}: gap ${f3(o.difference)} VP, margin ${f3(o.margin)}`;
  if (!o.significant) return `${what}. It does NOT beat the heuristic: no difference is proven.`;
  return o.difference > 0 ? `${what}. It BEATS the heuristic.` : `${what}. It is WORSE than the heuristic.`;
}

export function renderReport(d: ReportData): string {
  const s = d.selfplay;
  const out: string[] = [];
  const p = d.promotion;
  out.push(`# Generation ${d.generation}`, "", `Started ${d.startedAt}, finished ${d.finishedAt}.`, "");
  out.push("## The short answer", "");
  out.push(p.decision.promote ? `**Promoted.** ${p.decision.reason}.` : `**Not promoted.** ${p.decision.reason}.`, "");
  if (d.generation === 1) {
    out.push("### Does the network beat the heuristic bot?", "");
    for (const key of ["vs-balanced", "search-vs-balanced"]) {
      const b = d.benches.find((x) => x.key === key);
      out.push(b ? `- ${beatsHeuristic(b)}` : `- ${key === "vs-balanced" ? "The planner" : "Value search"} was not benched against the heuristic in this run.`);
    }
    out.push("");
  }
  out.push("## Settings", "", ...d.settings.map(([k, v]) => `- ${k}: ${v}`), "");
  out.push(
    "## Data",
    "",
    `- ${s.games.toLocaleString("en-US")} games, ${s.samples.toLocaleString("en-US")} positions recorded, ${gbText(s.bytes)} on disk.`,
    `- Speed: ${f2(s.gamesPerSecond)} games a second on ${s.workers} worker process(es), ${duration(s.seconds)} in all.`,
    `- Games that hit the turn cap without a winner: ${s.unfinished} (${(100 * s.unfinishedShare).toFixed(1)}%). They are left out of training.`,
    `- Tables: ${Object.entries(s.mixes).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}.`,
    `- Exploration (a random allowed move instead of the bot's own): ${(100 * s.exploration.share).toFixed(1)}% of decisions with a choice.`,
    ...(s.unknownCards > 0 ? [`- Cards the network has no entry for: ${s.unknownCards} uses (retraining after the next card update would help).`] : []),
    "",
  );
  out.push("## Training", "");
  if (!d.training) out.push("Training did not run in this report.", "");
  else {
    const t = d.training;
    out.push(
      `- Device: ${t.device} (PyTorch ${t.torch}); ${duration(t.durationSeconds)}.`,
      `- ${t.samplesTrain.toLocaleString("en-US")} positions to learn from, ${t.samplesValidation.toLocaleString("en-US")} held out to check (${t.gamesHeldOut} of ${t.games} whole games are never trained on); ${t.epochs} rounds, best round ${t.bestEpoch}.`,
      `- Error on the held-out games: **${f3(t.validationVpRmse)} victory points**. A model that always guessed the average would be off by ${f3(t.baselineVpRmse)}. ${t.beatsBaseline ? "The model beats that guess." : "WARNING: the model does NOT beat that guess."}`,
      `- Predicting who gets ousted: ${(100 * t.oustAccuracy).toFixed(1)}% right (always guessing the common answer: ${(100 * t.baselineOustAccuracy).toFixed(1)}%).`,
      ...(d.parity ? [`- The exported model answers the same in TypeScript as in Python on ${d.parity.positions} positions (largest difference ${d.parity.maxDrift.toExponential(1)}).`] : []),
      "",
    );
  }
  out.push("## Bench results", "");
  if (d.benches.length === 0) out.push("No bench ran.", "");
  for (const b of d.benches) out.push(...benchSection(b));
  out.push("## Blunders against the previous champion", "");
  const pb = d.benches.find((b) => b.key === p.benchKey);
  if (!pb || !pb.overall.blunders) out.push("The blunder detectors did not run.", "");
  else {
    const bl = pb.overall.blunders;
    out.push(
      `Per seat-game, in the bench against ${p.against}: ${pb.names[0]} ${f3(bl.perGame[0])} (${bl.total[0]} in all), ${pb.names[1]} ${f3(bl.perGame[1])} (${bl.total[1]}).`,
      "",
      "| detector | model | " + pb.names[1] + " | rose beyond the margin |",
      "| --- | --- | --- | --- |",
    );
    const kinds = [...new Set([...Object.keys(bl.byKind[0]), ...Object.keys(bl.byKind[1])])].sort();
    for (const k of kinds) out.push(`| ${k} | ${bl.byKind[0][k] ?? 0} | ${bl.byKind[1][k] ?? 0} | ${p.decision.detectorsRisen.includes(k) ? "YES" : "no"} |`);
    if (kinds.length === 0) out.push("| (none found) | 0 | 0 | no |");
    out.push("");
  }
  out.push("## Engine errors", "");
  const benchErrors = d.benches.reduce((n, b) => n + b.overall.errors, 0);
  if (d.selfplayErrors.length === 0 && benchErrors === 0) out.push("None: no game broke on an engine error in self-play or in the benches.", "");
  else {
    out.push(`Self-play: ${d.selfplayErrors.length} game(s) broke. Benches: ${benchErrors} game(s) broke. These are engine defects, not bot defects; each one can be replayed from its seed.`, "");
    for (const e of d.selfplayErrors) out.push(`- self-play game ${e.index}, seed ${e.seed}: ${e.message}`);
    for (const b of d.benches) for (const [msg, seed] of Object.entries(b.overall.errorSeeds)) out.push(`- bench "${b.title}", seed ${seed}: ${msg}`);
    out.push("");
  }
  out.push("## Promotion decision", "", `Measured against ${p.against} on the "${p.benchKey}" bench.`, "", p.decision.reason + ".", "");
  if (p.decision.promote) out.push(`The new champion is \`${p.newChampionFile}\`${p.previousChampion ? `; the previous champion stays as \`${p.previousChampion}\`` : ""}.`, "");
  else out.push("The champion is unchanged.", "");
  if (p.generator) {
    out.push("## Generator decision", "", p.generator.becomesGenerator
      ? `This model is now the generator (\`${p.generator.generatorFile}\`): ${p.generator.reason}. The next generation's self-play plays with it.`
      : `The generator is unchanged: ${p.generator.reason}.`, "");
  }
  return out.join("\n");
}
