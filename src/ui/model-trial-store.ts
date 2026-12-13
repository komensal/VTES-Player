/**
 * WHAT A MODEL TRIAL KEEPS (openspec boty-2-liga, task 4.8; design D7b).
 *
 * Plain data and one codec, with no engine, no DOM and no Node, so the lab (a
 * worker and the page) and the command line read and write the same file.
 *
 *  - a FINISHED game is stored as it ends, whatever its outcome;
 *  - an UNFINISHED game (a request that failed, a cancel, a reload) keeps the
 *    option ids its seat chose so far, so a resume can replay them without a
 *    single request and go on from the decision that failed;
 *  - nothing here may hold a secret: records carry numbers, option ids, model
 *    names and our own fixed sentences, never a key, an address or any text a
 *    provider wrote.
 */

import type { LlmUsageSnapshot } from "../ai/llm-usage.ts";

export const TRIAL_REFERENCE_LABEL = "Balanced";
/** A game over this many model choices counts as not finished by the model (a model can loop). */
export const TRIAL_MAX_CHOICES = 400;
/** After this many deals the trial judges reliability, and only reliability. */
export const TRIAL_CHECK_DEALS = 10;
/** Games that did not finish, over the games played, above which a model is stopped. */
export const TRIAL_FAILURE_LIMIT = 0.3;
/** A trial's own deadline for one request: slow models need minutes (measured up to 213 s, one over 300 s). */
export const TRIAL_DEADLINE_MS = 600_000;
/** Games played at once per model. */
export const TRIAL_PARALLEL = 4;
/** Fewer paired games than this say nothing about a difference: no verdict rests on them. */
export const TRIAL_MIN_PAIRED = 10;

interface GameBase {
  deal: number;
  /** The seat under test. */
  seat: string;
  /** Model requests the game needed, the replayed ones included; 0 for Balanced. */
  asked: number;
  /** Requests to the provider, summed over every run of this game. */
  usage: LlmUsageSnapshot;
  /** Every option id the model chose, in order: with the deal it replays the game move by move. Absent for Balanced and in older files. */
  answers?: string[];
  /** Time this run of the game took, for the estimate. Never part of a verdict. */
  wallMs: number;
}

/** A game played to its end and scored. */
export interface TrialPlayed extends GameBase {
  status: "done";
  vp: number;
  win: boolean;
  ousted: boolean;
  /** Decisions of the seat with more than one legal option. */
  choices: number;
  /** Choices the safety layer replaced. */
  replaced: number;
  blunders: number;
  suspicious: number;
}

/** A game that ended without being scored, and will not be replayed. */
export interface TrialSetAside extends GameBase {
  status: "over-cap" | "error";
  /** One of our own sentences. */
  reason: string;
}

export type TrialGame = TrialPlayed | TrialSetAside;

/** A game that stopped before its end and can go on. */
export interface TrialPartial {
  /** `failed`: a request failed after its deadline. `cancelled`: the owner stopped it. `running`: saved mid-game. */
  state: "failed" | "cancelled" | "running";
  /** One of our own sentences, for a failed game. */
  reason?: string;
  /** The option ids the model chose, in order: replayed on resume with no request. */
  answers: string[];
  usage: LlmUsageSnapshot;
}

export interface TrialModelStore {
  games: Record<string, TrialGame>;
  partial: Record<string, TrialPartial>;
  /** Set when the reliability check after the first deals stopped this model. */
  stopped?: { reason: string };
}

export interface TrialStore {
  version: 1;
  seed: number;
  /** Which precons deals are drawn from: a store of other deals is not ours. */
  dealsVersion: string;
  /** Model names, in the order they were added. */
  order: string[];
  reference: Record<string, TrialGame>;
  models: Record<string, TrialModelStore>;
}

/** Where a trial keeps its store: browser storage in the lab, a file for the command. */
export interface TrialStorage {
  load(): string | null | Promise<string | null>;
  save(text: string): void | Promise<void>;
}

export function emptyStore(seed: number, dealsVersion: string): TrialStore {
  return { version: 1, seed, dealsVersion, order: [], reference: {}, models: {} };
}

