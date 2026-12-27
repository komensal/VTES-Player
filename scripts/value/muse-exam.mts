/**
 * The exam: our bots on the decisions Muse Ember made in its 10-game model trial
 * (docs/value-search-bot-design.md §6).
 *
 *   npx tsx scripts/value/muse-exam.mts <trial-tables-seed-7.json> [--model data/value/gen-5/model.json] [--json out.json]
 *
 * Replays each of Muse's games from its stored answers: the same rotating table (`trialTableDeal`), the same
 * Balanced opponents and seeds as the trial, Muse's seat answering from the stored list at every decision where
 * the trial asked it (more than one option after the safety layer). At each of those decisions our bots are asked
 * the same question (the options Muse was offered, the seat's view and masked state): Balanced, and value search
 * with the learned model. Prints agreement by decision window and kind, and writes every decision to --json.
 * A replay is checked: every stored answer must be offered, all must be used, and Muse's final VP must match.
 */

import { readFileSync, writeFileSync } from "node:fs";
import type { Agent, PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { runGameAsync } from "../../src/ai/batch.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { seatSeed } from "../../src/ui/settings.ts";
import { TRAINING_REGISTRY, TRAINING_SEATS } from "../../src/ui/training-games.ts";
import { loadModelFile } from "./model-file.ts";
import { idleInAction } from "./policies.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const file = process.argv[2]!;
const onlyFive = process.argv.includes("--only-five");
const trial = JSON.parse(readFileSync(file, "utf-8")) as {
  seed: number;
  dealsVersion: string;
  models: Record<string, { games: Record<string, { deal: number; seat: SeatId; answers: string[]; vp: number; status: string }> }>;
};
const model = loadModelFile(arg("model", "data/value/gen-5/model.json"));
const jsonOut = arg("json", "");
const [modelName, record] = Object.entries(trial.models)[0]!;

/** One decision of Muse's, and what our bots said. */
interface Row {
  deal: number;
  seat: SeatId;
  n: number;
  window: string;
  turn: number | null;
  /** The seat has no stake in the action in flight (`idleInAction`, §6). */
  idle: boolean;
  options: Array<{ id: string; label: string; kind: string }>;
  muse: string;
  balanced: string;
  search: string;
}
const rows: Row[] = [];
const problems: string[] = [];

/** Muse's seat: answers from the stored list where the trial asked, and asks our bots the same question. */
class ExamSeat implements Agent {
  at = 0;
  private readonly balanced: HeuristicAgent;
  private readonly search: SearchAgent;
  /** `next` (the five-Muse table): one answer list for all seats, read in order; null when it has run out. */
  constructor(readonly deal: number, readonly answers: string[], seed: number, readonly next?: (seat: SeatId) => string | null) {
    this.balanced = new HeuristicAgent({ seed });
    this.search = new SearchAgent({ registry: TRAINING_REGISTRY, seed, valueModel: model });
  }
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    if (options.length === 1) return options[0]!.id;
    const id = this.next ? this.next(dp.seat) : this.answers[this.at];
    if (id === null) throw new Error("out of answers");
    if (id === undefined || !options.some((o) => o.id === id)) {
      problems.push(`deal ${this.deal}: answer ${this.at} (${id}) is not offered`);
      throw new Error("replay mismatch");
    }
    const turn = masked?.frames.find((f) => f.kind === "turn");
    rows.push({
      deal: this.deal, seat: dp.seat, n: this.at, window: dp.window, turn: turn && turn.kind === "turn" ? turn.turnNumber : null,
      idle: masked ? idleInAction(dp, masked) : false,
      options: options.map((o) => ({ id: o.id, label: o.label, kind: o.kind })),
      muse: id,
      balanced: this.balanced.decide(dp, options, view),
      search: this.search.decide(dp, options, view, masked),
    });
    this.at++;
    return id;
  }
  async decideAsync(dp: DecisionPoint, options: LegalOption[], view: PlayerView, _signal: AbortSignal, masked?: GameState): Promise<string> {
    return this.decide(dp, options, view, masked);
  }
}

