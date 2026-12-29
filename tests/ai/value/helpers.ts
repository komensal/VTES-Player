/**
 * Shared fixtures of the value-network tests: five-seat games of the bare
 * heuristic, played step by step, with the live state captured at chosen
 * decisions (docs/value-network-design.md §5).
 */

import { VtesEngine } from "../../../src/engine/engine.ts";
import { redactFor, viewFor, type Agent } from "../../../src/engine/agent.ts";
import type { GameState, SeatId } from "../../../src/engine/state.ts";
import { HeuristicAgent } from "../../../src/ai/heuristic.ts";
import { SafeAgent } from "../../../src/ai/safe-agent.ts";
import { buildHandlerRegistry } from "../../../src/cards/effects/cards.ts";
import { isBotExcludedDeck, preconDeck, supportedPrecons } from "../../../src/ui/deckimport.ts";
import { buildGame, type DeckList } from "../../../src/ui/decks.ts";

export const registry = buildHandlerRegistry();
export const SEATS5: SeatId[] = ["A", "B", "C", "D", "E"];
// House decks are left out (src/cards/house-decks.ts): the pinned fixture tables must not move when one is added.
export const playable = supportedPrecons().filter((p) => p.playable && !isBotExcludedDeck(p.set));

/** Five different precons for a table, picked by `n`. */
export function decksFor(n: number, seats: SeatId[] = SEATS5): DeckList[] {
  return seats.map((s, i) => {
    const p = playable[(n * seats.length + i * 3) % playable.length]!;
    return preconDeck(p.set, p.name, s)!;
  });
}

export function table(seed: number, opts: { maxTurns?: number; openDecklists?: boolean } = {}): GameState {
  return buildGame({ decks: decksFor(seed), seed, maxTurns: opts.maxTurns ?? 60, ...(opts.openDecklists ? { openDecklists: true } : {}) });
}

export function agentsFor(seed: number, seats: SeatId[] = SEATS5): Record<SeatId, Agent> {
  const out: Record<SeatId, Agent> = {};
  seats.forEach((s, i) => (out[s] = new SafeAgent(new HeuristicAgent({ seed: seed * 1000 + i }))));
  return out;
}

/** Live-state clones taken just before the decisions numbered in `at` (ascending). */
export function positions(seed: number, at: number[], opts: { openDecklists?: boolean } = {}): GameState[] {
  const engine = new VtesEngine(table(seed, opts), registry);
  const agents = agentsFor(seed);
  const out: GameState[] = [];
  let n = 0;
  for (;;) {
    const dp = engine.decision();
    if (!dp) break;
    if (at.includes(n)) out.push(structuredClone(engine.state));
    if (out.length === at.length) break;
    const choice = agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat));
    engine.choose(choice);
    n++;
  }
  return out;
}
