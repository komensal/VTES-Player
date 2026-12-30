/**
 * ONE SHARD OF SELF-PLAY (openspec siec-wartosci, D5, tasks 2.3 and 2.4).
 *
 * A shard is a fixed block of games (250 by default). Game `i` has the seed
 * `hashSeed(runSeed, i)` and a table drawn from the run seed and `i` only, so a
 * shard's bytes are the same whichever process plays it and in whichever order
 * the shards are played. `playShard` is pure with respect to the file system:
 * it returns the gzipped JSON lines and the metadata; the caller writes them
 * (temp file, then rename, so a shard is complete or absent).
 *
 * One sample is one JSON line:
 *   {"g":game,"t":turn,"k":"b"|"q","y":[vp,ousted],"u":unfinished,"s":[scalars],"e":[entities...]}
 * `b` is a turn boundary and `q` a quiet moment. The entities are the encoder's
 * flat integers (`ENTITY_WIDTH` per entity). Nothing in a line names a seat.
 */

import { gzipSync } from "node:zlib";
import { buildGame } from "../../src/ui/decks.ts";
import type { HandlerRegistry } from "../../src/engine/handlers.ts";
import type { Agent } from "../../src/engine/agent.ts";
import { ENCODING_VERSION } from "../../src/ai/value/encode.ts";
import { playValueGame, type PlanSample, type ValueSample } from "../../src/ai/value/selfplay-game.ts";
import type { EncodedPosition } from "../../src/ai/value/encode.ts";
import { ExploringAgent } from "../../src/ai/value/table-agents.ts";
import type { CardVocabulary } from "../../src/ai/value/vocabulary.ts";
import type { CommandLogEntry } from "../../src/engine/state.ts";
import { agentsOf, makeTable, setupOf, type DeckPool, type MixConfig, type TableRecipe } from "./tables.ts";

export const SELFPLAY_FORMAT = "vtes-selfplay-v1";

/** Everything that decides a run's games. Two runs with equal settings (but the game count) are the same run. */
export interface RunSettings {
  format: typeof SELFPLAY_FORMAT;
  /** The encoding of every line's `s`/`e` (version 1). */
  encoding: number;
  /** Every line also carries `s2`/`e2`, the same position in encoding version 2 (docs/value-encoding-v2-design.md §2.1). */
  alsoEncoding2?: boolean;
  /** Every planner decision goes to `plans-NNNNNN.jsonl.gz` beside the shard (docs/policy-head-design.md §5). */
  recordPlans?: boolean;
  runSeed: number;
  /** How many games the run asks for. May grow on a resume; nothing else may change. */
  games: number;
  shardSize: number;
  turnKeep: number;
  quietKeep: number;
  /** Share of champion-planner tables (generation 2+); 0 is generation 0. */
  plannerShare: number;
  /** The planner model file of those tables, relative to the repo (null at generation 0). */
  plannerModel: string | null;
  /** How those planners play the other seats in their simulations (openspec siec-wartosci-v2, V3). Absent in
   *  runs written before it existed, which were all "passive". */
  plannerOpponents?: "passive" | "reactive";
  mixConfig: MixConfig;
  /** The vocabulary the samples are indexed by (krcg ids; indices start after the specials). */
  vocabulary: number[];
  /**
   * The generator this run plays with (openspec siec-wartosci-v3, D1, D3): the frozen copy's file (as
   * `plannerModel` names files), its generation and SHA1. Every kept sample carries its VP estimate `v`.
   * Absent in runs written before v3, and when there is no model yet (generation 1).
   */
  generator?: { generation: number | null; sha1: string; file: string };
  /** The league (docs/value-network-design.md §13): its table share and the older models of `search-old` seats
   *  (files as `plannerModel` names them). Absent in runs without one; the seats' weights are in `mixConfig.league`. */
  league?: { share: number; oldModels: string[] };
}

