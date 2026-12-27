/**
 * Does every rule of the second batch fire (docs/value-search-bot-design.md §9)? Plays trial-table games
 * with every seat on Balanced + both batches, and at each decision scores every option twice — with the
 * second batch and without it. Counts, per option family, how many options the batch moved and how many
 * decisions it changed. A family that never moves is a rule that never fires.
 *
 *   npx tsx scripts/value/rules2-probe.mts --games 20
 */

import type { Agent, PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { runGameAsync } from "../../src/ai/batch.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { PLAYSTYLES } from "../../src/ai/playstyles.ts";
import { trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { TRAINING_REGISTRY } from "../../src/ui/training-games.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const games = Number(arg("games", "20"));

function family(o: LegalOption, dp: DecisionPoint): string {
  switch (o.kind) {
    case "takeAction":
      return `action:${o.action}`;
    case "playCard": {
      if (dp.window.startsWith("combat.")) return `card:${dp.window}`;
      if (o.params["target"] !== undefined && dp.window.startsWith("action.")) return "card:redirect?";
      return `card:${dp.window}`;
    }
    default:
      return o.kind;
  }
}

const moved = new Map<string, { up: number; down: number }>();
const changed = new Map<string, number>();
let decisions = 0;

class Probe implements Agent {
  private readonly on: HeuristicAgent;
  private readonly off: HeuristicAgent;
  constructor(seed: number) {
    this.on = new HeuristicAgent({ seed, weights: { ...PLAYSTYLES.balanced, softRules: 1, softRules2: 1 } });
    this.off = new HeuristicAgent({ seed, weights: { ...PLAYSTYLES.balanced, softRules: 1, softRules2: 0 } });
  }
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    decisions++;
    let bestOn: LegalOption | null = null, bestOff: LegalOption | null = null;
    let sOn = -Infinity, sOff = -Infinity;
    for (const o of options) {
      const a = this.on.score(o, dp, view), b = this.off.score(o, dp, view);
      if (a !== b) {
        const k = family(o, dp);
        const e = moved.get(k) ?? { up: 0, down: 0 };
        if (a > b) e.up++; else e.down++;
        moved.set(k, e);
      }
      if (a > sOn) { sOn = a; bestOn = o; }
      if (b > sOff) { sOff = b; bestOff = o; }
    }
    if (bestOn && bestOff && bestOn.id !== bestOff.id) {
      const k = `${family(bestOff, dp)} -> ${family(bestOn, dp)}`;
      changed.set(k, (changed.get(k) ?? 0) + 1);
    }
    return (this.on as Agent).decide(dp, options, view, masked);
  }
}

for (let g = 0; g < games; g++) {
  // A fresh shuffle every game: a rotation of one deal with the same agents on every seat plays the same game.
  const deal = trialTableDeal(100 + g, (g % 2) * 5);
  const state = trialDealState(deal);
  const agents: Record<SeatId, Agent> = {};
  state.seats.forEach((s, i) => { agents[s.id] = new Probe(deal.seed * 31 + i); });
  await runGameAsync(deal.seed, state, agents, TRAINING_REGISTRY, 20000, undefined, { seed: deal.seed, setup: null });
}

console.log(`${games} games, ${decisions} decisions`);
console.log("options moved by the second batch (up / down):");
for (const [k, v] of [...moved].sort()) console.log(`  ${k.padEnd(40)} ${String(v.up).padStart(5)} / ${v.down}`);
console.log("decisions changed (without -> with):");
for (const [k, v] of [...changed].sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(5)}  ${k}`);
