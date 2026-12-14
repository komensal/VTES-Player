/**
 * WHAT A BOT SEAT PLAYS WITH (openspec boty-2-liga, tasks 7.12 and 7.12c;
 * docs/ai-strategist-design.md).
 *
 * A bot seat has two layers. The STRATEGIST plans a round and the TACTICIAN
 * plays its decisions. Each layer has one engine, named here:
 *
 *   strategist: "none" | an engine name   (none: no plan, the tactician plays alone)
 *   tactician:  "heuristic" | an engine   (heuristic: the seat's playstyle)
 *
 * An engine is a NAME that the local bridge knows (`llmBridgeStatus`). It is
 * never an address or a key. The playstyle (Balanced, Bruiser, ...) is a
 * separate setting that only matters to a heuristic tactician.
 *
 * Pure: no DOM, no network.
 */

import { LLM_ENGINE_NAME } from "./llm-types.ts";

/** The strategist layer is off. */
export const NO_STRATEGIST = "none";
/** The tactician layer is the seat's heuristic playstyle. */
export const HEURISTIC_TACTICIAN = "heuristic";

export interface SeatEngines {
  strategist: typeof NO_STRATEGIST | string;
  tactician: typeof HEURISTIC_TACTICIAN | string;
}

/** Today's bot: no strategist, the heuristic tactician. */
export const NO_ENGINES: Readonly<SeatEngines> = Object.freeze({ strategist: NO_STRATEGIST, tactician: HEURISTIC_TACTICIAN });

/** The two words are reserved: an engine called `none` or `heuristic` cannot be chosen. */
export function isEngineName(value: unknown): value is string {
  return typeof value === "string" && value !== NO_STRATEGIST && value !== HEURISTIC_TACTICIAN && (LLM_ENGINE_NAME.test(value) || value === "default");
}

/** A stored layer, made safe: a name, the layer's own "off" word, or the "off" word when it is neither. */
export function cleanStrategist(value: unknown): SeatEngines["strategist"] {
  return isEngineName(value) ? value : NO_STRATEGIST;
}
export function cleanTactician(value: unknown): SeatEngines["tactician"] {
  return isEngineName(value) ? value : HEURISTIC_TACTICIAN;
}

/** A stored pair of engines, read from untrusted data (a save, the settings). Anything odd is "off". */
export function cleanSeatEngines(raw: unknown): SeatEngines {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return { strategist: cleanStrategist(r["strategist"]), tactician: cleanTactician(r["tactician"]) };
}

/** Is this the plain bot, with neither layer using a model? */
export function isPlainBot(e: SeatEngines): boolean {
  return e.strategist === NO_STRATEGIST && e.tactician === HEURISTIC_TACTICIAN;
}

/** Does this seat ask a model at all? */
export function usesModel(e: SeatEngines): boolean {
  return !isPlainBot(e);
}

/** The engines a pair names, without the "off" words. */
export function enginesNamed(e: SeatEngines): string[] {
  return [e.strategist, e.tactician].filter(isEngineName);
}

/**
 * The pair as the table can use it right now. `available` is the list of
 * engine names the bridge reports, or null when there is no bridge (a static
 * build, or one that did not answer). An engine that is not available turns
 * its layer off, and the sentence for each such layer is returned for the log.
 */
export function resolveEngines(wanted: SeatEngines, available: readonly string[] | null): { engines: SeatEngines; notices: string[] } {
  const have = new Set(available ?? []);
  const notices: string[] = [];
  const engines: SeatEngines = { ...wanted };
  if (isEngineName(wanted.strategist) && !have.has(wanted.strategist)) {
    engines.strategist = NO_STRATEGIST;
    notices.push(`the strategist engine "${wanted.strategist}" is not available, so this seat plays without a strategist`);
  }
  if (isEngineName(wanted.tactician) && !have.has(wanted.tactician)) {
    engines.tactician = HEURISTIC_TACTICIAN;
    notices.push(`the tactician engine "${wanted.tactician}" is not available, so this seat plays with its playstyle`);
  }
  return { engines, notices };
}

/** How a layer's engine is called on screen: the label the bridge gave, else the name. */
export interface EngineLabels {
  [name: string]: string;
}

/** "Muse Ember + Balanced": what a seat plays with (strategist, then tactician), for the table. */
export function describeSeat(e: SeatEngines, styleLabel: string, labels: EngineLabels = {}): string {
  const name = (n: string): string => labels[n] ?? n;
  const tactician = isEngineName(e.tactician) ? name(e.tactician) : styleLabel;
  return isEngineName(e.strategist) ? `${name(e.strategist)} + ${tactician}` : tactician;
}