export interface ShardMeta {
  shard: number;
  firstGame: number;
  games: number;
  samples: number;
  /** Games that ended without a winner (the turn cap). */
  unfinished: number;
  /** Games that threw or broke an invariant. They have no samples. */
  errors: number;
  turns: number;
  decisions: number;
  /** Games per table mix. */
  mixes: Record<string, number>;
  /** Seats per deck key. */
  decks: Record<string, number>;
  /** Seats per bot kind. */
  kinds: Record<string, number>;
  exploration: { eligible: number; explored: number };
  /** Uses of the UNKNOWN card path while encoding. */
  unknownCards: number;
  /** Size of the shard file. */
  bytes: number;
  /** Planner decisions recorded (runs with `recordPlans`). */
  plans?: number;
}

export interface GameErrorRecord {
  index: number;
  seed: number;
  message: string;
  recipe: TableRecipe;
  /** The engine's command log up to the failure: replay it on the recipe's setup. */
  commands: CommandLogEntry[];
}

export interface ShardResult {
  data: Buffer;
  /** The gzipped plan lines, in runs that record them. */
  plans?: Buffer;
  meta: ShardMeta;
  errors: GameErrorRecord[];
}

export interface ShardEnv {
  pool: DeckPool;
  vocab: CardVocabulary;
  registry: HandlerRegistry;
  /** Builds the champion planner of a later-generation table. */
  planner?: (seed: number) => Agent;
  /** Builders of the league's other kinds (§13). */
  league?: Record<string, (seed: number) => Agent>;
  /** The generator's VP estimate of a kept sample (siec-wartosci-v3, D3); absent without a generator. */
  estimate?: (enc: EncodedPosition, enc2?: EncodedPosition) => number;
  /** Test hook: replaces the agents of a game. */
  agentsFor?: (recipe: TableRecipe) => Record<string, Agent> | null;
}

/**
 * One shard line. `p` (seat index), `seq` (observation counter) and `v` (the generator's VP estimate) are written
 * by runs from siec-wartosci-v3 on (D3); older lines have none of them and are read the same way otherwise.
 */
export function sampleLine(s: ValueSample): string {
  return JSON.stringify({
    g: s.game, t: s.turn, k: s.kind === "turn" ? "b" : "q", y: [s.vp, s.ousted ? 1 : 0], u: s.unfinished ? 1 : 0,
    p: s.seatIndex, seq: s.seq, ...(s.estimate !== undefined && Number.isFinite(s.estimate) ? { v: s.estimate } : {}),
    s: s.enc.scalars, e: s.enc.entities,
    // Version 2 of the same position, in runs that record both (docs/value-encoding-v2-design.md §2.1).
    ...(s.enc2 ? { s2: s.enc2.scalars, e2: s.enc2.entities } : {}),
  });
}

/** One plan line (docs/policy-head-design.md §2): `o` offered classes, `v` their values (null: unrated),
 *  `sv` survivors of the first halving stage, `c` the chosen class. */
export function planLine(p: PlanSample): string {
  return JSON.stringify({
    g: p.game, t: p.turn, p: p.seatIndex, o: p.offered, v: p.values, sv: p.survivors.map((x) => (x ? 1 : 0)), c: p.chosen,
    s: p.enc.scalars, e: p.enc.entities,
    ...(p.enc2 ? { s2: p.enc2.scalars, e2: p.enc2.entities } : {}),
  });
}

export function shardGames(settings: Pick<RunSettings, "games" | "shardSize">, shard: number): { first: number; count: number } {
  const first = shard * settings.shardSize;
  return { first, count: Math.max(0, Math.min(settings.shardSize, settings.games - first)) };
}

export function shardCount(settings: Pick<RunSettings, "games" | "shardSize">): number {
  return Math.ceil(settings.games / settings.shardSize);
}

