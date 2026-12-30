/**
 * THE GENERATION RUNNER (openspec siec-wartosci, D10, tasks 7.1 to 7.7).
 *
 * One generation, in order: self-play, training, export check, bench, report, promotion. Library first,
 * command second (`scripts/generation.mts`). Everything it knows between runs is in
 * `data/value/gen-N/state.json`, written after every step, so a run that is stopped (Ctrl+C, a closed
 * console, a full disk, a missing Python) starts again from the step and the point where it stopped:
 *
 *   - self-play resumes shard by shard (scripts/value/selfplay-run.ts) and is never repeated once finished;
 *   - training resumes from its last per-epoch checkpoint (scripts/train_value.py --checkpoint);
 *   - a bench that finished is kept in the state; only the ones that did not are played again.
 *
 * Layout (data/ is git-ignored; models/ and reports/ stay local, not committed, by the owner's rule):
 *   data/value/gen-N/{selfplay/, cache/, ckpt/, model.json, training.json, train-status.json, state.json}
 *   models/value/{champion.json, champion.meta.json, gen-N.json}      reports/value/{gen-N.md, live.html}
 *
 * Generation 1 is trained on the generation 0 table mix (heuristic bots); from generation 2 on, if a champion
 * exists, 70% of the tables are champion planners with the reduced self-play budget (config/value-mix.json).
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { traitsForVocabulary, type TraitBlock } from "../../src/ai/value/card-traits.ts";
import { engineTraitBlock, textTraitBlock } from "./extra-traits.ts";
import { ENCODING_VERSION } from "../../src/ai/value/encode.ts";
import { registryCardList } from "../../src/ai/value/registry-vocab.ts";
import { DEFAULT_DISK, GB, freeBytes, gb, type DiskPolicy } from "./disk.ts";
import type { GameRecord } from "../../src/ai/bench.ts";
import { benchSettings, promotionSet, runBench, scoreBench, type BenchResult, type BenchRunOptions, type BenchSettings } from "./bench-run.ts";
import { DEFAULT_LOOKS, decideSequential, looksOf, sequentialSummary, stopAfterLook, type LookRow, type LookStop } from "./sequential.ts";
import { loadModelFile } from "./model-file.ts";
import { checkParity, type ParityResult } from "./parity.ts";
import { decidePromotion, type PromotionDecision } from "./promotion.ts";
import { findPython, type PythonFound, type PythonMissing } from "./python.ts";
import { renderReport, liveBenchOf, type BenchOutcome, type TrainingReport } from "./report.ts";
import { duration, writeLive, type LiveStatus } from "./live.ts";
import { runSelfPlay, type Progress, type RunOptions, type RunSummary } from "./selfplay-run.ts";
import { newSettings } from "./shard.ts";
import { REPO_ROOT, loadMixConfig } from "./tables.ts";

export interface TrainArgs {
  python: PythonFound;
  data: string[];
  out: string;
  checkpoint: string;
  cache: string;
  status: string;
  report: string;
  epochs: number;
  floorGb: number;
  /** Card traits file for the data's vocabulary (siec-wartosci-v2, V4); absent: plain embeddings. */
  traits?: string;
  /** Games to leave out (siec-wartosci-v2, V0), when the file exists. */
  exclude?: string;
  /** TD(λ) targets (siec-wartosci-v3, D4); 1 = the final result. */
  lambda?: number;
  /** The encoding to train (docs/value-encoding-v2-design.md §2.1); absent: 1. */
  encoding?: 1 | 2;
  /** Also train the policy head on the runs' plan files (docs/policy-head-design.md §5 stage 2). */
  policy?: boolean;
  signal: { stop: boolean };
  /** Called with the training status file's contents whenever they change. */
  onStatus: (status: Record<string, unknown>) => void;
  log: (line: string) => void;
}
export type TrainOutcome = { stopped: true } | { stopped: false; report: TrainingReport };

/** The pieces a run is made of. The defaults are the real ones; a test hands in cheap stand-ins. */
export interface Steps {
  selfplay(o: RunOptions): Promise<RunSummary>;
  train(a: TrainArgs): Promise<TrainOutcome>;
  parity(py: PythonFound, model: string, runDir: string, work: string): ParityResult;
  bench(s: BenchSettings, r: BenchRunOptions): Promise<BenchResult>;
}

export const REAL_STEPS: Steps = { selfplay: runSelfPlay, train: runTraining, parity: (py, m, r, w) => checkParity(py, m, r, w), bench: runBench };

export interface GenerationOptions {
  generation: number;
  /** Where data/, models/ and reports/ live (default: this repository). */
  root?: string;
  games: number;
  shardSize?: number;
  seed?: number;
  /** Turn cap of a self-play game (default from config/value-mix.json). */
  maxTurns?: number;
  workers: number;
  benchWorkers?: number;
  epochs: number;
  /** Deals of every bench. At least `promotion minDeals` for a promotion. */
  deals: number;
  /** Also bench value search against Balanced (default: in generation 1 only, which the spec asks for). */
  searchBench?: boolean;
  benchMaxTurns?: number;
  /** Other self-play run folders to train on as well. */
  alsoTrainOn?: string[];
  /**
   * The replay buffer (siec-wartosci-v2, V2): from generation 2, the self-play folders of the previous
   * `replayWindow` generations are trained on too (default: all of them). `noReplay` switches it off.
   */
  replayWindow?: number;
  noReplay?: boolean;
  /** Self-play with the league mix (docs/value-network-design.md §13; config/value-mix.json `league`). Needs a generator. */
  league?: boolean;
  /** Train with the fixed card traits (siec-wartosci-v2, V4). Default true. */
  traits?: boolean;
  /** Table mix file (default config/value-mix.json); config/value-mix-v2.json adds the v2 deck sources. */
  mixFile?: string;
  /** Append the traits v2 blocks: engine effects and the text embedding (docs/value-encoding-v2-design.md §1). */
  traitsV2?: boolean;
  /** The sequential promotion bench (siec-wartosci-v3, D2): look size and maximum, in deals (default 200 and 1,000). */
  lookDeals?: number;
  maxDeals?: number;
  /** TD(λ) training targets (siec-wartosci-v3, D4); default 1, the final result. */
  lambda?: number;
  /** Self-play records every position in encodings 1 and 2 (docs/value-encoding-v2-design.md §2.1). */
  dualEncoding?: boolean;
  /** The encoding the new model is trained for (default 1); 2 records both and trains on runs that recorded 2. */
  encoding?: 1 | 2;
  /** Self-play also writes every planner decision (docs/policy-head-design.md §5 stage 1). */
  recordPlans?: boolean;
  disk?: DiskPolicy;
  freeBytesFn?: (dir: string) => number;
  signal?: { stop: boolean };
  log?: (line: string) => void;
  steps?: Partial<Steps>;
  /** Replaces the Python search (tests). */
  python?: PythonFound | PythonMissing;
  /** Start over: forget this generation's state and training checkpoint (self-play shards are kept, they are the same games). */
  restart?: boolean;
  now?: () => Date;
}

