/**
 * THE LLM EXAM: how often a bot makes the choice a language model made, on that model's own trial games
 * (docs/value-network-design.md §13.3). A yardstick, not a verdict: deals decide a promotion; this says in minutes
 * whether a change moves the bot towards the model's play, and where.
 *
 *   npx tsx scripts/value/llm-exam.mts --trial <trial-tables-seed-7.json>[::<opponents>] [--trial ...]
 *        [--policy <bench policy>] [--json out.json]
 *
 * Each `--trial` is a model-trial results file; `::<opponents>` is the bench policy that sat in the other four
 * seats (scripts/value/policies.ts), absent for the trial's own Balanced. Every finished game is replayed from its
 * stored answers on the same rotating table, seeds and opponents; at each decision where the model was asked, the
 * bot under test (`--policy`, default value search with the generator and `replies=model`) is asked the same
 * question on a copy of the seat's masked state. A game stops at the first stored answer that is no longer offered
 * (an engine change since the trial); its decisions up to there still count, and the stop is reported.
 */

import { readFileSync, writeFileSync } from "node:fs";
import type { Agent } from "../../src/engine/agent.ts";
import type { SeatId } from "../../src/engine/state.ts";
import { runGameAsync } from "../../src/ai/batch.ts";
import { DirectLlmAgent } from "../../src/ai/direct-llm-agent.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { llmFailure, type LlmChatRequest } from "../../src/ai/llm-types.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { seatSeed } from "../../src/ui/settings.ts";
import { TRAINING_REGISTRY, TRAINING_SEATS } from "../../src/ui/training-games.ts";
import { policyFromName } from "./policies.ts";

const argv = process.argv.slice(2);
const all = (n: string): string[] => argv.flatMap((a, i) => (a === `--${n}` && argv[i + 1] ? [argv[i + 1]!] : []));
const one = (n: string, d: string): string => all(n)[0] ?? d;

const trials = all("trial");
if (trials.length === 0) throw new Error("give at least one --trial <file>[::<opponents>]");
const tested = policyFromName(one("policy", "value-search:models/value/generator.json,replies=model"));
const jsonOut = one("json", "");

interface Game { deal: number; seat: SeatId; answers?: string[]; vp?: number; status: string }
interface Trial { seed: number; models: Record<string, { games: Record<string, Game> }> }

export interface ExamRow { trial: string; deal: number; seat: SeatId; n: number; window: string; offered: string[]; llm: string; bot: string; agree: boolean }

/** The window groups the report is broken into. */
export function groupOf(window: string): string {
  if (window.startsWith("combat.")) return "combat";
  if (window.startsWith("referendum.")) return "politics";
  if (window === "turn.discard") return "discard";
  if (window === "turn.influence") return "influence";
  if (window === "turn.minion" || window === "turn.master" || window === "turn.unlock") return "own turn";
  if (window.startsWith("action.") || window === "card.asPlayed") return "reactions";
  return "other";
}

const rows: ExamRow[] = [];
const stops: string[] = [];

for (const spec of trials) {
  const [file, opponents] = spec.split("::") as [string, string | undefined];
  const trial = JSON.parse(readFileSync(file, "utf-8")) as Trial;
  const opp = opponents ? policyFromName(opponents) : null;
  for (const [modelName, record] of Object.entries(trial.models)) {
    for (const g of Object.values(record.games)) {
      if (g.status !== "done" || !g.answers) continue;
      const deal = trialTableDeal(trial.seed, g.deal);
      if (deal.seat !== g.seat) throw new Error(`${file}: deal ${g.deal} seats the model at ${deal.seat}, the file says ${g.seat}`);
      let at = 0;
      let stopped = false;
      const transport = async (request: LlmChatRequest) => {
        const ids = ((request.schema.schema as { properties?: { id?: { enum?: unknown } } }).properties?.id?.enum ?? []) as string[];
        const id = g.answers![at++];
        if (id === undefined || !ids.includes(id)) {
          stopped = true;
          return llmFailure("invalid_answer", modelName);
        }
        return { ok: true as const, value: { id }, model: modelName, latencyMs: 0, attempts: [] };
      };
      const direct = new DirectLlmAgent({ transport, model: modelName, seed: deal.seed ^ seatSeed(g.seat), seat: g.seat, timeoutMs: 3_600_000, patient: true });
      const safe = new SafeAgent(direct);
      const bot = tested.make(deal.seed ^ seatSeed(g.seat));
      const seat: Agent & { decideAsync: NonNullable<Agent["decideAsync"]> } = {
        decide: (dp, o, v, m) => safe.decide(dp, o, v, m),
        decideAsync: async (dp, options, view, signal, masked) => {
          if (stopped) throw new Error("replay stopped");
          const before = direct.requests;
          const mine = options.length > 1 ? bot.decide(dp, options, view, masked ? structuredClone(masked) : masked) : null;
          const id = await safe.decideAsync!(dp, options, view, signal, masked);
          if (stopped || direct.fallbacks > 0) {
            stopped = true;
            throw new Error("replay stopped");
          }
          if (direct.requests > before && mine !== null) {
            rows.push({ trial: file, deal: g.deal, seat: g.seat, n: at - 1, window: dp.window, offered: options.map((o) => o.id), llm: id, bot: mine, agree: id === mine });
          }
          return id;
        },
      };
      const agents: Record<SeatId, Agent> = {};
      for (const s of TRAINING_SEATS) {
        agents[s] = s === g.seat ? seat : opp ? opp.make(deal.seed ^ seatSeed(s)) : new SafeAgent(new HeuristicAgent({ seed: deal.seed ^ seatSeed(s) }));
      }
      const result = await runGameAsync(deal.seed, trialDealState(deal), agents, TRAINING_REGISTRY, 20000, undefined, { seed: deal.seed, setup: null });
      const vp = result.victoryPoints[g.seat] ?? 0;
      if (stopped) stops.push(`${file} deal ${g.deal}: stopped at answer ${at} of ${g.answers.length} (an engine change since the trial)`);
      else if (vp !== g.vp) stops.push(`${file} deal ${g.deal}: replayed to the end, but ${vp} VP against the stored ${g.vp ?? "?"}`);
      console.log(`${modelName} deal ${g.deal} (${g.seat}): ${rows.filter((r) => r.trial === file && r.deal === g.deal).length} decisions${stopped ? ", stopped early" : ""}`);
    }
  }
}

const pct = (a: number, n: number): string => (n === 0 ? "-" : `${((100 * a) / n).toFixed(1)}%`);
const agreeOf = (rs: ExamRow[]): string => `${pct(rs.filter((r) => r.agree).length, rs.length)} of ${rs.length}`;
console.log(`\nbot: ${tested.name}`);
console.log(`agreement with the model: ${agreeOf(rows)}`);
console.log(`outside combat: ${agreeOf(rows.filter((r) => groupOf(r.window) !== "combat"))}`);
for (const grp of ["combat", "reactions", "own turn", "influence", "discard", "politics", "other"]) {
  const rs = rows.filter((r) => groupOf(r.window) === grp);
  if (rs.length) console.log(`  ${grp.padEnd(10)} ${agreeOf(rs)}`);
}
const passOffered = rows.filter((r) => r.offered.includes("pass"));
console.log(`passes where pass is offered: model ${pct(passOffered.filter((r) => r.llm === "pass").length, passOffered.length)}, bot ${pct(passOffered.filter((r) => r.bot === "pass").length, passOffered.length)}`);
for (const s of stops) console.log(`note: ${s}`);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ bot: tested.name, trials, rows, stops }, null, 1));