export function playShard(settings: RunSettings, shard: number, env: ShardEnv): ShardResult {
  const { first, count } = shardGames(settings, shard);
  const lines: string[] = [];
  const planLines: string[] = [];
  const errors: GameErrorRecord[] = [];
  const meta: ShardMeta = {
    shard, firstGame: first, games: count, samples: 0, unfinished: 0, errors: 0, turns: 0, decisions: 0,
    mixes: {}, decks: {}, kinds: {}, exploration: { eligible: 0, explored: 0 }, unknownCards: 0, bytes: 0,
  };
  const bump = (m: Record<string, number>, k: string): void => void (m[k] = (m[k] ?? 0) + 1);
  env.vocab.resetUnknown();
  for (let i = first; i < first + count; i++) {
    const recipe = makeTable(settings.runSeed, i, settings.mixConfig, env.pool, { plannerShare: settings.plannerShare, ...(settings.league ? { leagueShare: settings.league.share } : {}) });
    const agents = env.agentsFor?.(recipe) ?? agentsOf(recipe, env.planner, env.league);
    const played = playValueGame({
      index: i,
      seed: recipe.seed,
      state: buildGame(setupOf(recipe, env.pool)),
      agents,
      registry: env.registry,
      vocab: env.vocab,
      collector: { turnKeep: settings.turnKeep, quietKeep: settings.quietKeep, ...(env.estimate ? { estimate: env.estimate } : {}), ...(settings.alsoEncoding2 ? { alsoV2: true } : {}) },
      ...(settings.recordPlans ? { plans: { alsoV2: settings.alsoEncoding2 === true } } : {}),
    });
    bump(meta.mixes, recipe.mix);
    recipe.decks.forEach((d) => bump(meta.decks, d));
    recipe.kinds.forEach((k) => bump(meta.kinds, k));
    for (const a of Object.values(agents)) {
      if (a instanceof ExploringAgent) {
        meta.exploration.eligible += a.eligible;
        meta.exploration.explored += a.explored;
      }
    }
    if (played.error !== undefined) {
      meta.errors++;
      errors.push({ index: i, seed: recipe.seed, message: played.error, recipe, commands: played.commands });
      continue;
    }
    meta.turns += played.turns;
    meta.decisions += played.decisions;
    if (played.unfinished) meta.unfinished++;
    for (const s of played.samples) lines.push(sampleLine(s));
    for (const p of played.plans) planLines.push(planLine(p));
    meta.samples += played.samples.length;
  }
  meta.unknownCards = env.vocab.unknownCount;
  const data = gzipSync(Buffer.from(lines.length ? lines.join("\n") + "\n" : "", "utf-8"), { level: 6 });
  meta.bytes = data.length;
  if (!settings.recordPlans) return { data, meta, errors };
  meta.plans = planLines.length;
  return { data, meta, errors, plans: gzipSync(Buffer.from(planLines.length ? planLines.join("\n") + "\n" : "", "utf-8"), { level: 6 }) };
}

/** The settings a fresh run starts with. */
export function newSettings(opts: {
  runSeed: number;
  games: number;
  shardSize?: number;
  mixConfig: MixConfig;
  vocabulary: number[];
  turnKeep?: number;
  quietKeep?: number;
  plannerShare?: number;
  plannerModel?: string | null;
  plannerOpponents?: "passive" | "reactive";
  maxTurns?: number;
  generator?: { generation: number | null; sha1: string; file: string };
  league?: { share: number; oldModels: string[] };
  alsoEncoding2?: boolean;
  recordPlans?: boolean;
}): RunSettings {
  const mixConfig = structuredClone(opts.mixConfig);
  if (opts.maxTurns !== undefined) mixConfig.generation0.maxTurns = opts.maxTurns;
  return {
    format: SELFPLAY_FORMAT,
    encoding: ENCODING_VERSION,
    runSeed: opts.runSeed,
    games: opts.games,
    shardSize: opts.shardSize ?? 250,
    turnKeep: opts.turnKeep ?? 25,
    quietKeep: opts.quietKeep ?? 10,
    plannerShare: opts.plannerShare ?? 0,
    plannerModel: opts.plannerModel ?? null,
    ...(opts.plannerOpponents !== undefined ? { plannerOpponents: opts.plannerOpponents } : {}),
    mixConfig,
    vocabulary: opts.vocabulary,
    ...(opts.generator !== undefined ? { generator: opts.generator } : {}),
    ...(opts.alsoEncoding2 === true ? { alsoEncoding2: true } : {}),
    ...(opts.recordPlans === true ? { recordPlans: true } : {}),
    ...(opts.league !== undefined ? { league: opts.league } : {}),
  };
}