export function modelStore(store: TrialStore, model: string): TrialModelStore {
  let m = store.models[model];
  if (!m) {
    m = { games: {}, partial: {} };
    store.models[model] = m;
    if (!store.order.includes(model)) store.order.push(model);
  }
  return m;
}

export function serializeStore(store: TrialStore): string {
  return JSON.stringify(store);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A store read back, or null when the text is not one (corrupted, another
 * version, other deals): the trial then starts afresh and says so.
 */
export function parseStore(text: string | null, seed: number, dealsVersion: string): TrialStore | null {
  if (text === null || text === "") return null;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isRecord(raw) || raw["version"] !== 1 || raw["seed"] !== seed || raw["dealsVersion"] !== dealsVersion) return null;
  if (!Array.isArray(raw["order"]) || !isRecord(raw["reference"]) || !isRecord(raw["models"])) return null;
  const store = raw as unknown as TrialStore;
  for (const m of Object.values(store.models)) if (!isRecord(m) || !isRecord(m.games) || !isRecord(m.partial)) return null;
  return store;
}

/** The finished, scored games of a record, by deal. */
export function playedGames(games: Record<string, TrialGame>): Map<number, TrialPlayed> {
  const out = new Map<number, TrialPlayed>();
  for (const g of Object.values(games)) if (g.status === "done") out.set(g.deal, g);
  return out;
}

// ---- the estimate -------------------------------------------------------------

export interface TrialEstimate {
  /** Games still to play. */
  games: number;
  requestsPerGame: number;
  requests: number;
  meanAnswerMs: number;
  parallel: number;
  rpm: number | null;
  /** Time if the answers' own length were the limit: requests x answer time / games at once. */
  byAnswersMs: number;
  /** Time if the requests-per-minute limit were the limit. */
  byRateMs: number | null;
  /** The longer of the two: the one that really binds. */
  totalMs: number;
}

/** What a run still to play will take, from measured numbers. */
export function estimateRun(input: { games: number; requestsPerGame: number; meanAnswerMs: number; parallel: number; rpm: number | null }): TrialEstimate {
  const requests = Math.round(input.games * input.requestsPerGame);
  const byAnswersMs = (requests * input.meanAnswerMs) / Math.max(1, input.parallel);
  const byRateMs = input.rpm ? (requests / input.rpm) * 60_000 : null;
  return { ...input, requests, byAnswersMs, byRateMs, totalMs: Math.max(byAnswersMs, byRateMs ?? 0) };
}

/** Deals of `0..deals-1` a model has no finished or set-aside game for. */
export function missingDeals(ms: TrialModelStore, deals: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < deals; d++) if (!ms.games[d]) out.push(d);
  return out;
}

/**
 * The estimate for a model from the games it has already played (the pilot
 * game, or any), or null when it has played none.
 */
export function estimateFromStore(store: TrialStore, model: string, deals: number, parallel: number, rpm: number | null): TrialEstimate | null {
  const ms = store.models[model];
  if (!ms) return null;
  const done = Object.values(ms.games).filter((g) => g.status === "done");
  if (done.length === 0) return null;
  let answered = 0, latency = 0;
  for (const g of done) for (const u of g.usage) { answered += u.answered; latency += u.latencyMs; }
  if (answered === 0) return null;
  const requestsPerGame = done.reduce((s, g) => s + g.asked, 0) / done.length;
  return estimateRun({ games: missingDeals(ms, deals).length, requestsPerGame, meanAnswerMs: latency / answered, parallel, rpm });
}

/** The store as it stands with `dealsVersion` unchecked: for readers that only display it. */
export function readStoreText(text: string | null): TrialStore | null {
  if (text === null || text === "") return null;
  try {
    const raw: unknown = JSON.parse(text);
    return isRecord(raw) && raw["version"] === 1 && Array.isArray(raw["order"]) && isRecord(raw["reference"]) && isRecord(raw["models"]) ? raw as unknown as TrialStore : null;
  } catch { return null; }
}
