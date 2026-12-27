/**
 * The language-model usage counters as a table (openspec boty-2-liga, task 4.5).
 *
 * One reusable piece: bot comparison shows it now, and the model trial, the
 * puzzle run and the probe show the same table from the same snapshot. Pure
 * markup from plain data, so a test can read it without a browser.
 */

import type { LlmUsageSnapshot } from "../ai/llm-usage.ts";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The table, or an empty string when nothing was asked of a provider. */
export function llmUsageTable(snapshot: LlmUsageSnapshot): string {
  if (snapshot.length === 0) return "";
  const rows = snapshot.map((r) => {
    const mean = r.answered ? `${(r.latencyMs / r.answered / 1000).toFixed(1)} s` : "—";
    const tokens = r.tokenReports ? `${r.promptTokens} + ${r.completionTokens}` : "not reported";
    return `<tr><td>${esc(r.kind || "—")}</td><td>${esc(r.role)}</td><td>${esc(r.model || "—")}</td><td>${r.requests}</td><td>${r.failures}</td><td>${r.retries}</td><td>${r.fallbacks}</td><td>${mean}</td><td>${tokens}</td></tr>`;
  }).join("");
  return `<table class="lbtable llm-usage"><thead><tr><th>Bot</th><th>Role</th><th>Model</th><th>Requests</th><th>Failures</th><th>Retries</th><th>Fallbacks</th><th>Mean latency</th><th>Tokens (prompt + answer)</th></tr></thead><tbody>${rows}</tbody></table>`;
}
