/**
 * THE MODEL TRIAL (openspec boty-2-liga, task 4.8; design D7b).
 *
 * Which language model plays VTES well enough to build on? Let it play whole
 * games on the same tables as Balanced and compare. A DEAL is a seed that
 * fixes five random published precons, the seating and every shuffle; the
 * reference plays it with Balanced in all five seats, then each model plays
 * the very same deal from the same seat (it rotates over the deals) with
 * Balanced in the other four, and makes EVERY choice of its seat.
 *
 * This file is the core the lab's worker and the command line share. It knows
 * neither the browser nor Node: the transport to the model, the storage of
 * the results and the clock are handed in.
 *
 *  - Several games of a model run at once. A game depends on nothing but its
 *    deal and the model's answers, so the results do not depend on how many.
 *  - A request that fails after its deadline STOPS the game, which is never
 *    scored. The seat's answers so far are kept, and a resume replays them
 *    with no request and goes on from the decision that failed. The game is
 *    deterministic, so it is the same game; if a stored answer no longer fits
 *    (the option is not offered), the stored part is dropped and the game
 *    starts again.
 *  - A game that needs more than `TRIAL_MAX_CHOICES` model choices is not
 *    finished by the model (it can loop) and is set aside with that reason.
 *  - After the first `TRIAL_CHECK_DEALS` deals a model that cannot be relied
 *    on is stopped; victory points never stop a model early.
 *  - Finished games are stored as they end, so a trial survives a rate limit,
 *    a reload or a cancel, and an extension plays only the missing deals.
 */

