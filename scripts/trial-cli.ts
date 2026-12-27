/**
 * THE MODEL TRIAL COMMAND (openspec boty-2-liga, task 4.9).
 *
 *   npm run bots:trial -- --models a,b,c --deals 100 --seed 7
 *   npm run bots:trial -- --models a,b,c --pilot            one game per model, prints the estimate only
 *   npm run bots:trial -- --models a --deals 200 --seed 7   the same trial, extended: only deals 101-200 are played
 *
 * The same core as the lab's panel (src/ui/model-trial.ts), so one seed plays
 * the same tables in both. Every game of the run goes through ONE provider
 * client, so the pacing per model and per key holds across them. Results are
 * written to `<dir>/trial-seed-<seed>.json` after every finished game and
 * every few answers, atomically; run the same command again to resume.
 *
 * Nothing that reaches a screen or a file holds the key, the address or any
 * text the provider wrote: only counts, model names and our own sentences.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LLM_MODEL_NAME, type LlmTransport } from "../src/ai/llm-types.ts";
import {
  estimateFromStore, MAX_TRIAL_TABLES, TABLE_DEALS, runTrial, trialDealsVersion, trialTableDeal, trialTablesVersion, type TrialEvent, type TrialGameContext,
} from "../src/ui/model-trial.ts";
import { estimateWords, formatDuration, formatTrialReport, trialReport } from "../src/ui/model-trial-report.ts";
import { TRIAL_DEADLINE_MS, TRIAL_PARALLEL, parseStore, type TrialStorage } from "../src/ui/model-trial-store.ts";
import { nodeLlm } from "./llm/transport.ts";
import type { Agent } from "../src/engine/agent.ts";

export const DEFAULT_TRIAL_SEED = 4242;
export const DEFAULT_TRIAL_DEALS = 100;

export interface TrialCliIo {
  cwd: string;
  out(line: string): void;
  err(line: string): void;
  /** The provider. Left out, it is read from `.env.local` and the shell; a test hands in a stub. */
  llm?: { transport: LlmTransport; rpm: number | null; /** A test's stub that needs to see the game it serves. */ factory?: (ctx: TrialGameContext) => LlmTransport } | null | undefined;
  signal?: AbortSignal;
  /** The four other seats (default plain Balanced): see `TrialDeps.opponent`. */
  opponent?: (seed: number) => Agent;
}

interface Options {
  models: string[];
  deals: number;
  /** Rotating tables to play, or 0 for random deals. */
  tables: number;
  seed: number;
  parallel: number;
  deadlineMs: number;
  pilot: boolean;
  fresh: boolean;
  dir: string;
  hints?: boolean;
  /** A named engine that plans each round. */
  strategist?: string;
}

export const USAGE = [
  "Usage: npm run bots:trial -- --models a,b,c [--deals 100] [--seed 4242] [--parallel 4] [--timeout 600] [--pilot] [--fresh] [--dir trials]",
  "  --models    model names at the provider, comma-separated, played in this order",
  `  --deals     deals to play (default ${DEFAULT_TRIAL_DEALS}); a larger number than before extends a finished trial`,
  `  --tables    play this many rotating tables (1-${MAX_TRIAL_TABLES}) of verified precons instead of random deals: five games each, the model in every seat once`,
  `  --seed      the seed of the deals (default ${DEFAULT_TRIAL_SEED}); the lab plays the same tables for the same seed`,
  `  --parallel  games of a model at once (default ${TRIAL_PARALLEL}); the results do not depend on it`,
  `  --timeout   seconds one request may take before it is given up (default ${TRIAL_DEADLINE_MS / 1000})`,
  "  --pilot     play one game per model and print the estimate only",
  "  --fresh     forget the stored results of this seed first",
  "  --dir       where results are kept (default trials)",
  "  --hints     add computed facts, option descriptions and a short strategy to the model under test",
  "  --strategist name of an engine (VTES_LLM_ENGINES) that plans each round for the model under test",
].join("\n");

const VALUE_FLAGS = new Set(["models", "deals", "tables", "seed", "parallel", "timeout", "dir", "strategist"]);
const SWITCHES = new Set(["pilot", "fresh", "help", "hints"]);

