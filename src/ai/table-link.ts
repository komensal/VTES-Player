/**
 * HOW A BOT'S MODEL LAYER TALKS TO THE TABLE (openspec boty-2-liga, tasks
 * 7.12a, 7.12b; design D19).
 *
 * A bot at a table with a player gets one `SeatTable` from the transport. Its
 * layers use it to say what their request is doing (`begin`, `progress`) and to
 * hand over a request that failed for good (`failed`), which STOPS the game at
 * that decision until the player chooses. A bot with no table (a trial, a bench,
 * a comparison, a puzzle) has none: it keeps its own fallback and never stops.
 *
 * `failed` never returns: it waits until the table answers, and the answer is
 * always "ask this decision again", which the transport does by aborting the
 * pending decision and asking afresh. So it ends by rejecting with an
 * AbortError once the signal fires.
 *
 * Pure: no DOM, no network.
 */

import type { LlmErrorCode, LlmProgress } from "./llm-types.ts";
import type { EngineLayer } from "./bot-status.ts";

export interface LayerLink {
  /** A request of this layer begins, with this engine. */
  begin(engine: string): void;
  /** The request's state changed. */
  progress(progress: LlmProgress): void;
  /** The request failed for good, with this code. Never resolves; rejects with an AbortError when the table re-asks. */
  failed(code: LlmErrorCode, signal: AbortSignal): Promise<never>;
}

export interface SeatTable {
  layer(layer: EngineLayer): LayerLink;
}

/** The same progress, its try number moved up by `by` (a layer that has already counted failed answers of its own). */
export function offsetProgress(progress: LlmProgress, by: number): LlmProgress {
  return progress.state === "slot" ? progress : { ...progress, attempt: progress.attempt + by };
}