import trialTablesPool from "../../config/trial-tables.json" with { type: "json" };
import { runGameAsync } from "../ai/batch.ts";
import type { Agent, PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import { rngInt } from "../engine/rng.ts";
import type { GameState, SeatId } from "../engine/state.ts";
import { BlunderObserver } from "../ai/blunder-observer.ts";
import { DirectLlmAgent } from "../ai/direct-llm-agent.ts";
import { StrategistAgent } from "../ai/strategist-agent.ts";
import { HeuristicAgent } from "../ai/heuristic.ts";
import { LLM_ERROR_TEXT, llmFailure, type LlmChatRequest, type LlmTransport } from "../ai/llm-types.ts";
import { mergeUsage, type LlmUsageSnapshot } from "../ai/llm-usage.ts";
import { SafeAgent, drainSafetyNotices } from "../ai/safe-agent.ts";
import { buildGame, type GameSetup } from "./decks.ts";
import type { SavedGame } from "./history.ts";
import { isBotExcludedDeck, preconDeck, supportedPrecons } from "./deckimport.ts";
import { seatSeed } from "./settings.ts";
import { TRAINING_MAX_TURNS, TRAINING_REGISTRY, TRAINING_SEATS } from "./training-games.ts";
import { reliabilityProblems } from "./model-trial-report.ts";
import {
  TRIAL_CHECK_DEALS, TRIAL_DEADLINE_MS, TRIAL_MAX_CHOICES, TRIAL_PARALLEL,
  emptyStore, missingDeals, modelStore, parseStore, serializeStore,
  type TrialGame, type TrialModelStore, type TrialPartial, type TrialStorage, type TrialStore,
} from "./model-trial-store.ts";

// ---- deals ----------------------------------------------------------------

export interface TrialDeal {
  /** 0-based position in the trial. */
  index: number;
  /** Seeds the shuffles, the seating and the bots' tie-breaks. */
  seed: number;
  /** The seat under test: it rotates over the deals. */
  seat: SeatId;
  /** The five precons, in `TRAINING_SEATS` order. */
  precons: Array<{ set: string; name: string }>;
}

let preconPool: Array<{ set: string; name: string }> | null = null;
/**
 * The published precons a deal may draw: the playable ones, in a fixed order.
 * The tournament-winner lists in the same registry are not precons (a model
 * is measured on the decks the game ships, not on tuned tournament lists).
 */
export function trialPrecons(): Array<{ set: string; name: string }> {
  preconPool ??= supportedPrecons().filter((p) => p.playable && !p.set.startsWith("🏆") && !isBotExcludedDeck(p.set)).map((p) => ({ set: p.set, name: p.name }))
    .sort((a, b) => (a.set === b.set ? a.name.localeCompare(b.name) : a.set.localeCompare(b.set)));
  return preconPool;
}

/** A short fingerprint of the precon pool: a store of other deals is not this trial's. */
export function trialDealsVersion(): string {
  let h = 2166136261;
  for (const p of trialPrecons()) for (const ch of `${p.set}|${p.name};`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `${trialPrecons().length}-${(h >>> 0).toString(16)}`;
}

function mixSeed(seed: number, index: number): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul(index + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h | 0;
}

/** Deal number `index` of the trial with `seed`. The same two numbers give the same table anywhere. */
export function trialDeal(seed: number, index: number): TrialDeal {
  const pool = [...trialPrecons()];
  if (pool.length < TRAINING_SEATS.length) throw new Error("There are not enough playable precons to deal a table.");
  const dealSeed = mixSeed(seed, index);
  const rng = { rngState: dealSeed };
  const precons: TrialDeal["precons"] = [];
  for (let i = 0; i < TRAINING_SEATS.length; i++) precons.push(pool.splice(rngInt(rng, pool.length), 1)[0]!);
  return { index, seed: dealSeed, seat: TRAINING_SEATS[index % TRAINING_SEATS.length]!, precons };
}

// ---- rotating tables ---------------------------------------------------------

/** Deals on one rotating table: the seat under test sits in every place once. */
export const TABLE_DEALS = TRAINING_SEATS.length;
/** The decks the rotating tables are dealt from: `config/trial-tables.json`, or fixed tables a trial names
 *  (`setTrialTablePool`, e.g. config/trial-tables-archetypes.json — the command line reads the file). */
type DeckRef = { set: string; name: string };
let tablePool: { verified: DeckRef[]; next: DeckRef[]; tables?: DeckRef[][] } = trialTablesPool;
/** How many tables the listed precons make, no precon used twice. A live binding: `setTrialTablePool` updates it. */
export let MAX_TRIAL_TABLES = Math.floor((trialTablesPool.verified.length + trialTablesPool.next.length) / TABLE_DEALS);

/** Deal the rotating tables from FIXED tables of five decks each (any decks of the registry, the TWDA archetypes
 *  included) instead of the precon pool. Their results never mix with the precon tables' (the version differs). */
export function setTrialTablePool(tables: DeckRef[][]): void {
  if (tables.length === 0 || tables.some((t) => t.length !== TABLE_DEALS)) throw new Error(`Every fixed table needs exactly ${TABLE_DEALS} decks.`);
  tablePool = { verified: [], next: [], tables };
  MAX_TRIAL_TABLES = tables.length;
}

/**
 * Deal number `index` of a trial on ROTATING TABLES (`config/trial-tables.json`):
 * five deals in a row are one and the same table (decks, seating, shuffles),
 * and only the seat under test moves, so it plays every deck and every place
 * of that table. Tables share no precon: they are drawn from the verified
 * precons first, and when those run out, from the ones closest to verified.
 */
export function trialTableDeal(seed: number, index: number): TrialDeal {
  const table = Math.floor(index / TABLE_DEALS);
  if (table >= MAX_TRIAL_TABLES) throw new Error(`There are precons for ${MAX_TRIAL_TABLES} tables only.`);
  if (tablePool.tables) return { index, seed: mixSeed(seed, table), seat: TRAINING_SEATS[index % TABLE_DEALS]!, precons: [...tablePool.tables[table]!] };
  const rng = { rngState: mixSeed(seed, -1) };
  const verified = [...tablePool.verified], next = [...tablePool.next];
  let precons: TrialDeal["precons"] = [];
  for (let t = 0; t <= table; t++) {
    precons = [];
    while (precons.length < TABLE_DEALS && verified.length > 0) precons.push(verified.splice(rngInt(rng, verified.length), 1)[0]!);
    while (precons.length < TABLE_DEALS) precons.push(next.shift()!);
  }
  return { index, seed: mixSeed(seed, table), seat: TRAINING_SEATS[index % TABLE_DEALS]!, precons };
}

/** The fingerprint of the rotating tables' pool: their results never mix with the random deals'. */
export function trialTablesVersion(): string {
  let h = 2166136261;
  const fixed = tablePool.tables ? [{ set: "fixed", name: "" }, ...tablePool.tables.flat()] : [];
  for (const p of [...fixed, ...tablePool.verified, { set: "", name: "" }, ...tablePool.next]) for (const ch of `${p.set}|${p.name};`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `tables-${(h >>> 0).toString(16)}`;
}

/** The setup of a deal: its five precons in `TRAINING_SEATS` order, its seed, the trial's turn cap. */
export function trialDealSetup(deal: TrialDeal): GameSetup {
  const decks = deal.precons.map((p, i) => {
    const deck = preconDeck(p.set, p.name, TRAINING_SEATS[i]!);
    if (!deck) throw new Error(`The precon ${p.name} is unavailable.`);
    return deck;
  });
  return { decks, seed: deal.seed, maxTurns: TRAINING_MAX_TURNS, randomSeating: true };
}

/** The starting state of a deal: full decks, turn one, the seating and shuffles from its seed. */
export function trialDealState(deal: TrialDeal): GameState {
  return buildGame(trialDealSetup(deal));
}

// ---- playing a trial deal yourself ---------------------------------------------

/** The trial the owner can replay by hand (Profile > Saved games): the rotating tables, seed 7, 2 tables. */
export const PLAY_TRIAL_SEED = 7;
export const PLAY_TRIAL_DEALS = 2 * TABLE_DEALS;

/** What the player of deal `index` sits with: the precon in the seat under test. */
export function trialDealDeck(deal: TrialDeal): { set: string; name: string } {
  return deal.precons[TRAINING_SEATS.indexOf(deal.seat)]!;
}

/**
 * Deal `index` of the rotating tables as a game that has not started, for a HUMAN in the seat under test:
 * the same decks, seating and shuffles the models played (`trialDealState`), the four other seats bots with the
 * Learned style (value search, `models/value/search.json`). Loaded the way a save is, so nothing new is needed
 * to seat the bots.
 */
export function trialDealGame(seed: number, index: number): SavedGame {
  const deal = trialTableDeal(seed, index);
  const bots = TRAINING_SEATS.filter((s) => s !== deal.seat);
  return {
    version: 1,
    setup: trialDealSetup(deal),
    commands: [],
    botSeats: [...bots],
    botPlaystyles: Object.fromEntries(bots.map((s) => [s, "learned"])),
  };
}

// ---- configuration, dependencies, events -----------------------------------

export interface TrialConfig {
  /** Model names at the provider, in the order they are played. */
  models: string[];
  /** Deals to play, 100 by default. */
  deals: number;
  /** Play rotating tables (`trialTableDeal`) instead of a new random table per deal. */
  tables?: boolean;
  seed: number;
  /** Games of a model played at once. Results do not depend on it. */
  parallel?: number;
  /** One request's own overall deadline, in ms. */
  deadlineMs?: number;
  /** The model under test gets computed option facts and the short strategy. */
  hints?: boolean;
  /** A named engine that plans each round for the model under test (`StrategistAgent`). */
  strategist?: string;
  /** Test hooks. */
  maxChoices?: number;
  checkDeals?: number;
}

/** What a transport factory is told about the game it serves (a test's stub reads `current`). */
export interface TrialGameContext {
  model: string;
  deal: number;
  seat: SeatId;
  seed: number;
  /** The decision the seat is being asked, as the bot was given it. */
  current(): { dp: DecisionPoint; options: LegalOption[]; view: PlayerView } | null;
}

export type TrialEvent =
  | { type: "phase"; phase: "reference" | "model"; model: string; missing: number }
  | {
    type: "game"; model: string; deal: number;
    outcome: "done" | "failed" | "cancelled" | "over-cap" | "error";
    reason?: string;
    /** Games of this model settled in this run and still to play. */
    finished: number; total: number; failed: number;
    meanAnswerMs: number | null; etaMs: number | null;
  }
  | { type: "replay-dropped"; model: string; deal: number }
  | { type: "stopped"; model: string; reason: string };

export interface TrialDeps {
  /** One transport per game. One CLIENT must stand behind all of them, so pacing holds across games. */
  transport: (ctx: TrialGameContext) => LlmTransport;
  storage: TrialStorage;
  now?: () => number;
  signal?: AbortSignal;
  onEvent?: (event: TrialEvent) => void;
  /** Test hook: the live state of every game as it starts. */
  onGameStart?: (info: { model: string | null; deal: number; state: GameState }) => void;
  /**
   * The four other seats, by seed. Default: plain Balanced behind the safety layer. A trial against other
   * opponents (our learned bots, scripts/agent-trial.mts) keeps its results in a folder of its own.
   */
  opponent?: (seed: number) => Agent;
}

export interface TrialRunResult {
  store: TrialStore;
  cancelled: boolean;
}

// ---- one game ---------------------------------------------------------------

/** The answers a game replays, and the ones it has given. */
interface Replay {
  stored: string[];
  at: number;
  answers: string[];
  mismatch: boolean;
}

const idsOf = (request: LlmChatRequest): string[] => {
  const ids = (request.schema.schema as { properties?: { id?: { enum?: unknown } } }).properties?.id?.enum;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
};

/**
 * Keeps every answer the model gives, and answers from the stored ones first
 * with no request. A stored answer that is not offered now is a mismatch.
 */
function recordingTransport(base: LlmTransport, replay: Replay, onReal: () => void): LlmTransport {
  return async (request, signal) => {
    const ids = idsOf(request);
    if (replay.at < replay.stored.length) {
      const id = replay.stored[replay.at++]!;
      if (!ids.includes(id)) {
        replay.mismatch = true;
        return llmFailure("invalid_answer", request.model ?? "");
      }
      replay.answers.push(id);
      // No attempts: a replayed answer is not a request, and the counters of the first run stand.
      return { ok: true, value: { id }, model: request.model ?? "", latencyMs: 0, attempts: [] };
    }
    const result = await base(request, signal);
    if (result.ok) {
      const id = (result.value as { id?: unknown } | null)?.id;
      if (typeof id === "string" && ids.includes(id)) {
        replay.answers.push(id);
        onReal();
      }
    }
    return result;
  };
}

type Stop = { kind: "failed" | "cancelled" | "over-cap" | "mismatch" | "error"; reason: string };

/**
 * The seat under test: the safety layer around Balanced or the direct bot,
 * counting the choices the safety layer replaced, and STOPPING the game when
 * the model gave no usable answer. runGameAsync would play Balanced for that
 * decision and go on; a trial never scores such a game.
 */
class TrialSeat implements Agent {
  stop: Stop | null = null;
  replaced = 0;
  private now: { dp: DecisionPoint; options: LegalOption[]; view: PlayerView } | null = null;

  constructor(
    readonly safe: SafeAgent,
    private readonly direct: DirectLlmAgent | null,
    private readonly cap: number,
    private readonly replay: Replay | null,
  ) {
    if (direct) this.decideAsync = (dp, options, view, signal, masked) => this.ask(dp, options, view, signal, masked);
  }

  decideAsync?: (dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState) => Promise<string>;

  /** What `runGameAsync` reads to tell a fallback from an answer. */
  get fallbacks(): number { return this.safe.fallbacks ?? 0; }
  get asyncAlways(): boolean { return false; }
  current(): { dp: DecisionPoint; options: LegalOption[]; view: PlayerView } | null { return this.now; }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    if (this.stop) throw new Error("The game was stopped.");
    const id = this.safe.decide(dp, options, view, masked);
    this.replaced += drainSafetyNotices(this.safe).length;
    return id;
  }

  private async ask(dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState): Promise<string> {
    if (this.stop) throw new Error("The game was stopped.");
    if (this.direct && options.length > 1 && this.direct.requests >= this.cap) {
      this.stop = { kind: "over-cap", reason: `The model needed more than ${this.cap} choices in one game.` };
      throw new Error("The game was stopped.");
    }
    this.now = { dp, options, view };
    let id: string;
    try {
      id = await this.safe.decideAsync!(dp, options, view, signal, masked);
    } catch (error) {
      // Whatever went wrong, the game stops: the decision must never fall to Balanced unseen.
      this.stop ??= signal.aborted ? { kind: "cancelled", reason: "" } : { kind: "failed", reason: "The decision could not be made." };
      throw error;
    }
    this.replaced += drainSafetyNotices(this.safe).length;
    if (this.direct && this.direct.fallbacks > 0) {
      this.stop = this.replay?.mismatch
        ? { kind: "mismatch", reason: "A stored answer is no longer offered." }
        : { kind: "failed", reason: this.direct.lastError || LLM_ERROR_TEXT.provider_error };
      throw new Error("The game was stopped.");
    }
    return id;
  }
}

/** What one run of a game came to. */
type Once =
  | { kind: "game"; game: TrialGame }
  | { kind: "partial"; partial: TrialPartial }
  | { kind: "mismatch" };

interface PlayInput {
  deal: TrialDeal;
  /** The model, or null for the Balanced reference. */
  model: string | null;
  replay: string[];
  config: Required<Pick<TrialConfig, "deadlineMs" | "maxChoices">> & Pick<TrialConfig, "hints" | "strategist">;
  deps: TrialDeps;
  signal: AbortSignal | undefined;
  /** The model gave another answer for real (not a replay). */
  onAnswers?: (answers: string[], usage: LlmUsageSnapshot) => void;
}

async function playOnce(input: PlayInput): Promise<Once> {
  const { deal, model, deps } = input;
  const now = deps.now ?? Date.now;
  const started = now();
  const seat = deal.seat;
  const state = trialDealState(deal);
  deps.onGameStart?.({ model, deal: deal.index, state });

  const replay: Replay | null = model === null ? null : { stored: input.replay, at: 0, answers: [], mismatch: false };
  let direct: DirectLlmAgent | null = null;
  let candidate: Agent;
  let trialSeat: TrialSeat | null = null;
  if (model === null) candidate = new HeuristicAgent({ seed: deal.seed ^ seatSeed(seat) });
  else {
    const ctx: TrialGameContext = { model, deal: deal.index, seat, seed: deal.seed, current: () => trialSeat?.current() ?? null };
    const base = deps.transport(ctx);
    const transport = recordingTransport(base, replay!, () => {
      if (replay!.answers.length % 5 === 0) input.onAnswers?.([...replay!.answers], direct?.usage.snapshot() ?? []);
    });
    direct = new DirectLlmAgent({
      transport, model, seed: deal.seed ^ seatSeed(seat), seat,
      timeoutMs: input.config.deadlineMs, patient: true,
      ...(input.config.hints ? { hints: true } : {}),
    });
    // Plans are not decisions: they pass the recording by, and a resumed game asks for them again.
    candidate = input.config.strategist === undefined ? direct : new StrategistAgent({
      transport: (request, signal) => base({ ...request, timeoutMs: input.config.deadlineMs, patient: true, noBackup: true }, signal),
      engine: input.config.strategist, tactician: direct, usage: direct.usage,
    });
  }
  const seatAgent = new TrialSeat(new SafeAgent(candidate), direct, input.config.maxChoices, replay);
  trialSeat = seatAgent;

  const agents: Record<SeatId, Agent> = {};
  for (const s of TRAINING_SEATS) agents[s] = s === seat ? seatAgent : deps.opponent ? deps.opponent(deal.seed ^ seatSeed(s)) : new SafeAgent(new HeuristicAgent({ seed: deal.seed ^ seatSeed(s) }));

  const observer = new BlunderObserver({ registry: TRAINING_REGISTRY });
  const result = await runGameAsync(deal.seed, state, agents, TRAINING_REGISTRY, 20000, observer, { seed: deal.seed, setup: null }, input.signal);
  const usage = direct?.usage.snapshot() ?? [];
  const base = { deal: deal.index, seat, asked: direct?.requests ?? 0, usage, ...(replay ? { answers: [...replay.answers] } : {}), wallMs: now() - started };
  const stop = seatAgent.stop;

  if (result.error === undefined && !stop) {
    if (result.observerError !== undefined) return { kind: "game", game: { ...base, status: "error", reason: "The blunder detectors failed on this game, so its counts are incomplete." } };
    const mine = observer.hits.filter((h) => h.seat === seat && !h.fallback);
    return {
      kind: "game",
      game: {
        ...base, status: "done", vp: result.victoryPoints[seat] ?? 0, win: result.winner === seat, ousted: result.ousted.includes(seat),
        choices: observer.counts.get(seat)?.choices ?? 0, replaced: seatAgent.replaced,
        blunders: mine.filter((h) => h.severity === "blunder").length, suspicious: mine.filter((h) => h.severity === "suspicious").length,
      },
    };
  }
  if (stop?.kind === "mismatch") return { kind: "mismatch" };
  if (stop?.kind === "over-cap") return { kind: "game", game: { ...base, status: "over-cap", reason: stop.reason } };
  if (stop?.kind === "failed") return { kind: "partial", partial: { state: "failed", reason: stop.reason, answers: replay?.answers ?? [], usage } };
  if (stop?.kind === "cancelled" || input.signal?.aborted) return { kind: "partial", partial: { state: "cancelled", answers: replay?.answers ?? [], usage } };
  return { kind: "game", game: { ...base, status: "error", reason: `The game ended on an engine error: ${(result.error ?? "").slice(0, 160)}` } };
}

// The estimate is pure data and lives with the store, so the lab's page can read it without the engine.
export { estimateFromStore, estimateRun, missingDeals, type TrialEstimate } from "./model-trial-store.ts";

// ---- the run ----------------------------------------------------------------

/** Writes the store one save at a time, whole each time. */
class Saver {
  private chain: Promise<void> = Promise.resolve();
  constructor(private readonly store: TrialStore, private readonly storage: TrialStorage) {}
  save(): void {
    const text = serializeStore(this.store);
    this.chain = this.chain.then(() => this.storage.save(text));
  }
  done(): Promise<void> { return this.chain; }
}

async function pool(items: number[], parallel: number, stopped: () => boolean, run: (item: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (!stopped()) {
      const item = items[next++];
      if (item === undefined) return;
      await run(item);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, items.length)) }, worker));
}