/** The options in `argv`, or why they are not usable. */
export function parseTrialArgs(argv: string[]): { ok: true; options: Options } | { ok: false; error: string } | { ok: "help" } {
  const values = new Map<string, string>();
  const switches = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) return { ok: false, error: `Unexpected "${arg}".` };
    const name = arg.slice(2);
    if (SWITCHES.has(name)) { switches.add(name); continue; }
    if (!VALUE_FLAGS.has(name)) return { ok: false, error: `Unknown option --${name}.` };
    const value = argv[++i];
    if (value === undefined || value.startsWith("--")) return { ok: false, error: `--${name} needs a value.` };
    values.set(name, value);
  }
  if (switches.has("help")) return { ok: "help" };
  const whole = (name: string, fallback: number, min: number, max: number): number | string => {
    const raw = values.get(name);
    if (raw === undefined) return fallback;
    const n = Number(raw);
    return Number.isInteger(n) && n >= min && n <= max ? n : `--${name} must be a whole number from ${min} to ${max}.`;
  };
  const models = (values.get("models") ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  if (models.length === 0) return { ok: false, error: "--models is required: the model names at the provider, comma-separated." };
  for (const m of models) if (!LLM_MODEL_NAME.test(m)) return { ok: false, error: `"${m}" is not a valid model name.` };
  if (new Set(models).size !== models.length) return { ok: false, error: "--models names a model twice." };
  const deals = whole("deals", DEFAULT_TRIAL_DEALS, 1, 1000), seed = whole("seed", DEFAULT_TRIAL_SEED, -2_147_483_648, 2_147_483_647);
  const parallel = whole("parallel", TRIAL_PARALLEL, 1, 16), timeout = whole("timeout", TRIAL_DEADLINE_MS / 1000, 30, 3600);
  if (values.has("tables") && values.has("deals")) return { ok: false, error: "Give --deals or --tables, not both." };
  const tables = whole("tables", 0, 1, MAX_TRIAL_TABLES);
  for (const v of [tables, deals, seed, parallel, timeout]) if (typeof v === "string") return { ok: false, error: v };
  return {
    ok: true,
    options: {
      models, deals: tables ? (tables as number) * TABLE_DEALS : deals as number, tables: tables as number, seed: seed as number, parallel: parallel as number, deadlineMs: (timeout as number) * 1000,
      pilot: switches.has("pilot"), fresh: switches.has("fresh"), dir: values.get("dir") ?? "trials",
      ...(switches.has("hints") ? { hints: true } : {}), ...(values.has("strategist") ? { strategist: values.get("strategist")! } : {}),
    },
  };
}

/** A JSON file written whole and atomically: a crash leaves the old file or the new one, never half. */
export function fileStorage(file: string): TrialStorage {
  return {
    load: () => (existsSync(file) ? readFileSync(file, "utf8") : null),
    save: (text) => {
      mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      writeFileSync(temp, text, "utf8");
      renameSync(temp, file);
    },
  };
}

function progressLine(e: Extract<TrialEvent, { type: "game" }>): string {
  const outcome = e.outcome === "done" ? "finished" : e.outcome === "failed" ? "stopped on a failed request" : e.outcome === "over-cap" ? "stopped over the choice limit" : e.outcome === "cancelled" ? "cancelled" : "ended on an error";
  const left = e.etaMs !== null ? `, about ${formatDuration(e.etaMs)} left` : "";
  const answer = e.meanAnswerMs !== null ? `${(e.meanAnswerMs / 1000).toFixed(1)} s` : "-";
  const why = e.reason && e.outcome !== "done" ? ` (${e.reason})` : "";
  return `[${e.model}] deal ${e.deal + 1} ${outcome}${why}: ${e.finished} of ${e.total} games done, ${e.failed} failed, mean answer ${answer}${left}`;
}

