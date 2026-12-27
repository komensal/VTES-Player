/**
 * Where value search departs from its own policy (docs/value-search-bot-design.md §4).
 *
 *   npx tsx scripts/value/search-trace.mts --precon "Fifth Edition|Toreador" --model data/value/gen-5/model.json --games 6
 *
 * Plays mirror games with value search in every seat. At each decision it also asks a fresh Balanced policy
 * (the search's own policy, same seed) what it would play, and tallies by window and by the kind of option
 * chosen: decisions, departures from the policy, and political action cards played or passed over.
 * The second policy has its own random stream, so a few departures are tie-breaks, not lookahead.
 */

import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import registryJson from "../../src/cards/registry.json" with { type: "json" };
import type { Agent } from "../../src/engine/agent.ts";
import type { LegalOption } from "../../src/engine/options.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { playValueGame } from "../../src/ai/value/selfplay-game.ts";
import { registryVocabulary } from "../../src/ai/value/registry-vocab.ts";
import { buildGame } from "../../src/ui/decks.ts";
import { preconDeck } from "../../src/ui/deckimport.ts";
import { loadModelFile } from "./model-file.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const [set, name] = arg("precon", "Fifth Edition|Toreador").split("|") as [string, string];
const model = loadModelFile(arg("model", "data/value/gen-5/model.json"));
const games = Number(arg("games", "6"));
const registry = buildHandlerRegistry();
const vocab = registryVocabulary();
const political = new Set<string>();
for (const e of Object.values((registryJson as unknown as { entries: Record<string, { card?: { name: string; types?: string[] } }> }).entries)) if (e.card?.types?.includes("Political Action")) political.add(e.card.name);

type Row = { decisions: number; departures: number };
const byWindow = new Map<string, Row>();
const byKind = new Map<string, Row>();
const pol = { offered: 0, playedBySearch: 0, playedByPolicy: 0 };
const bump = (m: Map<string, Row>, k: string, departed: boolean): void => {
  const r = m.get(k) ?? { decisions: 0, departures: 0 };
  r.decisions++;
  if (departed) r.departures++;
  m.set(k, r);
};
const isPol = (o: LegalOption | undefined): boolean => o?.kind === "playCard" && political.has(o.name);
const vps: number[] = [];

for (let g = 0; g < games; g++) {
  const seats = ["A", "B", "C", "D", "E"];
  const decks = seats.map((s) => preconDeck(set, name, s)!);
  const agents: Record<string, Agent> = {};
  seats.forEach((s, i) => {
    const seed = 1000 * g + i + 1;
    const search = new SearchAgent({ registry, seed, valueModel: model });
    const policy = new HeuristicAgent({ seed });
    agents[s] = {
      decide: (dp, options, view, masked) => {
        const chosen = search.decide(dp, options, view, masked);
        if (options.length < 2) return chosen;
        const would = policy.decide(dp, options, view);
        const departed = chosen !== would;
        const c = options.find((o) => o.id === chosen);
        bump(byWindow, dp.window, departed);
        bump(byKind, c?.kind ?? "?", departed);
        if (options.some(isPol)) {
          pol.offered++;
          if (isPol(c)) pol.playedBySearch++;
          if (isPol(options.find((o) => o.id === would))) pol.playedByPolicy++;
        }
        return chosen;
      },
    } as Agent;
  });
  const played = playValueGame({ index: g, seed: 50 + g, state: buildGame({ decks, seed: 50 + g, maxTurns: 150 }), agents, registry, vocab, collector: { turnKeep: 0, quietKeep: 0 } });
  vps.push(...Object.values(played.finalVp));
  console.error(`game ${g + 1}/${games}: ${played.error ?? "ok"}, ${played.turns} turns`);
}

const show = (title: string, m: Map<string, Row>): void => {
  console.log(title);
  for (const [k, r] of [...m].sort((a, b) => b[1].decisions - a[1].decisions)) console.log(`  ${k.padEnd(28)} ${String(r.decisions).padStart(6)} decisions  ${String(r.departures).padStart(5)} departures (${((100 * r.departures) / r.decisions).toFixed(0)}%)`);
};
show("by window", byWindow);
show("by chosen option kind", byKind);
console.log(`political action cards: offered at ${pol.offered} decisions; search played one at ${pol.playedBySearch}, the policy would have at ${pol.playedByPolicy}`);
console.log(`VP per seat: ${(vps.reduce((a, b) => a + b, 0) / vps.length).toFixed(2)}`);
