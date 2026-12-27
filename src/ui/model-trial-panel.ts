/**
 * THE "MODEL TRIAL" PANEL of the AI Training Lab (openspec boty-2-liga, task 4.9).
 *
 * A self-contained piece of the lab: the model list, deals, seed, the estimate
 * from one pilot game, progress per model, cancel, resume, extend and the
 * report. It runs the trial core (`model-trial.ts`) in a worker and keeps the
 * results in the browser's storage, one entry per seed, written after every
 * game the worker finishes and every few answers; the command line plays the
 * same tables for the same seed from a file.
 *
 * It only says what the core says. It holds no key (the bridge does), and a
 * build with no bridge, or a dev server with no provider, shows that and
 * starts nothing.
 */

import { llmBridgeAvailable, llmBridgeStatus } from "../ai/llm-browser-transport.ts";
import { LLM_MODEL_NAME, type LlmPublicStatus } from "../ai/llm-types.ts";
import type { TrialEvent } from "./model-trial.ts";
import { estimateWords, formatDuration, trialReport } from "./model-trial-report.ts";
import { estimateFromStore, readStoreText, type TrialStore } from "./model-trial-store.ts";
import { trialEstimateHtml, trialEstimateTable, trialReportHtml } from "./model-trial-view.ts";
import type { TrialWorkerIn, TrialWorkerOut } from "./model-trial-worker.ts";

const PREFS_KEY = "vtes.modelTrial.prefs";
const storeKey = (seed: number): string => `vtes.modelTrial.store.${seed}`;

/** What the owner typed, kept across reloads. */
export interface TrialPrefs {
  models: string;
  deals: number;
  seed: number;
  /** Games of a model at once. */
  parallel: number;
  /** One request's deadline, in seconds. */
  deadlineSeconds: number;
  /** The deals of the last run that was started (a resume goes on with it). */
  runDeals?: number;
}

export const DEFAULT_PREFS: TrialPrefs = { models: "", deals: 100, seed: 4242, parallel: 4, deadlineSeconds: 600 };

/** At most this many games run at once from the lab: a browser keeps only six connections to the dev server. */
export const LAB_MAX_PARALLEL = 6;

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface PanelHooks {
  repaint(): void;
  /** Another lab run is going: starting a trial now would only slow both. */
  busy(): boolean;
}

type RunKind = "pilot" | "start" | "resume" | "extend";

