/**
 * USAGE COUNTERS for language-model requests (openspec boty-2-liga, task 4.5).
 *
 * Counted per bot kind, role and model, from the answers the bridge returns,
 * so the browser, a worker and a CLI count the same way and the counters are
 * one reusable piece for every report (bot comparison, trial, puzzles, probe).
 *
 *  - `requests`   requests sent to this model;
 *  - `failures`   of those, the ones this model did not answer;
 *  - `retries`    extra HTTP requests it needed (backoff, malformed answers);
 *  - `cut`        answers cut off at the token limit or at one try's time, and
 *                 so asked again; left out when there were none;
 *  - `fallbacks`  requests answered by something other than the model asked:
 *                 counted on the model that failed when a backup answered, and
 *                 on the model a bot gave up on when it fell back to Balanced;
 *  - latency      the mean over the requests this model answered;
 *  - tokens       summed over the requests where the provider reported them.
 *
 * Plain data in, plain data out: a snapshot crosses `postMessage` and JSON.
 */

import type { LlmChatResult, LlmRole } from "./llm-types.ts";

export interface LlmUsageRow {
  kind: string;
  role: LlmRole;
  model: string;
  requests: number;
  failures: number;
  retries: number;
  /** Absent in rows with none, and in results stored before it was counted. */
  cut?: number;
  fallbacks: number;
  /** Requests this model answered; the divisor of the mean latency. */
  answered: number;
  latencyMs: number;
  /** Requests that reported tokens; 0 means "the provider reports none". */
  tokenReports: number;
  promptTokens: number;
  completionTokens: number;
}

export type LlmUsageSnapshot = LlmUsageRow[];

const keyOf = (kind: string, role: string, model: string): string => `${kind}\u0000${role}\u0000${model}`;

export class LlmUsage {
  private readonly rows = new Map<string, LlmUsageRow>();

  private row(kind: string, role: LlmRole, model: string): LlmUsageRow {
    const key = keyOf(kind, role, model);
    let row = this.rows.get(key);
    if (!row) {
      row = { kind, role, model, requests: 0, failures: 0, retries: 0, fallbacks: 0, answered: 0, latencyMs: 0, tokenReports: 0, promptTokens: 0, completionTokens: 0 };
      this.rows.set(key, row);
    }
    return row;
  }

  /** Count one finished request, model by model. A cancelled request counts as nothing. */
  record(kind: string, role: LlmRole, result: LlmChatResult): void {
    if (!result.ok && result.error === "aborted") return;
    for (const attempt of result.attempts) {
      if (attempt.skipped) continue; // never asked: the cooldown is not a request
      const row = this.row(kind, role, attempt.model);
      row.requests++;
      row.retries += attempt.retries;
      if (attempt.cut) row.cut = (row.cut ?? 0) + attempt.cut;
      if (attempt.ok) {
        row.answered++;
        row.latencyMs += attempt.latencyMs;
      } else {
        row.failures++;
        // A model that failed in a request another model then answered was fallen back FROM.
        if (result.ok) row.fallbacks++;
      }
      if (attempt.promptTokens !== undefined || attempt.completionTokens !== undefined) {
        row.tokenReports++;
        row.promptTokens += attempt.promptTokens ?? 0;
        row.completionTokens += attempt.completionTokens ?? 0;
      }
    }
  }

  /** The bot gave up on `model` and played Balanced instead. */
  recordFallback(kind: string, role: LlmRole, model: string): void {
    this.row(kind, role, model).fallbacks++;
  }

  snapshot(): LlmUsageSnapshot {
    return [...this.rows.values()].map((row) => ({ ...row }));
  }

  reset(): void {
    this.rows.clear();
  }
}

/** Add `more` into `into` (rows with the same kind, role and model are summed). */
export function mergeUsage(into: LlmUsageSnapshot, more: LlmUsageSnapshot | null | undefined): LlmUsageSnapshot {
  const byKey = new Map(into.map((row) => [keyOf(row.kind, row.role, row.model), { ...row }]));
  for (const add of more ?? []) {
    const key = keyOf(add.kind, add.role, add.model);
    const row = byKey.get(key);
    if (!row) { byKey.set(key, { ...add }); continue; }
    row.requests += add.requests;
    row.failures += add.failures;
    row.retries += add.retries;
    if (add.cut) row.cut = (row.cut ?? 0) + add.cut;
    row.fallbacks += add.fallbacks;
    row.answered += add.answered;
    row.latencyMs += add.latencyMs;
    row.tokenReports += add.tokenReports;
    row.promptTokens += add.promptTokens;
    row.completionTokens += add.completionTokens;
  }
  return [...byKey.values()];
}

/** One printable line per row, for a text report. */
export function usageLines(snapshot: LlmUsageSnapshot): string[] {
  return snapshot.map((r) => {
    const mean = r.answered ? `${(r.latencyMs / r.answered / 1000).toFixed(1)} s` : "—";
    const tokens = r.tokenReports ? `${r.promptTokens}+${r.completionTokens}` : "not reported";
    return `${r.kind || "-"} / ${r.role} / ${r.model}: ${r.requests} requests, ${r.failures} failed, ${r.retries} retries${r.cut ? ` (${r.cut} cut-off answers)` : ""}, ${r.fallbacks} fallbacks, mean ${mean}, tokens ${tokens}`;
  });
}
