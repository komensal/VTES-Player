/**
 * THE LIVE PROGRESS PAGE (openspec siec-wartosci, task 7.6).
 *
 * `reports/value/live.html` is rewritten (atomically) whenever the generation runner has news. It is a
 * plain HTML file with the status written INTO it, because a page opened from disk (file://) cannot fetch
 * a JSON file next to it, and a `<meta http-equiv="refresh">` that reloads it every 20 seconds, so the
 * owner can leave it open in a browser while the PC works. No script, no network, no game needed.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const REFRESH_SECONDS = 20;

/** One bench of the newest model, in numbers the page puts into plain words. */
export interface LiveBench {
  /** "the planner against the random bot". */
  title: string;
  deals: number;
  difference: number;
  margin: number;
  significant: boolean;
  /** Mean VP of the model's side and of the other side. */
  modelVp: number;
  otherVp: number;
  otherName: string;
}

export type LiveStep = "starting" | "selfplay" | "training" | "bench" | "report" | "done" | "stopped" | "failed";

export interface LiveStatus {
  generation: number;
  step: LiveStep;
  /** One sentence of what is going on right now. */
  message: string;
  startedAt: string;
  updatedAt: string;
  selfplay?: { gamesDone: number; gamesPlanned: number; gamesPerSecond: number; etaSeconds: number | null; bytes: number };
  training?: { phase: string; epoch: number; epochs: number; loss: number | null; valRmse: number | null; baselineRmse: number | null; device: string | null };
  benchProgress?: { name: string; done: number; total: number };
  benches: LiveBench[];
  /** Set when the run stopped early: why, and how much space it needs. */
  stoppedReason?: string;
  decision?: string;
  reportPath?: string;
  /**
   * The generator this generation's self-play is played with (siec-wartosci-v3, D1): null = none yet (heuristic
   * tables only); absent = a generation started before v3.
   */
  generatorPlayed?: { generation: number | null; sha1: string; file: string } | null;
  /** The finished looks of the sequential promotion bench, as they come (siec-wartosci-v3, D2). */
  looks?: { title: string; rows: LiveLook[] };
  /** Whether the candidate became the generator, and why (siec-wartosci-v3, D1). */
  generatorDecision?: { becomesGenerator: boolean; reason: string; generatorFile: string | null };
}

/** One finished look of the sequential bench; `boundary` in standard errors, `stop` null = carry on. */
export interface LiveLook {
  look: number;
  looks: number;
  deals: number;
  gap: number;
  se: number;
  boundary: number;
  stop: string | null;
}

const LOOK_WORDS: Record<string, string> = {
  "bench-errors": "stopped: the bench had engine errors",
  worse: "stopped: proven worse",
  better: "stopped: proven better",
  futility: "stopped: not ahead, so more deals would not help",
  last: "the last look",
};

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function duration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "not known yet";
  if (seconds < 90) return `${Math.round(seconds)} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  return `${(seconds / 3600).toFixed(1)} hours`;
}

/** What a bench says, for a person: who is ahead, by how much, and whether it is proven. */
export function benchWords(b: LiveBench): string {
  const gap = Math.abs(b.difference).toFixed(2);
  const margin = b.margin.toFixed(2);
  if (!b.significant) return `No difference proven yet: the model's side is ${b.difference >= 0 ? "ahead" : "behind"} by ${gap} points, which is inside the margin of ${margin}.`;
  return b.difference > 0
    ? `The model is better: ahead by ${gap} victory points a game (margin ${margin}), so this is a real difference.`
    : `The model is worse: behind by ${gap} victory points a game (margin ${margin}), so this is a real difference.`;
}

const STEP_WORDS: Record<LiveStep, string> = {
  starting: "Starting",
  selfplay: "Step 1 of 4: the bots play each other and the games are recorded",
  training: "Step 2 of 4: the network learns from those games",
  bench: "Step 3 of 4: the new model is tested against other bots",
  report: "Step 4 of 4: writing the report",
  done: "Finished",
  stopped: "Stopped (nothing is lost; start it again to continue)",
  failed: "Failed",
};

