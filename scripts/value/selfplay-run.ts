/**
 * THE SELF-PLAY RUNNER (openspec siec-wartosci, D5, tasks 2.3, 2.5 and 7.7).
 *
 * Cuts a run into fixed shards, hands the next free shard to each worker process
 * (one `tsx` process per worker: robust with ESM on Windows, and a crash stays in
 * its process), and writes every shard atomically (temp file, then rename; the
 * metadata file is renamed last and marks the shard complete). A rerun skips
 * complete shards, so an interrupted run resumes exactly, and the data is the
 * same whatever the worker count.
 *
 * Library first, command second: `scripts/selfplay.mts` is the CLI, and the
 * generation runner calls `runSelfPlay` directly.
 */

import { fork, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { vocabularyForIds } from "../../src/ai/value/registry-vocab.ts";
import { DEFAULT_DISK, dirBytes, freeBytes as realFree, gb, mayWrite, type DiskPolicy } from "./disk.ts";
import { playShard, shardCount, shardGames, type GameErrorRecord, type RunSettings, type ShardEnv, type ShardMeta, type ShardResult } from "./shard.ts";
import { makePlannerBot } from "../../src/ai/value/planner-host.ts";
import type { ValueModel } from "../../src/ai/value/model.ts";
import type { Agent } from "../../src/engine/agent.ts";
import type { HandlerRegistry } from "../../src/engine/handlers.ts";
import { loadModelFile } from "./model-file.ts";
import { DeckPool, OLD_SEARCH_KIND, SEARCH_KIND } from "./tables.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(here, "selfplay-worker.mts");

export const shardName = (n: number): string => `shard-${String(n).padStart(6, "0")}`;

function writeAtomic(file: string, data: Buffer | string): void {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

/** Write a shard's files: the data, the errors, and last of all the metadata that marks it complete. */
export function writeShard(dir: string, shard: number, r: ShardResult): void {
  mkdirSync(path.join(dir, "errors"), { recursive: true });
  for (const e of r.errors) writeAtomic(path.join(dir, "errors", `game-${String(e.index).padStart(8, "0")}.json`), JSON.stringify(e, null, 1));
  writeAtomic(path.join(dir, `${shardName(shard)}.jsonl.gz`), r.data);
  // Plan lines are a file of their own, so a value trainer never reads them (docs/policy-head-design.md §5).
  if (r.plans) writeAtomic(path.join(dir, `${shardName(shard).replace("shard-", "plans-")}.jsonl.gz`), r.plans);
  writeAtomic(path.join(dir, `${shardName(shard)}.meta.json`), JSON.stringify(r.meta));
}

/** The shards whose files are all there, with their metadata. */
export function completeShards(dir: string): Map<number, ShardMeta> {
  const out = new Map<number, ShardMeta>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const m = /^shard-(\d+)\.meta\.json$/.exec(f);
    if (!m) continue;
    const n = Number(m[1]);
    if (!existsSync(path.join(dir, `${shardName(n)}.jsonl.gz`))) continue;
    out.set(n, JSON.parse(readFileSync(path.join(dir, f), "utf-8")) as ShardMeta);
  }
  return out;
}

export function listErrors(dir: string): GameErrorRecord[] {
  const d = path.join(dir, "errors");
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(path.join(d, f), "utf-8")) as GameErrorRecord);
}