/** Run the command. Returns the exit code. */
export async function trialMain(argv: string[], io: TrialCliIo): Promise<number> {
  const parsed = parseTrialArgs(argv);
  if (parsed.ok === "help") { io.out(USAGE); return 0; }
  if (!parsed.ok) { io.err(parsed.error); io.err(USAGE); return 1; }
  const o = parsed.options;

  let llm = io.llm;
  if (llm === undefined) {
    const node = nodeLlm(io.cwd);
    // A missing planner would not fail a game, only leave it unplanned: refuse before anything is played.
    if (o.strategist && !node.loaded.config?.engines.some((e) => e.name === o.strategist)) {
      for (const problem of node.loaded.problems) io.err(problem);
      io.err(`The strategist engine "${o.strategist}" is not set up in .env.local.`);
      return 1;
    }
    // A trial asks the default engine (one model, no backups): named engines alone cannot run it.
    if (node.client && node.loaded.config?.baseUrl) llm = { transport: node.transport, rpm: node.loaded.config.rpm };
    else {
      llm = null;
      if (node.client) io.err("A trial needs the default engine (VTES_LLM_BASE_URL and VTES_LLM_MODEL).");
      for (const problem of node.loaded.problems) io.err(problem);
    }
  }
  if (!llm) {
    io.err("No language-model provider is configured, so a trial cannot start. Follow docs/llm-provider-setup.md to create .env.local.");
    return 1;
  }
  const transport = llm.transport;
  const factory = llm.factory ?? ((_ctx: TrialGameContext) => transport);
  const rpm = llm.rpm;

  const file = path.resolve(io.cwd, o.dir, `trial-${o.tables ? "tables-" : ""}seed-${o.seed}.json`);
  if (o.fresh && existsSync(file)) rmSync(file);
  const storage = fileStorage(file);
  const resumed = parseStore(storage.load() as string | null, o.seed, o.tables ? trialTablesVersion() : trialDealsVersion());
  io.out(`${o.pilot ? "Pilot" : "Model trial"}: ${o.models.length} model${o.models.length === 1 ? "" : "s"}, ${o.pilot || o.deals === 1 ? "1 deal" : `${o.deals} deals`}, seed ${o.seed}, ${o.parallel} games at once, ${o.deadlineMs / 1000} s per request.`);
  io.out(resumed ? `Results so far are in ${path.relative(io.cwd, file) || file}; the missing games are played.` : `Results will be kept in ${path.relative(io.cwd, file) || file}; run the same command again to resume.`);

  for (let t = 0; t < o.tables; t++) {
    io.out(`Table ${t + 1}: ${trialTableDeal(o.seed, t * TABLE_DEALS).precons.map((p) => `${p.name} (${p.set})`).join(", ")}; the model plays each of them once.`);
  }

  const controller = new AbortController();
  const stop = (): void => controller.abort();
  io.signal?.addEventListener("abort", stop, { once: true });
  const onSigint = (): void => { io.out("Stopping: the games in progress keep their answers. Run the same command again to resume."); stop(); };
  process.once("SIGINT", onSigint);

  let balancedDone = 0;
  try {
    const run = await runTrial(
      { models: o.models, deals: o.pilot ? 1 : o.deals, seed: o.seed, tables: o.tables > 0, parallel: o.parallel, deadlineMs: o.deadlineMs, ...(o.hints ? { hints: true } : {}), ...(o.strategist ? { strategist: o.strategist } : {}) },
      {
        // One client behind every game: pacing per model and per key holds across them.
        transport: factory,
        storage, signal: controller.signal,
        ...(io.opponent ? { opponent: io.opponent } : {}),
        onEvent: (e) => {
          if (e.type === "game" && e.model === "Balanced") {
            if (++balancedDone % 10 === 0 || balancedDone === e.total) io.out(`Balanced reference: ${balancedDone} of ${e.total} games done.`);
          } else if (e.type === "game") io.out(progressLine(e));
          else if (e.type === "phase") io.out(e.phase === "reference" ? `Balanced reference: ${e.missing} games to play.` : `${e.model}: ${e.missing} games to play.`);
          else if (e.type === "stopped") io.out(`[${e.model}] stopped: ${e.reason}`);
          else if (e.type === "replay-dropped") io.out(`[${e.model}] deal ${e.deal + 1}: a stored answer no longer fits, the game starts again.`);
        },
      },
    );
    if (run.cancelled) {
      io.out("Cancelled. The results so far are saved; run the same command again to resume.");
      return 130;
    }
    if (o.pilot) {
      io.out("");
      io.out(`Estimate for ${o.deals} deals:`);
      for (const model of o.models) {
        const e = estimateFromStore(run.store, model, o.deals, o.parallel, rpm);
        const ms = run.store.models[model];
        if (e) io.out(`  ${estimateWords(model, e)}`);
        else io.out(`  ${model}: the pilot game did not finish${ms?.partial[0]?.reason ? ` (${ms.partial[0].reason})` : ""}, so there is no estimate.`);
      }
      return 0;
    }
    io.out("");
    io.out(formatTrialReport(trialReport(run.store, { deals: o.deals, models: o.models })));
    io.out("");
    io.out(`Results file: ${path.relative(io.cwd, file) || file}`);
    return 0;
  } finally {
    process.off("SIGINT", onSigint);
    io.signal?.removeEventListener("abort", stop);
  }
}