export type GenerationStatus = "done" | "stopped";
export interface GenerationResult {
  status: GenerationStatus;
  /** Why it stopped, in plain words (status "stopped"). */
  reason?: string;
  reportPath?: string;
  decision?: PromotionDecision;
  livePath: string;
}

type StepName = "selfplay" | "training" | "bench" | "done";
interface FrozenOptions {
  games: number;
  shardSize: number;
  seed: number;
  maxTurns: number | null;
  epochs: number;
  deals: number;
  benchMaxTurns: number;
  plannerShare: number;
  plannerModel: string | null;
  championGeneration: number | null;
  searchBench: boolean;
  /** siec-wartosci-v3; absent in states written before it (those are never benched sequentially). */
  lookDeals?: number;
  maxDeals?: number;
  lambda?: number;
  /** docs/value-encoding-v2-design.md §2.1; absent in states written before it (encoding 1, one encoding recorded). */
  dualEncoding?: boolean;
  encoding?: 1 | 2;
  recordPlans?: boolean;
  /** The league mix (§13); absent: the planner/generation 0 mix as before. */
  league?: { share: number; oldModels: string[] };
}

/** The generator a generation plays with: the frozen copy in its folder (siec-wartosci-v3, D1). */
export interface FrozenGenerator {
  generation: number | null;
  sha1: string;
  /** The copy, relative to the root. */
  file: string;
}
/** One finished look of the sequential promotion bench; its game records are in `file` (relative to the root). */
export interface SeqLook {
  look: number;
  firstDeal: number;
  deals: number;
  file: string;
  seconds: number;
  row: LookRow;
}
export interface GenerationState {
  version: 1;
  generation: number;
  startedAt: string;
  options: FrozenOptions;
  step: StepName;
  selfplay?: RunSummary;
  selfplayErrors?: Array<{ index: number; seed: number; message: string }>;
  training?: TrainingReport;
  parity?: ParityResult;
  benches: BenchOutcome[];
  /**
   * The self-play folders trained on besides this generation's own, relative to the root, frozen when the
   * generation's state is created so a resumed run trains on the same set (siec-wartosci-v2, V2). Absent
   * in states written before the replay buffer existed: those train on their own folder only.
   */
  trainData?: string[];
  /** The champion the benches are played against, fixed when the bench step first starts (null: none yet). */
  benchChampion?: { file: string; generation: number | null } | null;
  /** The promotion, once done: a rerun never promotes (or compares against the new champion) twice. */
  promotion?: { decision: PromotionDecision; previousChampion: string | null; newChampionFile: string | null; against: string; benchKey: string };
  /** The generator self-play used (siec-wartosci-v3, D1); null: no model yet. Absent in states written before v3. */
  generator?: FrozenGenerator | null;
  /** The sequential promotion bench, look by look (siec-wartosci-v3, D2). */
  seqBench?: { key: string; looks: SeqLook[]; stop: LookStop | null };
  /** The generator decision, made once (siec-wartosci-v3, D1). */
  /**
   * Decided once, saved BEFORE any file is written (siec-wartosci-v3, D1). `materialized` false: the files are still
   * to be written; `sha1` is the candidate's, so a rerun writes exactly the model that was decided on.
   */
  generatorDecision?: { becomesGenerator: boolean; reason: string; generatorFile: string | null; materialized?: boolean; sha1?: string };
  finishedAt?: string;
}

export interface Paths {
  genDir: string;
  selfplay: string;
  cache: string;
  ckpt: string;
  model: string;
  trainReport: string;
  trainStatus: string;
  state: string;
  modelsDir: string;
  champion: string;
  championMeta: string;
  generator: string;
  generatorMeta: string;
  /** This generation's frozen copy of its generator. */
  generatorCopy: string;
  seqBench: string;
  reportsDir: string;
  report: string;
  live: string;
}

export function pathsOf(root: string, generation: number): Paths {
  const genDir = path.join(root, "data", "value", `gen-${generation}`);
  const modelsDir = path.join(root, "models", "value");
  const reportsDir = path.join(root, "reports", "value");
  return {
    genDir,
    selfplay: path.join(genDir, "selfplay"),
    cache: path.join(genDir, "cache"),
    ckpt: path.join(genDir, "ckpt"),
    model: path.join(genDir, "model.json"),
    trainReport: path.join(genDir, "training.json"),
    trainStatus: path.join(genDir, "train-status.json"),
    state: path.join(genDir, "state.json"),
    modelsDir,
    champion: path.join(modelsDir, "champion.json"),
    championMeta: path.join(modelsDir, "champion.meta.json"),
    generator: path.join(modelsDir, "generator.json"),
    generatorMeta: path.join(modelsDir, "generator.meta.json"),
    generatorCopy: path.join(genDir, "generator.json"),
    seqBench: path.join(genDir, "seqbench"),
    reportsDir,
    report: path.join(reportsDir, `gen-${generation}.md`),
    live: path.join(reportsDir, "live.html"),
  };
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, file);
}
const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf-8")) as T;

/** How a model file is named in a policy (a path the bench workers can open). */
const policyPath = (file: string): string => file;

/** The champion of this tree, if there is a usable one. */
export function currentChampion(p: Paths): { file: string; generation: number | null } | null {
  if (!existsSync(p.champion)) return null;
  try {
    loadModelFile(p.champion);
  } catch {
    return null;
  }
  const generation = existsSync(p.championMeta) ? (readJson<{ generation?: number }>(p.championMeta).generation ?? null) : null;
  return { file: p.champion, generation };
}