/** The environment a process needs to play shards of `settings`. */
export function makeEnv(settings: RunSettings): ShardEnv {
  const registry = buildHandlerRegistry();
  const env: ShardEnv = {
    pool: new DeckPool(settings.mixConfig.generation0),
    vocab: vocabularyForIds(settings.vocabulary),
    registry,
  };
  // Later generations (D6): the champion planner plays the share of tables that ask for it, with a REDUCED
  // budget (one library order, a smaller work budget) so a game does not take a minute per seat.
  if (settings.plannerShare > 0) {
    if (!settings.plannerModel) throw new Error("plannerShare is above 0 but the run names no planner model");
    const model = loadModelFile(settings.plannerModel);
    env.planner = selfplayPlanner(registry, model, settings.plannerOpponents ?? "passive");
  }
  // The league (docs/value-network-design.md §13): value search with the generator (the "Learned" bot), and value
  // search with one of the older models, picked by the seat's seed.
  if (settings.league) {
    if (!settings.plannerModel) throw new Error("a league run needs the generator (plannerModel)");
    const generatorModel = loadModelFile(settings.plannerModel);
    const old = settings.league.oldModels.map((f) => loadModelFile(f));
    if (old.length === 0) throw new Error("a league run needs at least one older model");
    env.league = {
      [SEARCH_KIND]: (seed) => leagueSearch(registry, generatorModel, seed),
      [OLD_SEARCH_KIND]: (seed) => leagueSearch(registry, old[(seed >>> 0) % old.length]!, seed),
    };
  }
  // Every kept sample carries the generator's estimate (siec-wartosci-v3, D3), heuristic tables too.
  if (settings.generator) {
    const generator = loadModelFile(settings.generator.file);
    const ids = generator.vocab.ids;
    if (ids.length !== settings.vocabulary.length || ids.some((id, i) => id !== settings.vocabulary[i])) {
      throw new Error(`the generator ${settings.generator.file} indexes a different card vocabulary than the run, so its estimates would read other cards`);
    }
    // The generator reads the version it was trained for; a version-2 generator needs the run to record version 2.
    env.estimate = (enc, enc2) => {
      if (generator.layout.version === 1) return generator.evaluateEncoded(enc).vp;
      if (!enc2) throw new Error("a version-2 generator needs a run that records version 2 (alsoEncoding2)");
      return generator.evaluateEncoded(enc2).vp;
    };
  }
  return env;
}

/** A league value-search seat: the bot the UI calls "Learned" (src/ui/botagent.ts), behind the safety layer. */
export function leagueSearch(registry: HandlerRegistry, model: ValueModel, seed: number): Agent {
  return new SafeAgent(new SearchAgent({ registry, seed, valueModel: model, replies: "model" }));
}

/** The planner's reduced self-play budget: simulated decisions per plan, and library orders (the bench and the table use 1,500 and 2). */
export const SELFPLAY_PLANNER_BUDGET = 400;
export const SELFPLAY_PLANNER_ORDERS = 1;
/** The reacting planner in self-play (openspec siec-wartosci-v2, V3.3): its budget and its successive halving. */
export const SELFPLAY_REACTIVE_BUDGET = 400;
export const SELFPLAY_PLANNER_HALVING = { k1: 1, k2: 3, keep: 2 } as const;

/** The self-play planner seat for a run: the one place its reduced settings are chosen. */
export function selfplayPlanner(registry: HandlerRegistry, model: ValueModel, opponents: "passive" | "reactive"): (seed: number) => Agent {
  return opponents === "passive"
    ? (seed) => makePlannerBot({ registry, model, seed, workBudget: SELFPLAY_PLANNER_BUDGET, orders: SELFPLAY_PLANNER_ORDERS, opponents: "passive" })
    : (seed) => makePlannerBot({ registry, model, seed, workBudget: SELFPLAY_REACTIVE_BUDGET, opponents: "reactive", halving: { ...SELFPLAY_PLANNER_HALVING } });
}

export interface Progress {
  step: "selfplay";
  gamesDone: number;
  gamesPlanned: number;
  shardsDone: number;
  shardsPlanned: number;
  /** Games per second in this invocation (0 until the first shard is in). */
  gamesPerSecond: number;
  etaSeconds: number | null;
  bytes: number;
  elapsedSeconds: number;
  workers: number;
}

