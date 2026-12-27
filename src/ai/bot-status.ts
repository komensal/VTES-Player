/**
 * WHAT A BOT AT A TABLE IS DOING, IN OUR OWN WORDS (openspec boty-2-liga, task
 * 7.12a/b; specs/bot-engine-panel; design D19).
 *
 * While a model decides for a bot, the game panel shows the seat, the engine,
 * the time, and one of four states. And when a model keeps failing, the panel
 * offers another engine and says why. All text here is ours. NOTHING that
 * could betray a hand goes into it: no option, no card, not the kind of choice
 * (a reaction reads like a bleed), no provider text, no reasoning, no address
 * and no key. The input is a state and an error CODE, never a sentence from
 * anywhere else, so it cannot carry any of that.
 *
 * Pure: no DOM, no network.
 */

import { TABLE_TRIES, type LlmErrorCode } from "./llm-types.ts";

/** The two layers of a bot seat. */
export type EngineLayer = "strategist" | "tactician";

/** thinking: the request is out; slot: waiting for a free request slot; busy: the provider is refusing for now; retry: a try failed and the next one runs. */
export type BotState = "thinking" | "slot" | "busy" | "retry";

/** What the panel shows while a bot waits for a model. */
export interface BotStatus {
  seat: string;
  /** The layer in flight and its engine, once a request has begun; the panel falls back to the seat's own label before. */
  layer: EngineLayer | null;
  engine: string | null;
  state: BotState;
  /** The number of the try now running (1 for the first). */
  attempt: number;
  /** Why the last try failed, for `retry`. */
  code: LlmErrorCode | null;
  /** When the table began waiting for this decision (ms since the epoch). */
  since: number;
}

/** Why the last try failed, as the panel says it after "try 2 of 3:". */
export const TRY_REASON: Record<LlmErrorCode, string> = {
  truncated: "the last answer had no move",
  invalid_answer: "the last answer was not a valid move",
  timeout: "the last try took too long",
  network: "the provider could not be reached",
  provider_error: "the provider reported an error",
  overloaded: "the provider was busy for a minute",
  bad_request: "the provider refused the request",
  too_large: "the last answer was too large",
  model_unavailable: "the provider did not offer the model",
  key_rejected: "the provider rejected the key",
  redirect: "the provider answered with a redirect",
  not_configured: "no provider is configured",
  unknown_engine: "the engine is not configured",
  unavailable_here: "model bots are not available in this build",
  aborted: "the request was cancelled",
};

/**
 * The words for the state, to follow the engine's name directly (each starts with its own
 * joiner): " is thinking…", ": try 2 of 3: the last answer had no move…". The same words
 * whatever the decision is.
 */
export function stateWords(status: Pick<BotStatus, "state" | "attempt" | "code">): string {
  switch (status.state) {
    case "slot": return " is waiting for a free request slot…";
    case "busy": return ": the provider is busy, waiting…";
    case "retry": return `: try ${status.attempt} of ${TABLE_TRIES}: ${status.code ? TRY_REASON[status.code] : "the last try failed"}…`;
    default: return " is thinking…";
  }
}

/** "m:ss" (hours as extra minutes), from a number of milliseconds. */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** A failure a repeat cannot mend: the offer comes after this one try. */
export const UNMENDABLE: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>([
  "key_rejected", "unknown_engine", "not_configured", "unavailable_here", "model_unavailable", "redirect", "too_large",
]);

/** The reason the offer gives: one sentence of ours per code, never the provider's. */
export function offerReason(code: LlmErrorCode): string {
  switch (code) {
    case "key_rejected": return "the provider rejected the API key";
    case "unknown_engine":
    case "not_configured": return "this engine is not configured on this computer";
    case "unavailable_here": return "model bots are not available in this build";
    case "model_unavailable": return "the provider does not offer the model right now";
    case "redirect": return "the provider answered with a redirect, which is refused";
    case "too_large": return "the answer was larger than allowed";
    default: return `three tries in a row failed; ${TRY_REASON[code]}`;
  }
}
