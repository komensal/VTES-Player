/**
 * The tables of the self-play (openspec siec-wartosci, D6, tasks 2.2 and 7.5).
 *
 * A TABLE RECIPE is everything that decides a game, as plain data: the game seed,
 * which deck sits at each seat, which bot kind plays each seat, the exploration
 * rate. It is drawn from the run's seed and the game's index only, so the same
 * game comes out whichever process plays it. A script, not part of the AI: it
 * reaches into the deck builder, which the AI layer must not (principle 1).
 */

import { generatedDecks, loadLogDecks, loadOwnerDecks, loadTwda } from "./deck-sources.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Agent } from "../../src/engine/agent.ts";
import type { SeatId } from "../../src/engine/state.ts";
import { makeBot, isTableKind, PLANNER_KIND } from "../../src/ai/value/table-agents.ts";
import { Rng, hashSeed } from "../../src/ai/value/rng.ts";
import { isBotExcludedDeck, preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import type { DeckDef, GameSetup } from "../../src/ui/decks.ts";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export interface TableMix {
  maxTurns: number;
  bots: Record<string, number>;
  /** Draw weight per deck source. `twda`, `owner`, `logs` and `random` are the v2 sources
   *  (docs/value-encoding-v2-design.md §3); a mix without them draws exactly as before. */
  decks: { precons: number; snapshots: number; twda?: number; owner?: number; logs?: number; random?: number };
  snapshotFiles: string[];
  /** Files of the v2 sources, relative to the repo root. */
  twdaFile?: string;
  /** TWDA deck id -> its archetype's win count (scripts/decks/twda_archetypes.py); a deck of a proven
   *  archetype is drawn 1 + ln(wins) times as often. Absent: no boost (mixes written before it). */
  twdaArchetypeFile?: string;
  ownerDeckDir?: string;
  logDir?: string;
  randomDecks?: number;
  exploration: number;
}

export interface MixConfig {
  seats: number;
  bytesPerGameEstimate: number;
  generation0: TableMix;
  later: { championPlanner: number; generation0: number };
  /**
   * THE LEAGUE MIX (docs/value-network-design.md §13), used only by a run that asks for it (`--league`): with
   * probability `share` a table is a league table, where EVERY SEAT draws its own bot kind from `bots` (value
   * search with the generator, the generator planner, value search with an older model, the heuristic styles),
   * so strong and weak bots meet at one table. Otherwise the table is drawn as before.
   */
  league?: { share: number; oldModels: string[]; bots: Record<string, number> };
}

export function loadMixConfig(file = path.join(REPO_ROOT, "config", "value-mix.json")): MixConfig {
  return JSON.parse(readFileSync(file, "utf-8")) as MixConfig;
}

/** A deck a table can seat, by a stable key. */
export interface PoolDeck {
  key: string;
  source: DeckSourceName;
  /** Draw weight inside its source (1 unless the source balances its decks, as TWDA does). */
  weight?: number;
  /** The deck for seat `seat`. */
  build(seat: SeatId): DeckDef;
}

export type DeckSourceName = "precons" | "snapshots" | "twda" | "owner" | "logs" | "random";
/** Source order is fixed, so adding a source with weight 0 or absent never changes an older mix's draws. */
const SOURCE_ORDER: DeckSourceName[] = ["precons", "snapshots", "twda", "owner", "logs", "random"];

export class DeckPool {
  readonly decks: PoolDeck[] = [];
  private readonly byKey = new Map<string, PoolDeck>();

  constructor(mix: TableMix, root = REPO_ROOT) {
    // House decks are left out (src/cards/house-decks.ts): a run's tables must not change when one is added.
    for (const p of supportedPrecons().filter((x) => x.playable && !isBotExcludedDeck(x.set))) {
      this.add({ key: `${p.set}|${p.name}`, source: "precons", build: (seat) => preconDeck(p.set, p.name, seat)! });
    }
    for (const file of mix.snapshotFiles) {
      const cfg = JSON.parse(readFileSync(path.join(root, file), "utf-8")) as { decks: DeckDef[] };
      for (const d of cfg.decks) this.add({ key: `${path.basename(file)}|${d.seat}`, source: "snapshots", build: (seat) => ({ ...structuredClone(d), seat }) as DeckDef });
    }
    const w = mix.decks;
    if ((w.twda ?? 0) > 0) for (const d of loadTwda(path.join(root, mix.twdaFile ?? "data/decks/twda.json"), mix.twdaArchetypeFile ? path.join(root, mix.twdaArchetypeFile) : undefined).decks) this.add({ ...d, source: "twda" });
    if ((w.owner ?? 0) > 0) for (const d of loadOwnerDecks(path.join(root, mix.ownerDeckDir ?? "data/decks"))) this.add({ ...d, source: "owner" });
    if ((w.logs ?? 0) > 0) for (const d of loadLogDecks(path.join(root, mix.logDir ?? "logs"))) this.add({ ...d, source: "logs" });
    if ((w.random ?? 0) > 0) for (const d of generatedDecks(mix.randomDecks ?? 500)) this.add({ ...d, source: "random" });
  }

  private add(d: PoolDeck): void {
    this.decks.push(d);
    this.byKey.set(d.key, d);
  }

  get(key: string): PoolDeck {
    const d = this.byKey.get(key);
    if (!d) throw new Error(`unknown deck "${key}"`);
    return d;
  }

  of(source: PoolDeck["source"]): PoolDeck[] {
    return this.decks.filter((d) => d.source === source);
  }
}

export interface TableRecipe {
  index: number;
  /** The game's own seed (deal, first seat, seating). */
  seed: number;
  /** "generation0", "planner" or "league": which mix drew this table. */
  mix: "generation0" | "planner" | "league";
  /** One deck key per seat, in seat order. */
  decks: string[];
  /** One bot kind per seat. */
  kinds: string[];
  exploration: number;
  maxTurns: number;
}

export const SEAT_IDS: SeatId[] = ["A", "B", "C", "D", "E"];

/** Pick `n` distinct decks, each slot from a source drawn by weight. */
function pickDecks(rng: Rng, pool: DeckPool, mix: TableMix, n: number): string[] {
  const chosen: string[] = [];
  // Only the sources this mix names with a weight above 0, in the fixed order: an older mix draws as it always did.
  const sources = SOURCE_ORDER.filter((s, i) => i < 2 || ((mix.decks[s] ?? 0) > 0 && pool.of(s).length > 0));
  while (chosen.length < n) {
    const source = sources[rng.weighted(sources.map((s) => mix.decks[s] ?? 0))]!;
    const candidates = pool.of(source).filter((d) => !chosen.includes(d.key));
    if (candidates.length === 0) continue;
    // A source that balances its decks (TWDA) draws by weight; the others uniformly, as before.
    chosen.push((candidates.some((d) => d.weight !== undefined && d.weight !== 1) ? candidates[rng.weighted(candidates.map((d) => d.weight ?? 1))]! : rng.pick(candidates)).key);
  }
  return chosen;
}

export interface TableOptions {
  /** Generation 2+: the share of champion-planner tables. 0 (the default) is generation 0 only. */
  plannerShare?: number;
  /** The league share (§13); absent or 0: no league tables, and the draw is exactly what it was before. */
  leagueShare?: number;
}

/** The kinds a league table adds to the generation 0 ones (§13). */
export const SEARCH_KIND = "search";
export const OLD_SEARCH_KIND = "search-old";

/** The table of game `index` of a run. Depends only on its arguments. */
export function makeTable(runSeed: number, index: number, config: MixConfig, pool: DeckPool, opts: TableOptions = {}): TableRecipe {
  const rng = new Rng(hashSeed(runSeed, index, 0x7ab1e));
  const seed = hashSeed(runSeed, index);
  const mix = config.generation0;
  // A league table draws first, from the same stream; a run without a league never takes this branch, so its
  // tables are the ones it always had.
  if ((opts.leagueShare ?? 0) > 0 && rng.next() < (opts.leagueShare ?? 0)) {
    const bots = config.league?.bots;
    if (!bots) throw new Error("a league share was asked for but the mix config has no league");
    const decks = pickDecks(rng, pool, mix, config.seats);
    const names = Object.keys(bots);
    const weights = names.map((n) => bots[n]!);
    const kinds = decks.map(() => names[rng.weighted(weights)]!);
    return { index, seed, mix: "league", decks, kinds, exploration: mix.exploration, maxTurns: mix.maxTurns };
  }
  const planner = (opts.plannerShare ?? 0) > 0 && rng.next() < (opts.plannerShare ?? 0);
  const decks = pickDecks(rng, pool, mix, config.seats);
  const names = Object.keys(mix.bots);
  const weights = names.map((n) => mix.bots[n]!);
  const kinds = decks.map(() => (planner ? PLANNER_KIND : names[rng.weighted(weights)]!));
  return { index, seed, mix: planner ? "planner" : "generation0", decks, kinds, exploration: mix.exploration, maxTurns: mix.maxTurns };
}

export function setupOf(recipe: TableRecipe, pool: DeckPool): GameSetup {
  return {
    decks: recipe.decks.map((key, i) => pool.get(key).build(SEAT_IDS[i]!)),
    seed: recipe.seed,
    maxTurns: recipe.maxTurns,
    randomSeating: true,
  };
}

export function agentsOf(recipe: TableRecipe, planner?: (seed: number) => Agent, factories?: Record<string, (seed: number) => Agent>): Record<SeatId, Agent> {
  const out: Record<SeatId, Agent> = {};
  recipe.kinds.forEach((kind, i) => {
    if (!factories?.[kind] && !isTableKind(kind, planner !== undefined)) throw new Error(`unknown bot kind "${kind}"`);
    out[SEAT_IDS[i]!] = makeBot({ kind, seed: hashSeed(recipe.seed, i, 0xa6e47), exploration: recipe.exploration, ...(planner ? { planner } : {}), ...(factories ? { factories } : {}) });
  });
  return out;
}