function readStorage(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** The models in a typed list: one per line or comma-separated, duplicates dropped. */
export function parseModelList(text: string): string[] {
  return [...new Set(text.split(/[\n,]/).map((m) => m.trim()).filter(Boolean))];
}

export class ModelTrialPanel {
  prefs: TrialPrefs;
  private status: LlmPublicStatus | null | undefined;
  private asked = false;
  private running = false;
  private worker: Worker | null = null;
  private message = "";
  private forgetArmed = false;
  /** The latest game event of each model, for the time left. */
  private latest = new Map<string, Extract<TrialEvent, { type: "game" }>>();
  private activeDeals = 0;

  constructor(private readonly hooks: PanelHooks) {
    let saved: Partial<TrialPrefs> = {};
    try { saved = JSON.parse(readStorage(PREFS_KEY) ?? "{}") as Partial<TrialPrefs>; } catch { /* a damaged entry is forgotten */ }
    const whole = (v: unknown, fallback: number, min: number, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback);
    this.prefs = {
      models: typeof saved.models === "string" ? saved.models : DEFAULT_PREFS.models,
      deals: whole(saved.deals, DEFAULT_PREFS.deals, 1, 1000),
      seed: whole(saved.seed, DEFAULT_PREFS.seed, -2_147_483_648, 2_147_483_647),
      parallel: whole(saved.parallel, DEFAULT_PREFS.parallel, 1, LAB_MAX_PARALLEL),
      deadlineSeconds: whole(saved.deadlineSeconds, DEFAULT_PREFS.deadlineSeconds, 30, 3600),
      ...(typeof saved.runDeals === "number" && Number.isInteger(saved.runDeals) && saved.runDeals >= 1 ? { runDeals: saved.runDeals } : {}),
    };
  }

  get isRunning(): boolean { return this.running; }

  private savePrefs(): void {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch { /* storage full or off: the typed values still work */ }
  }

  private store(): TrialStore | null {
    const store = readStoreText(readStorage(storeKey(this.prefs.seed)));
    return store && store.seed === this.prefs.seed ? store : null;
  }

  private models(): string[] { return parseModelList(this.prefs.models); }

  /** The first problem with what was typed, or null. */
  private problem(): string | null {
    const models = this.models();
    if (models.length === 0) return "Enter at least one model name.";
    const bad = models.find((m) => !LLM_MODEL_NAME.test(m));
    if (bad) return `"${bad}" is not a valid model name.`;
    return null;
  }

  private async refreshStatus(): Promise<void> {
    this.status = llmBridgeAvailable() ? await llmBridgeStatus() : null;
    this.asked = true;
  }

  /** The provider's state is asked once, when the panel is first drawn. */
  private ensureStatus(): void {
    if (this.asked) return;
    this.asked = true;
    void this.refreshStatus().then(() => this.hooks.repaint());
  }

  private hasPilot(store: TrialStore | null, models: string[]): boolean {
    return !!store && models.length > 0 && models.every((m) => Object.values(store.models[m]?.games ?? {}).some((g) => g.status === "done"));
  }

  /** Which buttons may be pressed now. */
  private buttonStates(): { pilot: boolean; start: boolean; resume: boolean; extend: boolean; cancel: boolean; forget: boolean } {
    const store = this.store();
    const models = this.models();
    const locked = this.running || this.hooks.busy();
    const startable = !locked && this.status?.configured === true && !this.problem();
    const hasStored = !!store && models.some((m) => store.models[m]);
    return {
      pilot: startable,
      start: startable && this.hasPilot(store, models),
      resume: startable && hasStored,
      extend: startable && hasStored && this.prefs.deals > (this.prefs.runDeals ?? 0),
      cancel: this.running,
      forget: !locked && !!store,
    };
  }

  /** Bring the buttons in step with what was typed, without redrawing (a redraw under the pointer loses the click). */
  private refreshButtons(root: HTMLElement): void {
    const b = this.buttonStates();
    for (const [id, on] of Object.entries({ pilot: b.pilot, start: b.start, resume: b.resume, extend: b.extend, cancel: b.cancel, forget: b.forget })) {
      const el = root.querySelector<HTMLButtonElement>(`#trial-${id}`);
      if (el) el.disabled = !on;
    }
    const extend = root.querySelector<HTMLButtonElement>("#trial-extend");
    if (extend) extend.textContent = `Extend to ${this.prefs.deals} deals`;
  }

  // ---- drawing ----------------------------------------------------------------

  markup(): string {
    this.ensureStatus();
    const p = this.prefs;
    const store = this.store();
    const models = this.models();
    const locked = this.running || this.hooks.busy();
    const dis = locked ? " disabled" : "";
    const runDeals = p.runDeals ?? 0;
    const b = this.buttonStates();
    const off = (on: boolean): string => (on ? "" : " disabled");

    let providerLine: string;
    if (this.status === undefined) providerLine = "Checking the provider…";
    else if (this.status === null) providerLine = "Cloud language-model trials are not available in this build: they run from the dev server (npm run play) with a provider configured.";
    else if (!this.status.configured) providerLine = `No provider is configured, so a trial cannot start.${this.status.problems.length ? ` ${esc(this.status.problems.join(" "))}` : ""} See docs/llm-provider-setup.md.`;
    else providerLine = `Provider: ${esc(this.status.host ?? "unknown host")}${this.status.rpm ? `, ${this.status.rpm} requests a minute per model` : ""}. Each model is asked at every choice of its seat.`;

    // The estimate: one row per listed model that has a finished game.
    const rpm = this.status?.rpm ?? null;
    const estimates = store ? models.flatMap((m) => {
      const e = estimateFromStore(store, m, p.deals, p.parallel, rpm);
      return e && e.games > 0 ? [{ m, e }] : [];
    }) : [];
    const estimate = estimates.length > 0
      ? `<div class="sethead">Estimate for ${p.deals} deals</div>${trialEstimateTable(estimates.map(({ m, e }) => trialEstimateHtml(m, e)).join(""))}<p class="note">${estimates.length === 1 ? estimateWords(estimates[0]!.m, estimates[0]!.e) : `In all, about ${estimates.reduce((s, x) => s + x.e.requests, 0).toLocaleString("en-US")} requests and at least ${formatDuration(estimates.reduce((s, x) => s + x.e.totalMs, 0))} one model after another.`} Answers can take minutes, and a provider's free tier may limit them further.</p>`
      : `<p class="note dim">Play the pilot game first: one game per model, from which the number of requests and the time are estimated.</p>`;

    // Progress, from the stored results: the report table is the progress too.
    const shown = store && models.some((m) => store.models[m]) ? trialReport(store, { deals: this.running ? this.activeDeals : (runDeals || 1), models }) : null;
    const progress = shown
      ? `<div class="sethead">${this.running ? "Progress" : "Results"}</div>${this.running ? this.progressLines(shown.models.map((m) => m.name), shown) : ""}${trialReportHtml(shown)}`
      : "";

    return `<div class="supported trainer-compare trainer-trial"><div class="sethead">Model trial</div>
      <p class="note">Which cloud model plays well enough to build on? Each deal is a random table of five published precons. Balanced plays it in all five seats first; then each model plays the same deal from one seat, with Balanced in the other four, and makes every choice of that seat. The seat under test rotates. Whole games are slow: one game is dozens of answers, and an answer can take minutes.</p>
      <p class="note">${providerLine}</p>
      <div class="trainer-controls">
        <label class="field" style="grid-column: 1 / -1"><span>Models, as the provider names them (one per line or separated by commas, played in this order)</span><textarea id="trial-models" rows="4" spellcheck="false"${dis}>${esc(p.models)}</textarea></label>
        <label class="field"><span>Deals (1–1000)</span><input id="trial-deals" type="number" min="1" max="1000" value="${p.deals}"${dis} /></label>
        <label class="field"><span>Seed</span><input id="trial-seed" type="number" value="${p.seed}"${dis} /></label>
        <label class="field"><span>Games at once per model (1–${LAB_MAX_PARALLEL})</span><input id="trial-parallel" type="number" min="1" max="${LAB_MAX_PARALLEL}" value="${p.parallel}"${dis} /></label>
        <label class="field"><span>Seconds one request may take (30–3600)</span><input id="trial-deadline" type="number" min="30" max="3600" value="${p.deadlineSeconds}"${dis} /></label>
      </div>
      <div class="row">
        <button id="trial-pilot"${off(b.pilot)}>Pilot game (one per model)</button>
        <button id="trial-start" class="primary"${off(b.start)}>Start</button>
        <button id="trial-resume"${off(b.resume)}>Resume</button>
        <button id="trial-extend"${off(b.extend)}>Extend to ${p.deals} deals</button>
        <button id="trial-cancel"${off(b.cancel)}>Cancel</button>
        <button id="trial-forget" class="danger"${off(b.forget)}>${this.forgetArmed ? "Click again to forget" : "Forget results"}</button>
      </div>
      ${this.message ? `<p class="note">${esc(this.message)}</p>` : ""}
      ${estimate}${progress}
      <p class="note dim">Resume plays the missing games again, replaying the answers a stopped game already has without asking the model, and goes on from the request that failed. Extend plays only the deals after the earlier ones. A game with a request that failed after its deadline is set aside, never scored. A game that needs more than 400 model choices is not finished by the model. After the first 10 deals only reliability is judged: a model that cannot finish its games or fails too often is stopped. The same seed plays the same tables from the terminal: <code>npm run bots:trial</code>.</p>
    </div>`;
  }

  /** One line per model while a run goes: games done, failures and the time left. */
  private progressLines(names: string[], report: ReturnType<typeof trialReport>): string {
    const lines = names.map((name) => {
      const row = report.models.find((m) => m.name === name)!;
      const e = this.latest.get(name);
      const left = e?.etaMs != null ? `, about ${formatDuration(e.etaMs)} left` : "";
      const state = row.verdict === "eliminated" ? " (stopped)" : "";
      return `<li><b>${esc(name)}</b>${state}: ${row.played} of ${row.planned} games played${row.failedGames ? `, ${row.failedGames} set aside after a failed request` : ""}${row.overCap ? `, ${row.overCap} over the choice limit` : ""}${row.meanAnswerMs !== null ? `, mean answer ${(row.meanAnswerMs / 1000).toFixed(1)} s` : ""}${left}</li>`;
    }).join("");
    return `<ul>${lines}</ul><progress max="${report.models.length * report.deals}" value="${report.models.reduce((s, m) => s + m.played + m.overCap, 0)}"></progress>`;
  }

  // ---- wiring -----------------------------------------------------------------

  wire(root: HTMLElement): void {
    const num = (id: string): number => Number((root.querySelector<HTMLInputElement>(id))?.value);
    const bind = (id: string, apply: () => void): void => {
      const el = root.querySelector<HTMLElement>(id);
      el?.addEventListener("input", () => { apply(); this.savePrefs(); this.refreshButtons(root); });
    };
    bind("#trial-models", () => { this.prefs.models = root.querySelector<HTMLTextAreaElement>("#trial-models")?.value ?? ""; });
    bind("#trial-deals", () => { const n = num("#trial-deals"); if (Number.isInteger(n)) this.prefs.deals = Math.max(1, Math.min(1000, n)); });
    bind("#trial-seed", () => { const n = num("#trial-seed"); if (Number.isInteger(n)) { this.prefs.seed = n | 0; delete this.prefs.runDeals; } });
    bind("#trial-parallel", () => { const n = num("#trial-parallel"); if (Number.isInteger(n)) this.prefs.parallel = Math.max(1, Math.min(LAB_MAX_PARALLEL, n)); });
    bind("#trial-deadline", () => { const n = num("#trial-deadline"); if (Number.isInteger(n)) this.prefs.deadlineSeconds = Math.max(30, Math.min(3600, n)); });
    const click = (id: string, fn: () => void): void => { root.querySelector<HTMLElement>(id)?.addEventListener("click", fn); };
    click("#trial-pilot", () => void this.run("pilot"));
    click("#trial-start", () => void this.run("start"));
    click("#trial-resume", () => void this.run("resume"));
    click("#trial-extend", () => void this.run("extend"));
    click("#trial-cancel", () => this.cancel());
    click("#trial-forget", () => this.forget());
  }

  // ---- running ----------------------------------------------------------------

  /** Stop the games in progress; each keeps its answers so far. */
  cancel(): void {
    if (!this.running || !this.worker) return;
    this.worker.postMessage({ type: "cancel" } satisfies TrialWorkerIn);
    this.message = "Stopping: the games in progress are saving their answers…";
    this.hooks.repaint();
  }

  /** The lab was left: stop a run, which goes on saving what it has. */
  leave(): void {
    if (this.running) this.cancel();
  }

  private forget(): void {
    if (!this.forgetArmed) { this.forgetArmed = true; this.hooks.repaint(); return; }
    this.forgetArmed = false;
    try { localStorage.removeItem(storeKey(this.prefs.seed)); } catch { /* nothing to forget */ }
    delete this.prefs.runDeals;
    this.savePrefs();
    this.latest.clear();
    this.message = `Forgot the results of seed ${this.prefs.seed}.`;
    this.hooks.repaint();
  }

  private async run(kind: RunKind): Promise<void> {
    if (this.running || this.hooks.busy()) return;
    this.forgetArmed = false;
    const problem = this.problem();
    if (problem) { this.message = problem; this.hooks.repaint(); return; }
    await this.refreshStatus();
    if (this.status === null) { this.message = "Cloud language-model trials are not available in this build."; this.hooks.repaint(); return; }
    if (!this.status?.configured) { this.message = "No provider is configured, so a trial cannot start. See docs/llm-provider-setup.md."; this.hooks.repaint(); return; }

    const p = this.prefs;
    const models = this.models();
    const store = this.store();
    let deals = p.deals;
    if (kind === "pilot") deals = 1;
    else if (kind === "start" && !this.hasPilot(store, models)) { this.message = "Play the pilot game first, so the estimate can be shown before the run."; this.hooks.repaint(); return; }
    else if (kind === "resume") {
      if (!store) { this.message = "There is nothing to resume for this seed."; this.hooks.repaint(); return; }
      deals = p.runDeals ?? p.deals;
    } else if (kind === "extend") {
      if (!store || p.deals <= (p.runDeals ?? 0)) { this.message = "Enter a larger number of deals than the last run to extend it."; this.hooks.repaint(); return; }
    }
    if (kind !== "pilot") { p.runDeals = deals; this.savePrefs(); }

    let worker: Worker;
    try {
      worker = new Worker(new URL("./model-trial-worker.ts", import.meta.url), { type: "module" });
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The trial could not start.";
      this.hooks.repaint();
      return;
    }
    this.worker = worker;
    this.running = true;
    this.activeDeals = deals;
    this.latest.clear();
    this.message = kind === "pilot" ? "Playing one game per model…" : kind === "resume" ? "Resuming…" : kind === "extend" ? "Extending…" : "Running…";
    worker.onmessage = (event: MessageEvent<TrialWorkerOut>) => {
      if (this.worker !== worker) return;
      const out = event.data;
      if (out.type === "save") {
        try { localStorage.setItem(storeKey(p.seed), out.text); } catch { this.message = "The browser could not keep the results (its storage is full). Run the trial from the terminal instead."; }
      } else if (out.type === "event") {
        const e = out.event;
        if (e.type === "game" && e.model !== "Balanced") this.latest.set(e.model, e);
        else if (e.type === "stopped") this.message = `${e.model} stopped: ${e.reason}`;
        else if (e.type === "phase") this.message = e.phase === "reference" ? `Balanced reference: ${e.missing} games…` : `${e.model}: ${e.missing} games…`;
      } else {
        this.running = false;
        this.worker = null;
        worker.terminate();
        this.message = out.type === "error" ? out.error
          : out.cancelled ? "Stopped. The games in progress keep their answers; Resume goes on from there."
          : kind === "pilot" ? "The pilot game is finished. The estimate is below."
          : "Finished.";
      }
      this.hooks.repaint();
    };
    worker.onerror = (event) => {
      if (this.worker !== worker) return;
      this.message = `The trial stopped: ${event.message}`;
      this.running = false; this.worker = null; worker.terminate();
      this.hooks.repaint();
    };
    worker.postMessage({
      type: "run",
      config: { models, deals, seed: p.seed, parallel: p.parallel, deadlineMs: p.deadlineSeconds * 1000 },
      stored: readStorage(storeKey(p.seed)),
    } satisfies TrialWorkerIn);
    this.hooks.repaint();
  }
}