export interface RunSummary {
  dir: string;
  games: number;
  samples: number;
  /** Games that ended at the turn cap. */
  unfinished: number;
  unfinishedShare: number;
  errors: number;
  turns: number;
  decisions: number;
  bytes: number;
  mixes: Record<string, number>;
  decks: Record<string, number>;
  kinds: Record<string, number>;
  exploration: { eligible: number; explored: number; share: number };
  unknownCards: number;
  shardsDone: number;
  shardsPlanned: number;
  /** Set when the run stopped before the end, and why. */
  stopped: { reason: string; needBytes: number } | null;
  warnings: string[];
  workers: number;
  seconds: number;
  gamesPerSecond: number;
}

export interface RunOptions {
  dir: string;
  settings: RunSettings;
  /** Worker processes; 0 plays in this process. */
  workers: number;
  disk?: DiskPolicy;
  /** Replaces the real free-space reading (tests). */
  freeBytesFn?: (dir: string) => number;
  /** Stop cleanly after this many shards written by THIS invocation (tests). */
  stopAfterShards?: number;
  /** Set `.stop = true` to stop cleanly after the shards in flight. */
  signal?: { stop: boolean };
  onProgress?: (p: Progress) => void;
  log?: (line: string) => void;
}

const SAME_RUN_KEYS: Array<keyof RunSettings> = ["format", "encoding", "alsoEncoding2", "recordPlans", "runSeed", "shardSize", "turnKeep", "quietKeep", "plannerShare", "plannerModel", "mixConfig", "vocabulary", "generator"];

