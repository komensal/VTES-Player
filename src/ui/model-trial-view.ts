/**
 * The model trial's report as markup (openspec boty-2-liga, task 4.9).
 *
 * Pure strings from plain data, like `llm-usage-view.ts`, so a test can read
 * the lab's table without a browser. The words come from the same report the
 * command prints.
 */

import { llmUsageTable } from "./llm-usage-view.ts";
import { formatDuration, verdictWords, vpDifference, type TrialReport, type TrialRow } from "./model-trial-report.ts";
import type { TrialEstimate } from "./model-trial-store.ts";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n1 = (n: number | null): string => (n === null ? "—" : n.toFixed(1));
const secs = (ms: number | null): string => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);
const grouped = (n: number): string => n.toLocaleString("en-US");

function row(x: TrialRow): string {
  const cls = x.verdict === "eliminated" ? ' class="isbot"' : "";
  const tokens = x.reference ? "—" : x.tokensReported ? `${grouped(x.promptTokens)} + ${grouped(x.completionTokens)}` : "not reported";
  const aside = [x.failedGames ? `${x.failedGames} failed` : "", x.overCap ? `${x.overCap} over the choice limit` : "", x.errors ? `${x.errors} errors` : ""].filter(Boolean).join(", ");
  return `<tr${cls}><td>${esc(x.name)}</td><td>${x.played}/${x.planned}${aside ? ` <span class="dim">(${aside})</span>` : ""}</td>`
    + `<td>${x.meanVp === null ? "—" : x.meanVp.toFixed(2)}</td><td>${esc(vpDifference(x) === "-" ? "—" : vpDifference(x))}</td><td>${x.wins}</td>`
    + `<td>${n1(x.blunderPer100)}</td><td>${n1(x.suspiciousPer100)}</td><td>${x.replaced}</td>`
    + `<td>${x.reference ? "—" : grouped(x.requests)}</td><td>${x.reference ? "—" : x.failedRequests}</td><td>${x.reference ? "—" : grouped(x.retries) + (x.cut ? ` <span class="dim">(${grouped(x.cut)} cut off)</span>` : "")}</td>`
    + `<td>${x.reference ? "—" : secs(x.meanAnswerMs)}</td><td>${tokens}</td><td>${esc(verdictWords(x))}</td></tr>`;
}

/** The report: one row for Balanced, one per model, and the reasons under it. */
export function trialReportHtml(r: TrialReport): string {
  const rows = [r.reference, ...r.models];
  const reasons = r.models.filter((m) => m.verdict !== "pending").map((m) => {
    const why = m.verdict === "eliminated" ? m.reasons.map((x) => `<li>${esc(x)}</li>`).join("") : `<li>${esc(m.note)}</li>`;
    return `<li><b>${esc(m.name)}</b>: ${m.verdict === "eliminated" ? "eliminated" : "kept"}<ul>${why}</ul></li>`;
  }).join("");
  const pairs = r.pairings.map((p) => `<li>${esc(p.a)} against ${esc(p.b)}: ${p.stat.mean >= 0 ? "+" : "-"}${Math.abs(p.stat.mean).toFixed(2)} ±${p.stat.margin.toFixed(2)} VP over ${p.stat.n} deals. ${p.better ? `${esc(p.better)} is better.` : "The margin does not separate them."}</li>`).join("");
  return `<table class="lbtable trial-report"><thead><tr><th>Model</th><th>Games</th><th>Mean VP</th><th>VP vs Balanced (±95%)</th><th>Wins</th><th>Blunder hits / 100 seat-games</th><th>Suspicious / 100 seat-games</th><th>Choices replaced</th><th>Requests</th><th>Failed</th><th>Retries</th><th>Mean answer</th><th>Tokens (prompt + answer)</th><th>Verdict</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table>`
    + (reasons ? `<ul class="trial-reasons">${reasons}</ul>` : "")
    + (pairs ? `<div class="sethead">Kept models against one another</div><ul>${pairs}</ul>` : "")
    + (r.usage.length ? `<div class="sethead">Cloud LLM usage</div>${llmUsageTable(r.usage)}` : "")
    + `<p class="note">The owner makes the final choice. Retries are the provider's unreliability, not the model's play. Victory points never stop a model early.</p>`;
}

/** What a run of `estimate.games` games is expected to cost, from the pilot's numbers. */
export function trialEstimateHtml(model: string, e: TrialEstimate): string {
  return `<tr><td>${esc(model)}</td><td>${e.games}</td><td>${Math.round(e.requestsPerGame)}</td><td>${grouped(e.requests)}</td><td>${secs(e.meanAnswerMs)}</td>`
    + `<td>${formatDuration(e.byAnswersMs)}</td><td>${e.byRateMs === null ? "—" : formatDuration(e.byRateMs)}</td><td><b>${formatDuration(e.totalMs)}</b></td></tr>`;
}

export function trialEstimateTable(rows: string): string {
  return `<table class="lbtable"><thead><tr><th>Model</th><th>Games to play</th><th>Requests / game</th><th>Requests in all</th><th>Mean answer</th><th>By answer time</th><th>By request limit</th><th>At least</th></tr></thead><tbody>${rows}</tbody></table>`;
}