export const sha1File = (file: string): string => createHash("sha1").update(readFileSync(file)).digest("hex");

/**
 * The generator of this tree (siec-wartosci-v3, D1): models/value/generator.json when there is a usable one,
 * else the champion, else null.
 */
/** Copy through a temporary file and a rename, so a reader never sees half a model. */
function copyAtomic(from: string, to: string): void {
  const tmp = `${to}.tmp-${process.pid}`;
  copyFileSync(from, tmp);
  renameSync(tmp, to);
}

export function currentGenerator(p: Paths): { file: string; generation: number | null } | null {
  if (existsSync(p.generator)) {
    try {
      loadModelFile(p.generator);
      const meta = existsSync(p.generatorMeta) ? readJson<{ generation?: number; sha1?: string }>(p.generatorMeta) : null;
      // A meta that names another file's SHA1 is stale: the generator's generation is then not known.
      const generation = meta && (meta.sha1 === undefined || meta.sha1 === sha1File(p.generator)) ? (meta.generation ?? null) : null;
      return { file: p.generator, generation };
    } catch {
      /* unusable: fall back to the champion */
    }
  }
  return currentChampion(p);
}

/** Estimate, before anything starts: the data the run will write, the training cache it needs, and whether both fit (task 7.7). */
export function estimateGeneration(games: number, bytesPerGame: number): { dataBytes: number; cacheBytes: number } {
  const dataBytes = games * bytesPerGame;
  // Measured: the packed training arrays are about six times the size of the compressed shards.
  return { dataBytes, cacheBytes: dataBytes * 6 };
}

export function preflight(games: number, bytesPerGame: number, free: number, disk: DiskPolicy): string | null {
  const e = estimateGeneration(games, bytesPerGame);
  if (e.dataBytes > disk.budgetBytes) return `the self-play data is estimated at ${gb(e.dataBytes)} for ${games} games, over the data budget of ${gb(disk.budgetBytes)}; play fewer games or raise --budget-gb`;
  const need = e.dataBytes + e.cacheBytes;
  if (free - need < disk.floorBytes) return `${gb(free)} are free on the drive and this generation needs about ${gb(need)} (data ${gb(e.dataBytes)} plus training cache ${gb(e.cacheBytes)}) while ${gb(disk.floorBytes)} must stay free; free at least ${gb(need + disk.floorBytes - free)} more`;
  return null;
}

// ---------------------------------------------------------------------------
// training: a Python child process
// ---------------------------------------------------------------------------