/** A run directory is the same run when everything but the game count agrees. */
export function sameRun(a: RunSettings, b: RunSettings): string | null {
  for (const k of SAME_RUN_KEYS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return String(k);
  return null;
}

export const logicalProcessors = (): number => os.availableParallelism();

/** The worker count a request becomes: at most the processors, at most the shards still to play. */
export function effectiveWorkers(requested: number, todo: number): { workers: number; note: string | null } {
  const cap = logicalProcessors();
  if (requested > cap) return { workers: Math.min(cap, todo), note: `${requested} workers were asked for and the machine has ${cap} logical processors, so ${Math.min(cap, todo)} are used` };
  return { workers: Math.min(requested, todo), note: null };
}

function summarise(opts: RunOptions, metas: Map<number, ShardMeta>, stopped: RunSummary["stopped"], workers: number, seconds: number, newGames: number): RunSummary {
  const s: RunSummary = {
    dir: opts.dir, games: 0, samples: 0, unfinished: 0, unfinishedShare: 0, errors: 0, turns: 0, decisions: 0, bytes: 0,
    mixes: {}, decks: {}, kinds: {}, exploration: { eligible: 0, explored: 0, share: 0 }, unknownCards: 0,
    shardsDone: metas.size, shardsPlanned: shardCount(opts.settings), stopped, warnings: [], workers, seconds,
    gamesPerSecond: seconds > 0 ? newGames / seconds : 0,
  };
  const add = (into: Record<string, number>, from: Record<string, number>): void => {
    for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v;
  };
  for (const m of metas.values()) {
    s.games += m.games;
    s.samples += m.samples;
    s.unfinished += m.unfinished;
    s.errors += m.errors;
    s.turns += m.turns;
    s.decisions += m.decisions;
    s.bytes += m.bytes;
    s.unknownCards += m.unknownCards;
    s.exploration.eligible += m.exploration.eligible;
    s.exploration.explored += m.exploration.explored;
    add(s.mixes, m.mixes);
    add(s.decks, m.decks);
    add(s.kinds, m.kinds);
  }
  s.unfinishedShare = s.games > 0 ? s.unfinished / s.games : 0;
  s.exploration.share = s.exploration.eligible > 0 ? s.exploration.explored / s.exploration.eligible : 0;
  if (s.unfinishedShare > 0.05) s.warnings.push(`${(s.unfinishedShare * 100).toFixed(1)}% of the games ended at the turn cap (more than 5%): raise the cap or look at the tables`);
  if (s.errors > 0) s.warnings.push(`${s.errors} game(s) threw or broke an invariant: seeds and logs are in ${path.join(opts.dir, "errors")}`);
  return s;
}

/** Plan, play and write the shards of a run. Resumes what is already there. */
export async function runSelfPlay(opts: RunOptions): Promise<RunSummary> {
  const log = opts.log ?? (() => {});
  const disk = opts.disk ?? DEFAULT_DISK;
  const free = opts.freeBytesFn ?? realFree;
  const { dir, settings } = opts;
  mkdirSync(dir, { recursive: true });

  const runFile = path.join(dir, "run.json");
  if (existsSync(runFile)) {
    const before = JSON.parse(readFileSync(runFile, "utf-8")) as { settings: RunSettings };
    const differs = sameRun(before.settings, settings);
    if (differs) throw new Error(`${dir} holds a different run (its "${differs}" differs); use another run name or remove it`);
  }
  writeAtomic(runFile, JSON.stringify({ settings, created: new Date().toISOString() }, null, 1));

  const done = completeShards(dir);
  const planned = shardCount(settings);
  const todo: number[] = [];
  for (let n = 0; n < planned; n++) if (!done.has(n)) todo.push(n);

  // Plan the space before the first game, from what finished shards measured, else from the estimate.
  const measured = [...done.values()].reduce((a, m) => a + m.bytes, 0) / Math.max(1, [...done.values()].reduce((a, m) => a + m.games, 0));
  const perGame = Number.isFinite(measured) && measured > 0 ? measured : settings.mixConfig.bytesPerGameEstimate;
  const remainingGames = todo.reduce((a, n) => a + shardGames(settings, n).count, 0);
  const estimate = remainingGames * perGame;
  const used0 = dirBytes(dir);
  const start = mayWrite(estimate, used0 - 0, free(dir), disk);
  if (todo.length > 0 && !start.ok) {
    log(`not starting: ${start.reason}`);
    return summarise(opts, done, { reason: start.reason!, needBytes: estimate }, 0, 0, 0);
  }
  log(`${remainingGames} games to play in ${todo.length} shards, about ${gb(estimate)} of data (${done.size} shards were already complete)`);

  const wanted = effectiveWorkers(opts.workers, todo.length);
  if (wanted.note) log(wanted.note);
  const t0 = Date.now();
  let newGames = 0;
  let written = 0;
  let stopped: RunSummary["stopped"] = null;
  let next = 0;
  let bytes = used0;

  const progress = (): void => {
    const seconds = (Date.now() - t0) / 1000;
    const gamesDone = [...done.values()].reduce((a, m) => a + m.games, 0);
    const gps = seconds > 0 ? newGames / seconds : 0;
    opts.onProgress?.({
      step: "selfplay", gamesDone, gamesPlanned: settings.games, shardsDone: done.size, shardsPlanned: planned,
      gamesPerSecond: gps, etaSeconds: gps > 0 ? (settings.games - gamesDone) / gps : null, bytes, elapsedSeconds: seconds, workers: wanted.workers,
    });
  };

  /** The next shard to hand out, or null when none is left or the run must stop. */
  const takeShard = (): number | null => {
    if (stopped) return null;
    if (next >= todo.length) return null;
    if (opts.signal?.stop) {
      stopped = { reason: "stopped by request", needBytes: 0 };
      return null;
    }
    if (opts.stopAfterShards !== undefined && next >= opts.stopAfterShards) {
      stopped = { reason: `stopped after ${opts.stopAfterShards} shards (asked for)`, needBytes: 0 };
      return null;
    }
    const n = todo[next]!;
    const need = shardGames(settings, n).count * perGame;
    const verdict = mayWrite(need, bytes, free(dir), disk);
    if (!verdict.ok) {
      stopped = { reason: verdict.reason!, needBytes: need };
      log(`stopping after the shards in flight: ${verdict.reason}`);
      return null;
    }
    next++;
    return n;
  };

  const finished = (meta: ShardMeta): void => {
    done.set(meta.shard, meta);
    newGames += meta.games;
    written++;
    bytes += meta.bytes;
    progress();
  };

  if (todo.length > 0 && wanted.workers === 0) {
    const env = makeEnv(settings);
    for (let n = takeShard(); n !== null; n = takeShard()) {
      const r = playShard(settings, n, env);
      writeShard(dir, n, r);
      finished(r.meta);
    }
  } else if (todo.length > 0) {
    await new Promise<void>((resolve, reject) => {
      const children: ChildProcess[] = [];
      let alive = 0;
      let failed = false;
      const assign = (child: ChildProcess): void => {
        const n = takeShard();
        if (n === null) {
          child.send({ type: "exit" });
          return;
        }
        child.send({ type: "shard", shard: n });
      };
      for (let w = 0; w < wanted.workers; w++) {
        const child = fork(WORKER, [], { execArgv: ["--import", "tsx"], stdio: ["ignore", "inherit", "inherit", "ipc"] });
        children.push(child);
        alive++;
        child.on("message", (m: { type: string; meta?: ShardMeta; message?: string }) => {
          if (m.type === "ready") assign(child);
          else if (m.type === "done") {
            finished(m.meta!);
            assign(child);
          } else if (m.type === "error") {
            failed = true;
            for (const c of children) c.kill();
            reject(new Error(`a worker failed: ${m.message}`));
          }
        });
        child.on("exit", (code) => {
          alive--;
          if (failed) return;
          if (code !== 0 && code !== null) {
            failed = true;
            for (const c of children) c.kill();
            reject(new Error(`a worker exited with code ${code}`));
          } else if (alive === 0) resolve();
        });
        child.send({ type: "init", settings, dir });
      }
    });
  }

  const summary = summarise(opts, done, stopped, wanted.workers, (Date.now() - t0) / 1000, newGames);
  writeAtomic(runFile, JSON.stringify({ settings, created: new Date().toISOString(), summary }, null, 1));
  void written;
  return summary;
}

/** Remove a run's data. */
export function removeRun(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/** A readable end-of-run summary. */
export function formatSummary(s: RunSummary): string {
  const top = (m: Record<string, number>, n: number): string =>
    Object.entries(m).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([k, v]) => `${k} ${v}`).join(", ");
  const lines = [
    `self-play: ${s.games} games in ${s.shardsDone}/${s.shardsPlanned} shards, ${s.samples} samples, ${gb(s.bytes)} on disk`,
    `speed: ${s.gamesPerSecond.toFixed(2)} games/s with ${s.workers} worker(s) in ${s.seconds.toFixed(0)} s`,
    `ended at the turn cap: ${s.unfinished} games (${(s.unfinishedShare * 100).toFixed(1)}%)   engine errors: ${s.errors}`,
    `tables: ${Object.entries(s.mixes).map(([k, v]) => `${v} ${k}`).join(", ")}`,
    `bot kinds (seats): ${top(s.kinds, 10)}`,
    `decks (seats, ${Object.keys(s.decks).length} different): ${top(s.decks, 5)}, ...`,
    `exploration: ${s.exploration.explored} of ${s.exploration.eligible} decisions with a choice (${(s.exploration.share * 100).toFixed(1)}%)`,
  ];
  if (s.unknownCards > 0) lines.push(`cards outside the vocabulary: ${s.unknownCards} uses`);
  for (const w of s.warnings) lines.push(`WARNING: ${w}`);
  if (s.stopped) lines.push(`STOPPED: ${s.stopped.reason}${s.stopped.needBytes > 0 ? ` (needs ${gb(s.stopped.needBytes)})` : ""}`);
  return lines.join("\n");
}
