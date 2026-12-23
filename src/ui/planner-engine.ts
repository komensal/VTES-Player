/**
 * THE PLANNER ENGINE, AS THE TABLE SEES IT (openspec siec-wartosci, tasks 6.6 and 6.7).
 *
 * The planner is a strategist engine that needs no language-model provider, only a trained
 * value model file (`models/value/champion.json`). This module asks for that file ONCE, without
 * blocking anything, remembers whether it is usable, and builds the Web Worker host that plans for
 * the seats that use it. Everything the screens say about it ("no trained value model") is here.
 *
 * Host only, like the other engines: a guest's browser never builds a bot.
 */

import { modelHeaderProblem } from "../ai/value/model.ts";
import { PLANNER_ENGINE } from "../ai/seat-bot.ts";
import type { PlannerHost } from "../ai/value/planner-strategist.ts";
import { WorkerPlannerHost, type WorkerLike } from "../ai/value/planner-worker-host.ts";

export { PLANNER_ENGINE };

/** What the screens call it. */
export const PLANNER_LABEL = "Planner (learned value)";
/** The reason shown when it cannot be chosen. */
export const NO_MODEL_TEXT = "no trained value model";
/** Where the champion model is looked for, relative to the site root. */
export const CHAMPION_PATH = "models/value/champion.json";

export type PlannerState =
  | { state: "loading" }
  | { state: "ready"; model: unknown }
  | { state: "none"; why: string };

let current: PlannerState = { state: "loading" };
let asked: Promise<PlannerState> | null = null;
let host: WorkerPlannerHost | null = null;
let makeWorker: () => WorkerLike = () => new Worker(new URL("../ai/value/planner-worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

export function plannerState(): PlannerState {
  return current;
}

/** Look for the champion model once (again with `force`). Never throws. */
export function refreshPlanner(force = false, fetcher: typeof fetch = fetch): Promise<PlannerState> {
  if (asked && !force) return asked;
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  asked = fetcher(`${base}${CHAMPION_PATH}`)
    .then(async (r): Promise<PlannerState> => {
      if (!r.ok) return { state: "none", why: NO_MODEL_TEXT };
      let json: unknown;
      try {
        json = await r.json();
      } catch {
        return { state: "none", why: NO_MODEL_TEXT };
      }
      return modelHeaderProblem(json) === null ? { state: "ready", model: json } : { state: "none", why: NO_MODEL_TEXT };
    })
    .catch((): PlannerState => ({ state: "none", why: NO_MODEL_TEXT }))
    .then((s) => setPlannerState(s));
  return asked;
}

/** Set the state directly (tests, and a model that arrives another way). */
export function setPlannerState(next: PlannerState): PlannerState {
  host?.dispose();
  host = null;
  current = next;
  asked = Promise.resolve(next);
  return next;
}

/** For tests: how the worker is made. */
export function setPlannerWorkerFactory(factory: () => WorkerLike): void {
  makeWorker = factory;
}

/** The host that plans for planner seats, or null while no valid model is present. */
export function plannerHost(): PlannerHost | null {
  if (current.state !== "ready") return null;
  host ??= new WorkerPlannerHost(makeWorker, current.model);
  return host;
}

/** Why the planner cannot be chosen now, or null when it can (and while it is still being looked for). */
export function plannerUnavailable(): string | null {
  return current.state === "none" ? current.why : null;
}

/**
 * THE LEARNED BOT'S OWN MODEL (docs/value-search-bot-design.md §3).
 *
 * Value search judges positions better with generation 5's model than with the champion planner's
 * (+0.289 against +0.158 VP over the champion planner, 400 deals each), so it has a file of its own. It is
 * looked for beside the champion, once, and when it is missing the learned bot reads the champion file.
 */
export const SEARCH_PATH = "models/value/search.json";

let searchCurrent: PlannerState = { state: "loading" };
let searchAsked: Promise<PlannerState> | null = null;

/** Look for the learned bot's own model once (again with `force`). Never throws. */
export function refreshSearchModel(force = false, fetcher: typeof fetch = fetch): Promise<PlannerState> {
  if (searchAsked && !force) return searchAsked;
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  searchAsked = fetcher(`${base}${SEARCH_PATH}`)
    .then(async (r): Promise<PlannerState> => {
      if (!r.ok) return { state: "none", why: NO_MODEL_TEXT };
      let json: unknown;
      try {
        json = await r.json();
      } catch {
        return { state: "none", why: NO_MODEL_TEXT };
      }
      return modelHeaderProblem(json) === null ? { state: "ready", model: json } : { state: "none", why: NO_MODEL_TEXT };
    })
    .catch((): PlannerState => ({ state: "none", why: NO_MODEL_TEXT }))
    .then((s) => setSearchModelState(s));
  return searchAsked;
}

/** Set the learned bot's own model state directly (tests). */
export function setSearchModelState(next: PlannerState): PlannerState {
  searchCurrent = next;
  searchAsked = Promise.resolve(next);
  return next;
}

/** The model the learned bot reads: its own file when valid, else the champion's, else null. */
export function learnedModelSource(): unknown | null {
  if (searchCurrent.state === "ready") return searchCurrent.model;
  if (current.state === "ready") return current.model;
  return null;
}