// The five-Muse table (--five <game.jsonl>, deal index --five-deal, default 0): every seat answers from one list.
const fiveFile = arg("five", "");
if (fiveFile) {
  const stored = readFileSync(fiveFile, "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { seat: SeatId; id: string });
  const deal = trialTableDeal(trial.seed, Number(arg("five-deal", "0")));
  let at = 0;
  const next = (seat: SeatId): string | null => {
    const r = stored[at];
    if (!r) return null;
    if (r.seat !== seat) {
      problems.push(`five: answer ${at} is ${r.seat}'s, asked ${seat}`);
      return null;
    }
    at++;
    return r.id;
  };
  const agents: Record<SeatId, Agent> = {};
  for (const s of TRAINING_SEATS) agents[s] = new SafeAgent(new ExamSeat(100, [], deal.seed ^ seatSeed(s), next));
  const result = await runGameAsync(deal.seed, trialDealState(deal), agents, TRAINING_REGISTRY, 20000, undefined, { seed: deal.seed, setup: null });
  console.error(`five-Muse table: ${at}/${stored.length} answers replayed (the game stops where the record ends: ${result.error ?? "no error"})`);
}

for (const g of Object.values(record.games).sort((a, b) => a.deal - b.deal)) {
  if (g.status !== "done" || onlyFive) continue;
  const deal = trialTableDeal(trial.seed, g.deal);
  if (deal.seat !== g.seat) problems.push(`deal ${g.deal}: seat ${deal.seat}, recorded ${g.seat}`);
  const seatAgent = new ExamSeat(g.deal, g.answers, deal.seed ^ seatSeed(deal.seat));
  const agents: Record<SeatId, Agent> = {};
  for (const s of TRAINING_SEATS) agents[s] = s === deal.seat ? new SafeAgent(seatAgent) : new SafeAgent(new HeuristicAgent({ seed: deal.seed ^ seatSeed(s) }));
  const result = await runGameAsync(deal.seed, trialDealState(deal), agents, TRAINING_REGISTRY, 20000, undefined, { seed: deal.seed, setup: null });
  const vp = result.victoryPoints[deal.seat] ?? 0;
  if (result.error !== undefined) problems.push(`deal ${g.deal}: ${result.error}`);
  if (seatAgent.at !== g.answers.length) problems.push(`deal ${g.deal}: used ${seatAgent.at} of ${g.answers.length} answers`);
  if (vp !== g.vp) problems.push(`deal ${g.deal}: Muse ended on ${vp} VP, recorded ${g.vp}`);
  console.error(`deal ${g.deal}: ${seatAgent.at}/${g.answers.length} answers, ${vp} VP (recorded ${g.vp})`);
}

const tally = (key: (r: Row) => string): void => {
  const m = new Map<string, { n: number; bal: number; sea: number; balSea: number }>();
  for (const r of rows) {
    const k = key(r);
    const t = m.get(k) ?? { n: 0, bal: 0, sea: 0, balSea: 0 };
    t.n++;
    if (r.balanced === r.muse) t.bal++;
    if (r.search === r.muse) t.sea++;
    if (r.balanced === r.search) t.balSea++;
    m.set(k, t);
  }
  console.log(`  ${"".padEnd(26)} ${"n".padStart(5)}  Balanced=Muse  search=Muse  Balanced=search`);
  for (const [k, t] of [...m].sort((a, b) => b[1].n - a[1].n)) {
    const p = (x: number) => `${((100 * x) / t.n).toFixed(0)}%`.padStart(13);
    console.log(`  ${k.padEnd(26)} ${String(t.n).padStart(5)} ${p(t.bal)} ${p(t.sea)} ${p(t.balSea).padStart(16)}`);
  }
};
const kindOf = (r: Row, id: string) => r.options.find((o) => o.id === id)?.kind ?? "?";
console.log(`${modelName}: ${rows.length} decisions in ${new Set(rows.map((r) => r.deal)).size} games; replay problems: ${problems.length === 0 ? "none" : problems.join("; ")}`);
console.log("overall:");
tally(() => "all");
console.log("by window:");
tally((r) => r.window);
console.log("by the kind Muse chose:");
tally((r) => kindOf(r, r.muse));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows));