export function renderLive(s: LiveStatus): string {
  const rows: string[] = [];
  if (s.generatorPlayed !== undefined) {
    const g = s.generatorPlayed;
    rows.push(g === null
      ? `<h2>Generator</h2><p>No generator yet: the self-play tables are heuristic bots only.</p>`
      : `<h2>Generator</h2><p>The self-play planners are generation ${g.generation ?? "?"} (<code>${esc(g.file)}</code>, SHA1 ${esc(g.sha1.slice(0, 12))}).</p>`);
  }
  if (s.selfplay) {
    const p = s.selfplay;
    const pct = p.gamesPlanned > 0 ? Math.round((100 * p.gamesDone) / p.gamesPlanned) : 0;
    rows.push(
      `<h2>Games played</h2><p><b>${p.gamesDone.toLocaleString("en-US")}</b> of ${p.gamesPlanned.toLocaleString("en-US")} (${pct}%) &middot; ${p.gamesPerSecond.toFixed(2)} games a second &middot; about ${esc(duration(p.etaSeconds))} to go &middot; ${(p.bytes / 1024 ** 3).toFixed(2)} GB written</p>` +
        `<div class="bar"><div style="width:${pct}%"></div></div>`,
    );
  }
  if (s.training) {
    const t = s.training;
    rows.push(
      `<h2>Training</h2><p>${esc(t.phase)}${t.epochs > 0 ? ` &middot; round ${t.epoch} of ${t.epochs}` : ""}${t.device ? ` &middot; on ${esc(t.device)}` : ""}</p>` +
        `<p>Training loss so far: <b>${t.loss === null ? "not known yet" : t.loss.toFixed(4)}</b>` +
        (t.valRmse !== null && t.baselineRmse !== null ? ` &middot; error on games it has not seen: <b>${t.valRmse.toFixed(3)}</b> victory points (a model that always guesses the average would be off by ${t.baselineRmse.toFixed(3)})` : "") +
        `</p>`,
    );
  }
  if (s.benchProgress) rows.push(`<h2>Testing now</h2><p>${esc(s.benchProgress.name)}: ${s.benchProgress.done} of ${s.benchProgress.total} parts done</p>`);
  const benchHtml = s.benches.length === 0
    ? `<p>No test of a trained model yet.</p>`
    : s.benches.map((b) => `<div class="bench"><b>${esc(b.title)}</b> (${b.deals} deals)<br>The model scored ${b.modelVp.toFixed(2)} victory points a game, ${esc(b.otherName)} ${b.otherVp.toFixed(2)}.<br>${esc(benchWords(b))}</div>`).join("");
  rows.push(`<h2>How the newest model does</h2>${benchHtml}`);
  if (s.looks && s.looks.rows.length > 0) {
    const lr = s.looks.rows.map((l) =>
      `<tr><td>${l.look} of ${l.looks}</td><td>${l.deals}</td><td>${l.gap >= 0 ? "+" : ""}${l.gap.toFixed(3)}</td><td>&plusmn;${(l.boundary * l.se).toFixed(3)}</td><td>${esc(l.stop ? (LOOK_WORDS[l.stop] ?? l.stop) : "carry on")}</td></tr>`).join("");
    rows.push(`<h2>Promotion bench, look by look</h2><p>${esc(s.looks.title)}. The gap is the model's lead in victory points a game; it is proven only beyond the look's boundary.</p>` +
      `<table><tr><th>look</th><th>deals so far</th><th>gap (VP)</th><th>boundary (VP)</th><th>decision</th></tr>${lr}</table>`);
  }
  if (s.stoppedReason) rows.push(`<h2>Why it stopped</h2><p class="warn">${esc(s.stoppedReason)}</p>`);
  if (s.decision) rows.push(`<h2>Decision</h2><p>${esc(s.decision)}</p>`);
  if (s.generatorDecision) {
    const d = s.generatorDecision;
    rows.push(`<h2>Generator decision</h2><p>${d.becomesGenerator ? `This model is now the generator (<code>${esc(d.generatorFile ?? "")}</code>): ${esc(d.reason)}.` : `The generator is unchanged: ${esc(d.reason)}.`}</p>`);
  }
  if (s.reportPath) rows.push(`<p>The full report: <code>${esc(s.reportPath)}</code></p>`);
  const refresh = s.step === "done" || s.step === "failed" ? "" : `<meta http-equiv="refresh" content="${REFRESH_SECONDS}">`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">${refresh}<title>VTES bots: generation ${s.generation}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f;background:#fafafa}
h1{font-size:1.5rem;margin-bottom:.2rem}h2{font-size:1.1rem;margin:1.4rem 0 .3rem}.step{font-size:1.15rem;color:#0b5}
.bar{background:#ddd;border-radius:6px;height:14px}.bar div{background:#0b5;height:14px;border-radius:6px}
.bench{background:#fff;border:1px solid #ddd;border-radius:8px;padding:.6rem .8rem;margin:.5rem 0}.warn{color:#b30;font-weight:600}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.2rem .5rem;text-align:right}.small{color:#666;font-size:.85rem}</style></head>
<body><h1>Training the VTES bots: generation ${s.generation}</h1>
<p class="step">${esc(STEP_WORDS[s.step])}</p><p>${esc(s.message)}</p>
${rows.join("\n")}
<p class="small">Updated ${esc(s.updatedAt)}; started ${esc(s.startedAt)}.${refresh ? ` This page reloads itself every ${REFRESH_SECONDS} seconds.` : ""}</p>
<script type="application/json" id="status">${JSON.stringify(s).replace(/</g, "\\u003c")}</script>
</body></html>
`;
}

/** Write the page atomically (a reader never sees half a file). Best effort: on Windows the rename fails with
 *  EPERM while a browser or a scanner holds the page open, and that once killed a whole generation run after
 *  16 shards (gen-11, 2026-12-30). A progress page must never take a run down: a failed write is skipped, and
 *  the next progress tick writes the page again. */
export function writeLive(file: string, s: LiveStatus): boolean {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, renderLive(s));
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** Read the status back out of a page this module wrote (null when there is none). */
export function readLive(file: string): LiveStatus | null {
  try {
    const m = /<script type="application\/json" id="status">([\s\S]*?)<\/script>/.exec(readFileSync(file, "utf-8"));
    return m ? (JSON.parse(m[1]!) as LiveStatus) : null;
  } catch {
    return null;
  }
}

/** The run died with an error: say so on the page, so the owner does not wait for a page that will never change. */
export function markFailed(file: string, message: string, now: Date = new Date()): void {
  const s = readLive(file);
  if (!s) return;
  writeLive(file, { ...s, step: "failed", message: `The run failed: ${message} Nothing already written is lost; fix the problem and run the same command again.`, updatedAt: now.toISOString() });
}