/** The settled games of the first `window` deals, as the reliability check counts them. */
function windowCounts(ms: TrialModelStore, window: number): { played: number; failed: number; overCap: number } {
  let played = 0, failed = 0, overCap = 0;
  for (let d = 0; d < window; d++) {
    const g = ms.games[d];
    if (g?.status === "done") played++;
    else if (g?.status === "over-cap") overCap++;
    else if (!g && ms.partial[d]?.state === "failed") failed++;
  }
  return { played, failed, overCap };
}

/**
 * Play the missing games of a trial: the Balanced reference first, then each
 * model in order. Safe to call again on the same storage: it resumes at the
 * first missing game, and a larger `deals` plays only the new ones.
 */
export async function runTrial(config: TrialConfig, deps: TrialDeps): Promise<TrialRunResult> {
  const deals = Math.max(1, Math.floor(config.deals));
  const parallel = Math.max(1, Math.floor(config.parallel ?? TRIAL_PARALLEL));
  const check = config.checkDeals ?? TRIAL_CHECK_DEALS;
  const settings = {
    deadlineMs: config.deadlineMs ?? TRIAL_DEADLINE_MS, maxChoices: config.maxChoices ?? TRIAL_MAX_CHOICES,
    ...(config.hints ? { hints: true } : {}), ...(config.strategist !== undefined ? { strategist: config.strategist } : {}),
  };
  const version = config.tables ? trialTablesVersion() : trialDealsVersion();
  const dealOf = config.tables ? trialTableDeal : trialDeal;
  const store = parseStore(await deps.storage.load(), config.seed, version) ?? emptyStore(config.seed, version);
  for (const m of config.models) modelStore(store, m);
  const saver = new Saver(store, deps.storage);
  const cancelled = (): boolean => deps.signal?.aborted === true;
  const emit = (event: TrialEvent): void => deps.onEvent?.(event);

  // The Balanced reference: cheap, no network, the same deals.
  const refMissing = Array.from({ length: deals }, (_, d) => d).filter((d) => !store.reference[d]);
  if (refMissing.length > 0) {
    emit({ type: "phase", phase: "reference", model: "Balanced", missing: refMissing.length });
    await pool(refMissing, parallel, cancelled, async (d) => {
      const out = await playOnce({ deal: dealOf(config.seed, d), model: null, replay: [], config: settings, deps, signal: deps.signal });
      if (out.kind === "game") store.reference[d] = out.game;
      saver.save();
      emit({ type: "game", model: "Balanced", deal: d, outcome: out.kind === "game" ? out.game.status : "cancelled", finished: 0, total: refMissing.length, failed: 0, meanAnswerMs: null, etaMs: null });
    });
  }

  for (const model of config.models) {
    if (cancelled()) break;
    const ms = modelStore(store, model);
    // The reliability check needs the first deals, so it is made only when they are asked for.
    const checking = deals >= check;
    const firstMissing = new Set(missingDeals(ms, Math.min(check, deals)));
    if (checking) {
      if (firstMissing.size === 0) {
        const problems = reliabilityProblems(windowCounts(ms, check), check);
        if (problems.length > 0) ms.stopped = { reason: problems.join(" ") }; else delete ms.stopped;
      } else delete ms.stopped; // games to play again first: judge it after them
    }
    if (ms.stopped) { emit({ type: "stopped", model, reason: ms.stopped.reason }); continue; }

    const missing = missingDeals(ms, deals);
    emit({ type: "phase", phase: "model", model, missing: missing.length });
    if (missing.length === 0) continue;

    const control = new AbortController();
    const forward = (): void => control.abort();
    deps.signal?.addEventListener("abort", forward, { once: true });
    let eliminated = false;
    let settled = 0, failedNow = 0, wallTotal = 0, answeredTotal = 0, latencyTotal = 0;

    await pool(missing, parallel, () => cancelled() || eliminated, async (d) => {
      const deal = dealOf(config.seed, d);
      let stored = ms.partial[d];
      const base = (): TrialPartial | undefined => stored;
      const track = (answers: string[], usage: LlmUsageSnapshot): void => {
        if (eliminated) return;
        ms.partial[d] = { state: "running", answers, usage: mergeUsage(base()?.usage ?? [], usage) };
        saver.save();
      };
      let out = await playOnce({ deal, model, replay: stored?.answers ?? [], config: settings, deps, signal: control.signal, onAnswers: track });
      if (out.kind === "mismatch") {
        // The stored part no longer fits: drop it (its requests were real and stay counted) and start the game again.
        emit({ type: "replay-dropped", model, deal: d });
        stored = { state: "failed", answers: [], usage: stored?.usage ?? [] };
        out = await playOnce({ deal, model, replay: [], config: settings, deps, signal: control.signal, onAnswers: track });
      }
      if (out.kind === "mismatch") throw new Error("A game with nothing to replay cannot mismatch.");
      if (eliminated && d >= check) { delete ms.partial[d]; return; } // beyond the reliability check of a stopped model: not played
      const earlier = stored?.usage ?? [];
      let outcome: "done" | "failed" | "cancelled" | "over-cap" | "error";
      let reason: string | undefined;
      if (out.kind === "game") {
        ms.games[d] = { ...out.game, usage: mergeUsage(earlier, out.game.usage) };
        delete ms.partial[d];
        outcome = out.game.status;
        if (out.game.status !== "done") reason = (out.game as { reason: string }).reason;
      } else {
        ms.partial[d] = { ...out.partial, usage: mergeUsage(earlier, out.partial.usage) };
        outcome = out.partial.state === "failed" ? "failed" : "cancelled";
        if (out.partial.reason) reason = out.partial.reason;
        if (outcome === "failed") failedNow++;
      }
      saver.save();
      if (outcome !== "cancelled") {
        settled++;
        const g = ms.games[d];
        wallTotal += g ? g.wallMs : 0;
        const u = g ? g.usage : ms.partial[d]?.usage ?? [];
        for (const row of u) { answeredTotal += row.answered; latencyTotal += row.latencyMs; }
      }
      const remaining = missing.length - settled;
      const meanWall = settled > 0 ? wallTotal / settled : null;
      emit({
        type: "game", model, deal: d, outcome, ...(reason ? { reason } : {}),
        finished: settled, total: missing.length, failed: failedNow,
        meanAnswerMs: answeredTotal ? latencyTotal / answeredTotal : null,
        etaMs: meanWall === null || remaining <= 0 ? null : (remaining * meanWall) / Math.min(parallel, remaining),
      });
      // The reliability check, once the first deals have all been settled in this run.
      if (checking && !eliminated && firstMissing.delete(d) && firstMissing.size === 0 && outcome !== "cancelled") {
        const problems = reliabilityProblems(windowCounts(ms, check), check);
        if (problems.length > 0) {
          eliminated = true;
          ms.stopped = { reason: problems.join(" ") };
          for (const g of Object.keys(ms.games)) if (Number(g) >= check) delete ms.games[g];
          for (const g of Object.keys(ms.partial)) if (Number(g) >= check) delete ms.partial[g];
          saver.save();
          emit({ type: "stopped", model, reason: ms.stopped.reason });
          control.abort();
        }
      }
    });
    deps.signal?.removeEventListener("abort", forward);
  }

  saver.save();
  await saver.done();
  return { store, cancelled: cancelled() };
}