export function runTraining(a: TrainArgs): Promise<TrainOutcome> {
  return new Promise((resolve, reject) => {
    mkdirSync(path.dirname(a.out), { recursive: true });
    const args = [
      ...a.python.args, path.join(REPO_ROOT, "scripts", "train_value.py"), "train",
      "--data", ...a.data, "--out", a.out, "--checkpoint", a.checkpoint, "--cache", a.cache, "--status", a.status,
      "--report", a.report, "--epochs", String(a.epochs), "--floor-gb", String(a.floorGb), "--drop-cache",
      ...(a.traits ? ["--traits", a.traits] : []),
      ...(a.exclude ? ["--exclude", a.exclude] : []),
      ...(a.lambda !== undefined && a.lambda !== 1 ? ["--lambda", String(a.lambda)] : []),
      ...(a.encoding === 2 ? ["--encoding", "2"] : []),
      ...(a.policy ? ["--policy"] : []),
    ];
    const child = spawn(a.python.command, args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" } });
    let tail: string[] = [];
    const onText = (chunk: Buffer): void => {
      for (const line of chunk.toString("utf-8").split(/\r?\n/)) {
        if (line.trim() === "") continue;
        tail = [...tail.slice(-12), line];
        if (line.startsWith("model written to")) wroteModel = true;
        a.log(`  training: ${line}`);
      }
    };
    child.stdout.on("data", onText);
    child.stderr.on("data", onText);
    let stopped = false;
    let wroteModel = false;
    let last = "";
    const timer = setInterval(() => {
      if (a.signal.stop && !stopped) {
        stopped = true;
        child.kill();
      }
      try {
        const text = readFileSync(a.status, "utf-8");
        if (text !== last) {
          last = text;
          a.onStatus(JSON.parse(text) as Record<string, unknown>);
        }
      } catch {
        /* not written yet, or caught mid-rename: the next tick reads it */
      }
    }, 2000);
    child.on("error", (e) => {
      clearInterval(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearInterval(timer);
      if (stopped) return resolve({ stopped: true });
      // A crash while Python shuts down after the model was written and the report saved is not a failed run.
      if (code !== 0 && !(wroteModel && existsSync(a.report))) return reject(new Error(`training failed (exit ${code}): ${tail.slice(-4).join(" | ")}`));
      try {
        resolve({ stopped: false, report: readJson<TrainingReport>(a.report) });
      } catch (e) {
        reject(new Error(`training finished but its report could not be read: ${e instanceof Error ? e.message : String(e)}`));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// the replay buffer (openspec siec-wartosci-v2, V2)
// ---------------------------------------------------------------------------

/** A self-play folder's settings, or null when it has none or no complete shard. */
function runSettingsOf(dir: string): { encoding: number; alsoEncoding2?: boolean; vocabulary: number[] } | null {
  const file = path.join(dir, "run.json");
  if (!existsSync(file)) return null;
  try {
    const settings = (JSON.parse(readFileSync(file, "utf-8")) as { settings: { encoding: number; alsoEncoding2?: boolean; vocabulary: number[] } }).settings;
    const hasShard = readdirSync(dir).some((f) => /^shard-\d+\.meta\.json$/.test(f));
    return hasShard ? settings : null;
  } catch {
    return null;
  }
}

/**
 * The earlier generations' self-play folders a generation trains on, newest first, relative to `root`:
 * `data/value/gen-k/selfplay` for k = generation-1 down to 0, at most `window` of them, keeping only folders
 * with complete shards whose encoding and card vocabulary are the ones this code writes. Each folder that is
 * left out is named in `skipped` with the reason.
 */
export function replayFolders(root: string, generation: number, window: number | null, vocabulary: readonly number[], encoding: 1 | 2 = 1): { folders: string[]; skipped: string[] } {
  const folders: string[] = [];
  const skipped: string[] = [];
  for (let k = generation - 1; k >= 0 && (window === null || folders.length < window); k--) {
    const dir = path.join(root, "data", "value", `gen-${k}`, "selfplay");
    if (!existsSync(dir)) continue;
    const rel = path.relative(root, dir).replace(/\\/g, "/");
    const settings = runSettingsOf(dir);
    if (!settings) skipped.push(`${rel}: no complete shard`);
    else if (settings.encoding !== ENCODING_VERSION) skipped.push(`${rel}: encoding ${settings.encoding}, this code reads ${ENCODING_VERSION}`);
    // Encoding 2 is stored beside 1 only by runs that recorded both (docs/value-encoding-v2-design.md §2.1).
    else if (encoding === 2 && settings.alsoEncoding2 !== true) skipped.push(`${rel}: did not record encoding 2`);
    else if (settings.vocabulary.length !== vocabulary.length || settings.vocabulary.some((id, i) => id !== vocabulary[i])) skipped.push(`${rel}: a different card vocabulary`);
    else folders.push(rel);
  }
  return { folders, skipped };
}

/**
 * The card vocabulary a run indexes its samples by (docs/value-network-design.md §2.4.1): the frozen
 * generator's when there is one, else the whole registry's. Holding the generator's keeps the earlier
 * generations' self-play readable after cards join the pool; a card added since goes through UNKNOWN.
 */
export function runVocabulary(generatorFile: string | null): number[] {
  if (generatorFile) return [...loadModelFile(generatorFile).vocab.ids];
  return registryCardList().map((c) => c.id);
}

/** The default file of games left out of training (siec-wartosci-v2, V0). */
export function excludedGamesFile(root: string): string {
  return path.join(root, "data", "value", "excluded-games.json");
}

// ---------------------------------------------------------------------------
// the runner
// ---------------------------------------------------------------------------

/** How a model file is named in run settings: relative to the repository when it is inside it. */
function runFileName(file: string): string {
  const rel = path.relative(REPO_ROOT, file);
  return rel.startsWith("..") || path.isAbsolute(rel) ? file : rel;
}

/** The frozen options. `plannerFile` is the generator copy self-play plays with (null: none, or a resume that only compares). */
/** TD(λ) targets of a new generation: 0.7 beat 1 (the final result) on generation 4's data (siec-wartosci-v3, D5; docs/value-network-design.md §12). */
export const DEFAULT_LAMBDA = 0.7;

function freeze(o: GenerationOptions, p: Paths, plannerFile: string | null): FrozenOptions {
  const mix = loadMixConfig(o.mixFile ? path.resolve(o.root ?? REPO_ROOT, o.mixFile) : undefined);
  const champion = o.generation >= 2 ? currentChampion(p) : null;
  const looks = { lookDeals: o.lookDeals ?? DEFAULT_LOOKS.lookDeals, maxDeals: o.maxDeals ?? DEFAULT_LOOKS.maxDeals };
  return {
    games: o.games,
    shardSize: o.shardSize ?? 250,
    seed: o.seed ?? o.generation,
    maxTurns: o.maxTurns ?? null,
    epochs: o.epochs,
    deals: o.deals,
    benchMaxTurns: o.benchMaxTurns ?? 60,
    plannerShare: plannerFile ? mix.later.championPlanner : 0,
    plannerModel: plannerFile ? runFileName(plannerFile) : null,
    championGeneration: champion?.generation ?? null,
    searchBench: o.searchBench ?? o.generation === 1,
    ...looks,
    lambda: o.lambda ?? DEFAULT_LAMBDA,
    ...(o.dualEncoding === true || o.encoding === 2 ? { dualEncoding: true } : {}),
    ...(o.encoding === 2 ? { encoding: 2 as const } : {}),
    ...(o.recordPlans === true ? { recordPlans: true } : {}),
    ...(o.league ? { league: leagueOf(mix, plannerFile !== null || o.generation >= 2) } : {}),
  };
}

/** The frozen league of a run that asks for one (§13): the share and the older models from the mix config. */
function leagueOf(mix: ReturnType<typeof loadMixConfig>, hasGenerator: boolean): { share: number; oldModels: string[] } {
  if (!hasGenerator) throw new Error("--league needs a generator (generation 2 or later)");
  if (!mix.league) throw new Error("--league: config/value-mix.json has no league section");
  for (const f of mix.league.oldModels) loadModelFile(f); // refused here, before hours of self-play
  return { share: mix.league.share, oldModels: [...mix.league.oldModels] };
}

export async function runGeneration(o: GenerationOptions): Promise<GenerationResult> {
  const root = o.root ?? REPO_ROOT;
  const p = pathsOf(root, o.generation);
  // Checked before anything is played or frozen: a bad λ found by the trainer would cost a whole self-play.
  if (o.lambda !== undefined && !(Number.isFinite(o.lambda) && o.lambda >= 0 && o.lambda <= 1)) {
    throw new Error(`--lambda must be a number from 0 to 1, got ${String(o.lambda)}`);
  }
  const steps: Steps = { ...REAL_STEPS, ...o.steps };
  const log = o.log ?? ((): void => undefined);
  const disk = o.disk ?? DEFAULT_DISK;
  const signal = o.signal ?? { stop: false };
  const now = o.now ?? ((): Date => new Date());
  const stamp = (): string => now().toISOString();

  if (o.restart) {
    rmSync(p.state, { force: true });
    rmSync(p.ckpt, { recursive: true, force: true });
  }
  const set = promotionSet();
  let state: GenerationState;
  if (existsSync(p.state)) {
    state = readJson<GenerationState>(p.state);
    const want = freeze(o, p, null);
    const had = state.options;
    // A resumed generation keeps its first settings (including which champion it plays against). Only
    // asking for a different game count, epochs or deals is a change the owner must make on purpose.
    for (const k of ["games", "epochs", "deals", "shardSize", "seed", "maxTurns", "benchMaxTurns", "lookDeals", "maxDeals", "lambda"] as const) {
      if (had[k] === undefined && (k === "lookDeals" || k === "maxDeals" || k === "lambda")) continue; // a state from before v3
      if (had[k] !== want[k]) throw new Error(`generation ${o.generation} was started with ${k} = ${String(had[k])} and is now asked for ${String(want[k])}; use the same settings to resume, or --restart to start it again`);
    }
    if (JSON.stringify(had.league ?? null) !== JSON.stringify(want.league ?? null)) {
      throw new Error(`generation ${o.generation} was started ${had.league ? "with" : "without"} --league; use the same settings to resume, or --restart to start it again`);
    }
    // The generator copy must be the one this generation started with (siec-wartosci-v3, D1).
    if (state.generator) {
      const copy = path.resolve(root, state.generator.file);
      const now = existsSync(copy) ? sha1File(copy) : "missing";
      if (now !== state.generator.sha1) throw new Error(`the generator copy ${copy} is not the one generation ${o.generation} started with (SHA1 ${state.generator.sha1}, now ${now}); put it back, or --restart to start the generation again`);
    }
    log(`resuming generation ${o.generation} at the "${state.step}" step`);
  } else {
    const looks = looksOf({ lookDeals: o.lookDeals ?? DEFAULT_LOOKS.lookDeals, maxDeals: o.maxDeals ?? DEFAULT_LOOKS.maxDeals }, set.minDeals);
    if ("problem" in looks) throw new Error(`the sequential promotion bench cannot use ${looks.problem}`);
    // The generator is frozen as a copy in this generation's folder, with its SHA1 (siec-wartosci-v3, D1).
    const source = o.generation >= 2 ? currentGenerator(p) : null;
    let generator: FrozenGenerator | null = null;
    if (source) {
      mkdirSync(p.genDir, { recursive: true });
      copyFileSync(source.file, p.generatorCopy);
      generator = { generation: source.generation, sha1: sha1File(p.generatorCopy), file: path.relative(root, p.generatorCopy).replace(/\\/g, "/") };
      log(`generator: ${source.generation !== null ? `generation ${source.generation}` : "a model of unknown generation"} (${source.file}), frozen as ${p.generatorCopy}`);
    }
    state = { version: 1, generation: o.generation, startedAt: stamp(), options: freeze(o, p, generator ? p.generatorCopy : null), step: "selfplay", benches: [], generator };
    if (o.generation >= 2 && o.noReplay !== true) {
      const replay = replayFolders(root, o.generation, o.replayWindow ?? null, runVocabulary(generator ? p.generatorCopy : null), o.encoding ?? 1);
      state.trainData = replay.folders;
      for (const why of replay.skipped) log(`replay buffer: left out ${why}`);
      log(`replay buffer: ${replay.folders.length ? replay.folders.join(", ") : "no earlier self-play folder"}`);
    } else {
      state.trainData = [];
    }
    mkdirSync(p.genDir, { recursive: true });
    writeJson(p.state, state);
  }
  const save = (): void => writeJson(p.state, state);
  const opts = state.options;

  const live: LiveStatus = { generation: o.generation, step: "starting", message: "Starting.", startedAt: state.startedAt, updatedAt: stamp(), benches: state.benches.map(liveBenchOf) };
  if (state.generator !== undefined) live.generatorPlayed = state.generator;
  const liveLooks = (): void => {
    if (state.seqBench && state.seqBench.looks.length > 0) live.looks = { title: state.seqBench.key === "vs-champion" ? "The new model against the current champion planner" : "The new model against the Balanced bot (there is no champion yet)", rows: state.seqBench.looks.map((l) => l.row) };
  };
  liveLooks();
  if (state.generatorDecision) live.generatorDecision = state.generatorDecision;
  let lastWrite = 0;
  const emit = (force = true): void => {
    const t = Date.now();
    if (!force && t - lastWrite < 2000) return;
    lastWrite = t;
    live.updatedAt = stamp();
    live.benches = state.benches.filter((b) => b.key === "vs-random" || b.key === "vs-balanced").map(liveBenchOf);
    writeLive(p.live, live);
  };
  const stopWith = (reason: string, message: string): GenerationResult => {
    live.step = "stopped";
    live.message = message;
    live.stoppedReason = reason;
    emit();
    log(`STOPPED: ${reason}`);
    return { status: "stopped", reason, livePath: p.live };
  };
  emit();

  // The Python check comes first: stopping now costs nothing, and a missing PyTorch found after eight hours of self-play would not.
  const py = o.python ?? findPython();
  if (!py.ok && state.step !== "done") {
    return stopWith(py.problem, "Python with PyTorch is missing, so nothing was started. The data (if any) is kept.");
  }

  // ----------------------------------------------------------------- self-play
  if (state.step === "selfplay") {
    const mix = loadMixConfig(o.mixFile ? path.resolve(root, o.mixFile) : undefined);
    const bad = preflight(opts.games, mix.bytesPerGameEstimate, (o.freeBytesFn ?? freeBytes)(root), disk);
    const resumed = existsSync(p.selfplay);
    if (bad && !resumed) return stopWith(bad, "Not enough disk space for this generation, so nothing was started.");
    live.step = "selfplay";
    live.message = `The bots are playing ${opts.games.toLocaleString("en-US")} games against each other (${opts.league ? `${Math.round(opts.league.share * 100)}% league tables: every seat its own bot, value search included` : opts.plannerShare > 0 ? `${Math.round(opts.plannerShare * 100)}% of the tables are generator planners` : "heuristic bots with different styles"}).`;
    emit();
    const settings = newSettings({
      runSeed: opts.seed,
      games: opts.games,
      shardSize: opts.shardSize,
      mixConfig: mix,
      vocabulary: runVocabulary(state.generator ? path.resolve(root, state.generator.file) : null),
      ...(opts.maxTurns !== null ? { maxTurns: opts.maxTurns } : {}),
      plannerShare: opts.plannerShare,
      plannerModel: opts.plannerModel,
      // The planners of a new run react (openspec siec-wartosci-v2, V3); runs written before kept no field.
      ...(opts.plannerShare > 0 ? { plannerOpponents: "reactive" as const } : {}),
      // Every kept sample carries the generator's estimate (siec-wartosci-v3, D3).
      ...(state.generator && opts.plannerModel ? { generator: { generation: state.generator.generation, sha1: state.generator.sha1, file: opts.plannerModel } } : {}),
      ...(opts.league ? { league: opts.league } : {}),
      ...(opts.dualEncoding === true ? { alsoEncoding2: true } : {}),
      ...(opts.recordPlans === true ? { recordPlans: true } : {}),
    });
    const summary = await steps.selfplay({
      dir: p.selfplay,
      settings,
      workers: o.workers,
      disk,
      signal,
      ...(o.freeBytesFn ? { freeBytesFn: o.freeBytesFn } : {}),
      log,
      onProgress: (g: Progress) => {
        live.selfplay = { gamesDone: g.gamesDone, gamesPlanned: g.gamesPlanned, gamesPerSecond: g.gamesPerSecond, etaSeconds: g.etaSeconds, bytes: g.bytes };
        emit(false);
      },
    });
    if (summary.stopped) {
      live.selfplay = { gamesDone: summary.games, gamesPlanned: opts.games, gamesPerSecond: summary.gamesPerSecond, etaSeconds: null, bytes: summary.bytes };
      return stopWith(summary.stopped.reason, `Self-play stopped after ${summary.games.toLocaleString("en-US")} games; everything written is kept. Start the same command again to carry on.`);
    }
    if (signal.stop && summary.shardsDone < summary.shardsPlanned) return stopWith("stopped on request", "Stopped on request; start the same command again to carry on.");
    state.selfplay = summary;
    state.selfplayErrors = (await import("./selfplay-run.ts")).listErrors(p.selfplay).map((e) => ({ index: e.index, seed: e.seed, message: e.message }));
    state.step = "training";
    save();
    log(`self-play done: ${summary.games} games, ${summary.samples} positions, ${gb(summary.bytes)}`);
  }

  // ------------------------------------------------------------------ training
  if (state.step === "training") {
    if (!py.ok) return stopWith(py.problem, "Python with PyTorch is missing.");
    live.step = "training";
    live.message = `The network is learning from the recorded games on ${py.device}.`;
    live.training = { phase: "starting", epoch: 0, epochs: opts.epochs, loss: null, valRmse: null, baselineRmse: null, device: py.device };
    emit();
    const trainData = [...new Set([p.selfplay, ...(state.trainData ?? []).map((d) => path.resolve(root, d)), ...(o.alsoTrainOn ?? []).map((d) => path.resolve(d))])];
    let traitsFile: string | undefined;
    const runJson = path.join(p.selfplay, "run.json");
    if (o.traits !== false && existsSync(runJson)) {
      const vocab = (JSON.parse(readFileSync(runJson, "utf-8")) as { settings: { vocabulary: number[] } }).settings.vocabulary;
      traitsFile = path.join(p.genDir, "card-traits.json");
      // Traits v2 (docs/value-encoding-v2-design.md §1): the engine block always, the text block when its file is here.
      const extra: TraitBlock[] = [];
      if (o.traitsV2) {
        extra.push(engineTraitBlock());
        const text = textTraitBlock(path.join(root, "data", "value", "card-text-embed-v1.json"));
        if (text) extra.push(text);
        else console.log("traits v2: no card-text-embed-v1.json, training without the text block");
      }
      writeJson(traitsFile, { format: extra.length > 0 ? "vtes-card-traits-v2" : "vtes-card-traits-v1", ...traitsForVocabulary(vocab, extra) });
    }
    const exclude = excludedGamesFile(root);
    const outcome = await steps.train({
      python: py,
      data: trainData,
      ...(traitsFile ? { traits: traitsFile } : {}),
      ...(existsSync(exclude) ? { exclude } : {}),
      ...(opts.lambda !== undefined ? { lambda: opts.lambda } : {}),
      ...(opts.encoding === 2 ? { encoding: 2 as const } : {}),
      // The policy head learns from this generation's own plan files (older runs recorded none).
      ...(opts.recordPlans === true ? { policy: true } : {}),
      out: p.model,
      checkpoint: p.ckpt,
      cache: p.cache,
      status: p.trainStatus,
      report: p.trainReport,
      epochs: opts.epochs,
      floorGb: disk.floorBytes / GB,
      signal,
      log,
      onStatus: (s) => {
        live.training = {
          phase: String(s.phase ?? "training"),
          epoch: Number(s.epoch ?? 0),
          epochs: Number(s.epochs ?? opts.epochs),
          loss: typeof s.loss === "number" ? s.loss : null,
          valRmse: typeof s.valRmse === "number" ? s.valRmse : null,
          baselineRmse: typeof s.baselineRmse === "number" ? s.baselineRmse : null,
          device: typeof s.device === "string" ? s.device : py.device,
        };
        emit(false);
      },
    });
    if (outcome.stopped) return stopWith("stopped on request during training", "Stopped during training; start the same command again and training carries on from its last saved round.");
    state.training = outcome.report;
    let lastLoss: number | null = null;
    try {
      const hist = (readJson<{ history?: Array<{ train_loss?: number }> }>(p.trainStatus).history ?? []).at(-1)?.train_loss;
      lastLoss = typeof hist === "number" ? hist : null;
    } catch {
      /* no status file: the loss simply is not shown */
    }
    live.training = { phase: "done", epoch: opts.epochs, epochs: opts.epochs, loss: lastLoss, valRmse: outcome.report.validationVpRmse, baselineRmse: outcome.report.baselineVpRmse, device: outcome.report.device };
    // Task 7.1: the file the TypeScript engine will load must answer like the network Python trained.
    live.message = "Checking that the exported model answers the same in TypeScript as in Python.";
    emit();
    state.parity = steps.parity(py, p.model, p.selfplay, p.genDir);
    rmSync(p.ckpt, { recursive: true, force: true });
    rmSync(p.cache, { recursive: true, force: true });
    state.step = "bench";
    save();
    log(`training done: validation error ${outcome.report.validationVpRmse.toFixed(3)} VP (guessing the mean: ${outcome.report.baselineVpRmse.toFixed(3)})`);
  }

  // --------------------------------------------------------------------- bench
  // The champion this generation is measured against: the one in place when the bench began (fixed in the state, so a rerun after a promotion does not meet itself).
  if (state.benchChampion === undefined) {
    state.benchChampion = currentChampion(p);
    save();
  }
  const champion = state.benchChampion;
  const candidate = `planner:${policyPath(p.model)},name=gen-${o.generation}`;
  const plan: Array<{ key: string; title: string; challenger: string; baseline: string; detect: boolean }> = [];
  if (champion) {
    plan.push({ key: "vs-champion", title: `the planner of generation ${o.generation} against the current champion planner`, challenger: candidate, baseline: `planner:${policyPath(champion.file)},name=champion`, detect: true });
  }
  plan.push({ key: "vs-balanced", title: "the planner against the Balanced bot (the heuristic)", challenger: candidate, baseline: "balanced", detect: !champion });
  plan.push({ key: "vs-random", title: "the planner against the random bot", challenger: candidate, baseline: "random", detect: false });
  if (opts.searchBench) plan.push({ key: "search-vs-balanced", title: "value search against the Balanced bot (the heuristic)", challenger: `value-search:${policyPath(p.model)}`, baseline: "balanced", detect: false });

  const promoKey = champion ? "vs-champion" : "vs-balanced";
  // The promotion bench is sequential in generations started with v3 (siec-wartosci-v3, D2); older states keep the fixed bench.
  const seqLooks = opts.lookDeals !== undefined && opts.maxDeals !== undefined ? opts.maxDeals / opts.lookDeals : null;

  if (state.step === "bench") {
    live.step = "bench";
    for (const item of plan) {
      if (state.benches.some((b) => b.key === item.key)) continue;
      if (signal.stop) return stopWith("stopped on request during the bench", "Stopped during the bench; the finished tests are kept.");
      live.message = `Testing the new model: ${item.title}.`;
      live.benchProgress = { name: item.title, done: 0, total: 1 };
      emit();
      const base = benchSettings({
        precons: set.precons,
        challenger: item.challenger,
        baseline: item.baseline,
        deals: opts.deals,
        seed: 1,
        maxTurns: opts.benchMaxTurns,
        detectBlunders: item.detect,
      });
      const progress = (name: string) => (done: number, total: number): void => {
        live.benchProgress = { name, done, total };
        emit(false);
      };

      if (item.key === promoKey && seqLooks !== null) {
        // Look by look; each look's games are kept in their own file, so a stop loses at most the look being played.
        const lookDeals = opts.lookDeals!;
        const sb = (state.seqBench ??= { key: item.key, looks: [], stop: null });
        const all: GameRecord[] = sb.looks.flatMap((l) => readJson<GameRecord[]>(path.resolve(root, l.file)));
        while (sb.stop === null) {
          if (signal.stop) return stopWith("stopped on request during the bench", "Stopped during the bench; the finished looks are kept, and the look that was being played starts again.");
          const k = sb.looks.length + 1;
          const firstDeal = (k - 1) * lookDeals;
          const name = `${item.title}, look ${k} of ${seqLooks} (deals ${firstDeal + 1} to ${firstDeal + lookDeals})`;
          live.message = `Testing the new model: ${name}.`;
          live.benchProgress = { name, done: 0, total: 1 };
          emit();
          const result = await steps.bench({ ...base, deals: lookDeals, firstDeal }, { workers: o.benchWorkers ?? o.workers, onProgress: progress(name) });
          const file = path.join(p.seqBench, `look-${k}.json`);
          writeJson(file, result.records);
          all.push(...result.records);
          const scored = scoreBench({ ...base, deals: k * lookDeals }, result.names, all);
          const { summary, row } = sequentialSummary(scored.overall, all, k, seqLooks);
          const stop = stopAfterLook(summary, k, seqLooks);
          sb.looks.push({ look: k, firstDeal, deals: lookDeals, file: path.relative(root, file).replace(/\\/g, "/"), seconds: result.seconds, row: { ...row, stop } });
          sb.stop = stop;
          liveLooks();
          log(`bench look ${k} of ${seqLooks}: ${item.title}: gap ${row.gap.toFixed(3)} VP, SE ${row.se.toFixed(3)}, boundary ${(row.boundary * row.se).toFixed(3)} VP${stop ? ` -> stop (${stop})` : ""}`);
          if (stop !== null) {
            state.benches.push({
              key: item.key, title: item.title, names: result.names, deals: k * lookDeals, precons: set.precons, overall: summary, perPrecon: scored.perPrecon,
              seconds: sb.looks.reduce((t, l) => t + l.seconds, 0), looks: sb.looks.map((l) => l.row), stop,
            });
          }
          save();
        }
        continue;
      }

      const result = await steps.bench(base, { workers: o.benchWorkers ?? o.workers, onProgress: progress(item.title) });
      state.benches.push({ key: item.key, title: item.title, names: result.names, deals: opts.deals, precons: set.precons, overall: result.overall, perPrecon: result.perPrecon, seconds: result.seconds });
      save();
      log(`bench done: ${item.title}: gap ${result.overall.difference.toFixed(3)} VP, margin ${result.overall.margin.toFixed(3)}`);
    }
    delete live.benchProgress;
    state.step = "done";
    save();
  }

  // ------------------------------------------------------------ promotion, report
  live.step = "report";
  live.message = "Writing the report.";
  emit();
  const promoBench = state.benches.find((b) => b.key === promoKey)!;
  const against = champion ? "the current champion planner" : "the Balanced bot (there is no champion yet)";
  const minPrecons = set.precons.length >= 3 ? 3 : set.precons.length;
  const sequential = promoBench.stop !== undefined
    ? decideSequential(promoBench.stop, promoBench.overall, promoBench.deals, promoBench.precons.length, set.minDeals, minPrecons, against, champion !== null)
    : null;
  const decision = state.promotion?.decision ?? sequential?.promotion ?? decidePromotion({ deals: promoBench.deals, precons: promoBench.precons.length, summary: promoBench.overall, minDeals: set.minDeals, minPrecons, against });
  let previousChampion: string | null = state.promotion?.previousChampion ?? null;
  let newChampionFile: string | null = state.promotion?.newChampionFile ?? null;
  if (decision.promote && !state.promotion) {
    mkdirSync(p.modelsDir, { recursive: true });
    if (champion) {
      // The champion being replaced is kept under its own generation number.
      const keep = path.join(p.modelsDir, champion.generation !== null ? `gen-${champion.generation}.json` : `gen-before-${o.generation}.json`);
      if (!existsSync(keep)) copyFileSync(champion.file, keep);
      previousChampion = path.relative(root, keep).replace(/\\/g, "/");
    }
    const numbered = path.join(p.modelsDir, `gen-${o.generation}.json`);
    copyFileSync(p.model, numbered);
    copyFileSync(p.model, p.champion);
    writeJson(p.championMeta, { generation: o.generation, promotedAt: stamp() });
    newChampionFile = path.relative(root, p.champion).replace(/\\/g, "/");
  }
  state.promotion = { decision, previousChampion, newChampionFile, against, benchKey: promoKey };
  save();
  // The generator decision, once (siec-wartosci-v3, D1). A generation benched before v3 never changes the generator.
  // The decision is saved first and the files written after, so a crash in between writes the same files on the
  // next run instead of deciding again.
  if (!state.generatorDecision) {
    if (!sequential) {
      state.generatorDecision = { becomesGenerator: false, reason: "benched before siec-wartosci-v3: the generator is left as it was", generatorFile: null };
    } else if (!sequential.generator) {
      state.generatorDecision = { becomesGenerator: false, reason: sequential.generatorReason, generatorFile: null };
    } else {
      state.generatorDecision = { becomesGenerator: true, reason: sequential.generatorReason, generatorFile: path.relative(root, p.generator).replace(/\\/g, "/"), materialized: false, sha1: sha1File(p.model) };
    }
    save();
  }
  const gd = state.generatorDecision;
  if (gd.becomesGenerator && gd.materialized === false) {
    const meta = existsSync(p.generatorMeta) ? readJson<{ generation?: number | null }>(p.generatorMeta) : null;
    const now = sha1File(p.model);
    if (meta && typeof meta.generation === "number" && meta.generation > o.generation) {
      // A later generation already put its own generator in place: an older decision must not overwrite it.
      log(`generator: generation ${meta.generation} is already the generator; generation ${o.generation}'s decision is not written over it`);
    } else if (gd.sha1 !== undefined && now !== gd.sha1) {
      throw new Error(`${p.model} is not the model generation ${o.generation} decided to make the generator (SHA1 ${gd.sha1}, now ${now}); put it back, or --restart`);
    } else {
      mkdirSync(p.modelsDir, { recursive: true });
      // data/ is not kept in git: a generator is always also kept under its number, as a promotion keeps a champion.
      // Written every time (atomically), so an older file left by an earlier run of this generation is replaced.
      copyAtomic(p.model, path.join(p.modelsDir, `gen-${o.generation}.json`));
      copyAtomic(p.model, p.generator);
      writeJson(p.generatorMeta, { generation: o.generation, sha1: now, since: stamp(), reason: gd.reason, benchKey: promoKey });
    }
    gd.materialized = true;
    save();
  }
  live.generatorDecision = gd;
  const settingsRows: Array<[string, string]> = [
    ["games of self-play", `${opts.games.toLocaleString("en-US")} (shards of ${opts.shardSize}, run seed ${opts.seed}${opts.maxTurns !== null ? `, turn cap ${opts.maxTurns}` : ""})`],
    ["generator", state.generator ? `generation ${state.generator.generation ?? "?"} (SHA1 ${state.generator.sha1.slice(0, 12)}), frozen as ${state.generator.file}` : state.generator === null ? "none yet (heuristic tables only)" : "the champion (generation benched before siec-wartosci-v3)"],
    ["table mix", opts.league ? `${Math.round(opts.league.share * 100)}% league tables (every seat its own bot: value search with the generator, the generator planner, value search with ${opts.league.oldModels.join(", ")}, heuristic styles); the rest as before` : opts.plannerShare > 0 ? `${Math.round(opts.plannerShare * 100)}% generator planners (reduced budget, reacting opponents), ${Math.round((1 - opts.plannerShare) * 100)}% generation 0 heuristic tables` : "generation 0: five different decks and bot styles per table, with 5% exploration"],
    ["training rounds", String(opts.epochs)],
    ["trained on", [path.relative(root, p.selfplay).replace(/\\/g, "/"), ...(state.trainData ?? []), ...(o.alsoTrainOn ?? [])].join(", ")],
    ["bench", seqLooks !== null
      ? `the promotion bench in looks of ${opts.lookDeals} deals up to ${opts.maxDeals} (O'Brien-Fleming boundaries, standard error per deal); the other benches ${opts.deals} deals; promotion set ${set.precons.join("; ")}, turn cap ${opts.benchMaxTurns}`
      : `${opts.deals} deals on the promotion set (${set.precons.join("; ")}), turn cap ${opts.benchMaxTurns}`],
    ["promotion needs", seqLooks !== null
      ? "a gap beyond the look's boundary, and blunders per seat-game not up beyond the margin; a candidate the bench does not reject (no errors, not worse, not futile, blunders not up) becomes the generator"
      : `at least ${set.minDeals} deals on 3 precons, a gap outside its margin, and blunders per seat-game not up beyond the margin`],
    ...(opts.lambda !== undefined ? [["training targets", opts.lambda === 1 ? "the final result (λ = 1)" : `TD(λ), λ = ${opts.lambda}`] as [string, string]] : []),
  ];
  const finished = state.finishedAt ?? stamp();
  state.finishedAt = finished;
  save();
  const text = renderReport({
    generation: o.generation,
    startedAt: state.startedAt,
    finishedAt: finished,
    settings: settingsRows,
    selfplay: state.selfplay!,
    selfplayErrors: state.selfplayErrors ?? [],
    training: state.training ?? null,
    benches: state.benches,
    promotion: { benchKey: promoKey, against, decision, previousChampion, newChampionFile, ...(state.generatorDecision ? { generator: state.generatorDecision } : {}) },
    parity: state.parity ?? null,
  });
  mkdirSync(p.reportsDir, { recursive: true });
  writeFileSync(p.report, text);
  live.step = "done";
  live.message = `Finished in ${duration((Date.parse(finished) - Date.parse(state.startedAt)) / 1000)}.`;
  live.decision = decision.reason;
  live.reportPath = p.report;
  emit();
  log(`report: ${p.report}`);
  return { status: "done", reportPath: p.report, decision, livePath: p.live };
}

