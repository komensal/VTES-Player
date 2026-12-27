/**
 * Our bots on the model trial's deals (src/ui/model-trial.ts): the same rotating tables, the same seat under
 * test and the same four plain Balanced opponents, so a score compares one to one with an LLM's trial.
 *
 *   npx tsx scripts/value/trial-deals.mts --policy <bench policy name> [--opponents <bench policy name>] [--seed 7] [--tables 2]
 */
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { runGame } from "../../src/ai/batch.ts";
import type { Agent } from "../../src/engine/agent.ts";
import type { SeatId } from "../../src/engine/state.ts";
import { TABLE_DEALS, trialDealState, trialTableDeal, trialTablesVersion } from "../../src/ui/model-trial.ts";
import { TRAINING_REGISTRY, TRAINING_SEATS } from "../../src/ui/training-games.ts";
import { seatSeed } from "../../src/ui/settings.ts";
import { policyFromName } from "./policies.ts";

const arg = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : dflt;
};
const policyName = arg("policy", "balanced");
const seed = Number(arg("seed", "7"));
const tables = Number(arg("tables", "2"));
const policy = policyFromName(policyName);
const opponentName = arg("opponents", "");
const opponents = opponentName === "" ? null : policyFromName(opponentName);
console.log(`${policy.name} on the trial deals against ${opponents?.name ?? "plain Balanced"}: seed ${seed}, ${tables} table(s), ${trialTablesVersion()}`);
let total = 0;
let wins = 0;
const per: number[] = [];
for (let i = 0; i < tables * TABLE_DEALS; i++) {
  const deal = trialTableDeal(seed, i);
  const state = trialDealState(deal);
  const agents: Record<SeatId, Agent> = {};
  for (const s of TRAINING_SEATS) agents[s] = s === deal.seat ? policy.make(deal.seed ^ seatSeed(s)) : opponents ? opponents.make(deal.seed ^ seatSeed(s)) : new SafeAgent(new HeuristicAgent({ seed: deal.seed ^ seatSeed(s) }));
  const r = runGame(deal.seed, state, agents, TRAINING_REGISTRY, 20000);
  const vp = r.victoryPoints[deal.seat] ?? 0;
  total += vp;
  per.push(vp);
  if (r.winner === deal.seat) wins++;
  console.log(`deal ${i + 1} (${deal.precons[TRAINING_SEATS.indexOf(deal.seat)]?.name ?? "?"} seat ${deal.seat}): ${vp} VP${r.winner === deal.seat ? ", win" : ""}${r.error ? ` ERROR ${r.error}` : ""}`);
}
console.log(`total ${total} VP, mean ${(total / per.length).toFixed(2)}, wins ${wins}/${per.length}`);
