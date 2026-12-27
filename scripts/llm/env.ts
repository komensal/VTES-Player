/**
 * THE LLM PROVIDER CONFIGURATION (openspec boty-2-liga, D7).
 *
 * One reader for the dev server and the command-line tools, so a setup that
 * works in one works in the other. Both go through Vite's own `loadEnv`, which
 * is what reads `.env.local` for the dev server: the file is parsed by the same
 * code, and a variable set in the shell wins over the file in both.
 *
 *   VTES_LLM_BASE_URL            http(s) endpoint speaking OpenAI chat completions
 *   VTES_LLM_MODEL               the default model
 *   VTES_LLM_MODEL_STRATEGIST    optional, for the strategist role
 *   VTES_LLM_MODEL_TACTICIAN     optional, for the tactician role
 *   VTES_LLM_MODEL_PLAYBOOK      optional, for the playbook role
 *   VTES_LLM_FALLBACK_MODELS     optional, comma-separated, in order
 *   VTES_LLM_API_KEY             optional for a local server
 *   VTES_LLM_RPM                 requests per minute per model (default 30)
 *   VTES_LLM_RPM_TOTAL           optional, requests per minute for the whole base URL
 *   VTES_LLM_TIMEOUT_MS          overall deadline of one request (default 300000)
 *   VTES_LLM_TRY_TIMEOUT_MS      optional, the longest one try may take before it is cut and asked again
 *   VTES_LLM_MAX_TOKENS          token limit of one answer, reasoning included (default 24000)
 *   VTES_LLM_PROVIDER_ORDER      optional, OpenRouter only: comma-separated companies to ask, in order
 *   VTES_LLM_CUT_DIR             optional, a folder for the answers that were cut off (git must ignore it)
 *   VTES_LLM_API                 optional: `chat` (default) or `decisions`, Google's Decisions API
 *                                (base URL https://generativelanguage.googleapis.com/v1beta)
 *   VTES_LLM_TPM                 optional, input tokens per minute per model to stay within
 *
 * NAMED ENGINES (D7). The variables above describe the engine `default`. More
 * engines are listed in `VTES_LLM_ENGINES=muse,supervl` (lowercase letters,
 * digits, hyphens), and each one is described by
 *
 *   VTES_LLM_ENGINE_<NAME>_BASE_URL, _MODEL   required
 *   VTES_LLM_ENGINE_<NAME>_API_KEY            optional; never taken from VTES_LLM_API_KEY
 *   VTES_LLM_ENGINE_<NAME>_PAID               optional, 1 or true
 *   VTES_LLM_ENGINE_<NAME>_LABEL              optional, what the screens call it
 *   VTES_LLM_ENGINE_<NAME>_RPM, _RPM_TOTAL, _PROVIDER_ORDER, _MAX_TOKENS, _TRY_TIMEOUT_MS
 *                                             optional, each falling back to the global variable
 *
 * where <NAME> is the name upper-cased with `-` as `_`. A faulty engine is left
 * out with a message that names it; the others work. Role models and backup
 * models belong to the default engine only.
 *
 * There is no `VITE_` prefix on purpose: Vite exposes only `VITE_*` to the
 * browser bundle, so none of this can reach it. The key leaves this module only
 * inside `LlmConfig`, which the provider client reads and nothing else may print.
 */

import { loadEnv } from "vite";
import {
  LLM_DEFAULT_ENGINE, LLM_ENGINE_NAME, LLM_MODEL_NAME,
  type LlmApi, type LlmEngineInfo, type LlmPublicStatus, type LlmRole,
} from "../../src/ai/llm-types.ts";

/** One provider endpoint with its model and key: the default engine, or a named one. */
export interface LlmEngine {
  name: string;
  /** What screens call it; the name when none is set. */
  label: string;
  /** http or https, no credentials, no query, no trailing slash. */
  baseUrl: string;
  /** Null for a local server that needs none. Sent only to `baseUrl`. */
  apiKey: string | null;
  model: string;
  paid: boolean;
  rpm: number;
  rpmTotal: number | null;
  /** Longest one HTTP try may take; null leaves only the overall deadline. */
  tryTimeoutMs: number | null;
  maxTokens: number;
  /** OpenRouter's `provider.order`; empty sends nothing and lets it choose. */
  providerOrder: string[];
  /** Absent means chat completions. */
  api?: LlmApi;
  /** Input tokens per minute per model; absent means no limit of ours. */
  tpm?: number;
  /** A text file (the rulebook) sent before every decision; `decisions` only (VTES_LLM_REFERENCE). */
  referenceFile?: string;
}

/**
 * The flat fields describe the engine `default` (an empty `baseUrl` and
 * `defaultModel` when only named engines are set up); `engines` holds the named ones.
 */
export interface LlmConfig {
  /** http or https, no credentials, no query, no trailing slash. "" when there is no default engine. */
  baseUrl: string;
  /** Null for a local server that needs none. */
  apiKey: string | null;
  defaultModel: string;
  roleModels: Partial<Record<LlmRole, string>>;
  fallbackModels: string[];
  rpm: number;
  rpmTotal: number | null;
  timeoutMs: number;
  /** Longest one HTTP try may take; null leaves only the overall deadline. */
  tryTimeoutMs: number | null;
  maxTokens: number;
  /** OpenRouter's `provider.order`; empty sends nothing and lets it choose. */
  providerOrder: string[];
  /** The default engine's protocol and token limit (see `LlmEngine`). */
  api?: LlmApi;
  tpm?: number;
  referenceFile?: string;
  /** Where cut-off answers are kept; null keeps none. */
  cutDir: string | null;
  /** The named engines that are set up correctly. */
  engines: LlmEngine[];
}

export interface LlmConfigResult {
  /** Null when no engine is configured, or the configuration is unusable. */
  config: LlmConfig | null;
  /** Why an engine or the configuration is unusable, in words that never include a value. */
  problems: string[];
}

export const DEFAULT_RPM = 30;
export const DEFAULT_TIMEOUT_MS = 300_000;
/**
 * Reasoning counts towards it: with 8000, two of five candidate models were
 * cut off and lost the decision (measured 2026-12-13; answers used 300-4,600).
 */
export const DEFAULT_MAX_TOKENS = 24_000;

/** Only the `VTES_LLM_*` variables of an environment. */
export function llmEnvFrom(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith("VTES_LLM_") && typeof value === "string") out[key] = value;
  }
  return out;
}

/** The `VTES_LLM_*` variables of `.env.local` (and the shell) in `cwd`. */
export function loadLlmEnv(cwd: string = process.cwd(), mode = "development"): Record<string, string> {
  return llmEnvFrom(loadEnv(mode, cwd, "VTES_LLM_"));
}

export function loadLlmConfig(cwd: string = process.cwd()): LlmConfigResult {
  return resolveLlmConfig(loadLlmEnv(cwd));
}

function positiveInt(raw: string | undefined, fallback: number | null, min: number, max: number, name: string, problems: string[]): number | null {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    problems.push(`${name} must be a whole number from ${min} to ${max}.`);
    return fallback;
  }
  return n;
}

/** The environment variable of a named engine's setting. */
export function engineVar(engine: string, suffix: string): string {
  return `VTES_LLM_ENGINE_${engine.toUpperCase().replace(/-/g, "_")}_${suffix}`;
}

/**
 * Read one engine: the default (`name` null, today's variables) or a named one.
 * Returns null, with the problems pushed, when it is unusable. A named engine's
 * pacing settings fall back to the global variable; its address, model and key never do.
 */
function readEngine(env: Record<string, string | undefined>, name: string | null, problems: string[]): LlmEngine | null {
  const mine: string[] = [];
  const clean = (v: string | undefined): string => (v ?? "").trim();
  /** The variable that holds a setting for this engine, and its text. */
  const setting = (suffix: string, global: boolean): { variable: string; raw: string } => {
    if (name === null) return { variable: `VTES_LLM_${suffix}`, raw: clean(env[`VTES_LLM_${suffix}`]) };
    const own = engineVar(name, suffix);
    if (clean(env[own]) !== "" || !global) return { variable: own, raw: clean(env[own]) };
    return { variable: `VTES_LLM_${suffix}`, raw: clean(env[`VTES_LLM_${suffix}`]) };
  };

  const base = setting("BASE_URL", false);
  const key = setting("API_KEY", false);
  let baseUrl = "";
  if (base.raw === "") mine.push(`${base.variable} is missing.`);
  else {
    try {
      const url = new URL(base.raw);
      if (url.protocol !== "http:" && url.protocol !== "https:") mine.push(`${base.variable} must start with http:// or https://.`);
      else if (url.username || url.password) mine.push(`${base.variable} must not contain a user name or password; use ${key.variable}.`);
      else if (url.search || url.hash) mine.push(`${base.variable} must not contain a query or a fragment.`);
      else baseUrl = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    } catch {
      mine.push(`${base.variable} is not a valid address.`);
    }
  }

  const modelVar = setting("MODEL", false);
  if (modelVar.raw === "") mine.push(`${modelVar.variable} is missing.`);
  else if (!LLM_MODEL_NAME.test(modelVar.raw)) mine.push(`${modelVar.variable} is not a valid model name.`);

  const int = (suffix: string, fallback: number | null, min: number, max: number): number | null => {
    const s = setting(suffix, true);
    return positiveInt(s.raw, fallback, min, max, s.variable, mine);
  };
  const rpm = int("RPM", DEFAULT_RPM, 1, 6000)!;
  const rpmTotal = int("RPM_TOTAL", null, 1, 6000);
  const tryTimeoutMs = int("TRY_TIMEOUT_MS", null, 1000, 3_600_000);
  const maxTokens = int("MAX_TOKENS", DEFAULT_MAX_TOKENS, 256, 1_000_000)!;
  const order = setting("PROVIDER_ORDER", true);
  const providerOrder = order.raw.split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (providerOrder.some((s) => !/^[\w./-]{1,60}$/.test(s))) mine.push(`${order.variable} names an invalid provider.`);

  const tpm = int("TPM", null, 1000, 100_000_000);
  const apiVar = setting("API", false);
  if (apiVar.raw !== "" && apiVar.raw !== "chat" && apiVar.raw !== "decisions") mine.push(`${apiVar.variable} must be chat or decisions (or left out).`);

  const referenceFile = setting("REFERENCE", false).raw;

  let label = name ?? LLM_DEFAULT_ENGINE;
  let paid = false;
  if (name !== null) {
    const l = setting("LABEL", false);
    // Shown in the screens as text; no markup characters, no control characters.
    if (l.raw !== "") {
      if (l.raw.length > 40 || /[\u0000-\u001f<>&"]/.test(l.raw)) mine.push(`${l.variable} must be at most 40 characters, without < > & " or control characters.`);
      else label = l.raw;
    }
    const p = setting("PAID", false);
    if (p.raw !== "") {
      if (/^(1|true)$/i.test(p.raw)) paid = true;
      else if (!/^(0|false)$/i.test(p.raw)) mine.push(`${p.variable} must be 1 or true (or left out).`);
    }
  }

  if (mine.length > 0) {
    for (const m of mine) problems.push(name === null ? m : `Engine "${name}": ${m}`);
    return null;
  }
  return {
    name: name ?? LLM_DEFAULT_ENGINE, label, baseUrl, apiKey: key.raw === "" ? null : key.raw, model: modelVar.raw, paid,
    rpm, rpmTotal, tryTimeoutMs, maxTokens, providerOrder,
    ...(apiVar.raw === "decisions" ? { api: "decisions" as const } : {}),
    ...(tpm !== null ? { tpm } : {}),
    ...(referenceFile !== "" ? { referenceFile } : {}),
  };
}

type Protocol = { api?: LlmApi; tpm?: number; referenceFile?: string };

/** The optional protocol fields, copied only when set. */
function protocolOf(from: Protocol | null): Protocol {
  return {
    ...(from?.api !== undefined ? { api: from.api } : {}), ...(from?.tpm !== undefined ? { tpm: from.tpm } : {}),
    ...(from?.referenceFile !== undefined ? { referenceFile: from.referenceFile } : {}),
  };
}

/** Turn the raw variables into a configuration, or say what is wrong with them. */
export function resolveLlmConfig(env: Record<string, string | undefined>): LlmConfigResult {
  const problems: string[] = [];
  const text = (name: string): string => (env[name] ?? "").trim();

  // The default engine: today's variables. No base URL means it is not set up (no problem to report).
  const defaultEngine = text("VTES_LLM_BASE_URL") === "" ? null : readEngine(env, null, problems);

  // Per-role and backup models belong to the default engine.
  const roleModels: Partial<Record<LlmRole, string>> = {};
  const fallbackModels: string[] = [];
  if (text("VTES_LLM_BASE_URL") !== "") {
    for (const [role, name] of [["strategist", "VTES_LLM_MODEL_STRATEGIST"], ["tactician", "VTES_LLM_MODEL_TACTICIAN"], ["playbook", "VTES_LLM_MODEL_PLAYBOOK"]] as const) {
      const value = text(name);
      if (value === "") continue;
      if (LLM_MODEL_NAME.test(value)) roleModels[role] = value;
      else problems.push(`${name} is not a valid model name.`);
    }
    for (const piece of text("VTES_LLM_FALLBACK_MODELS").split(",")) {
      const value = piece.trim();
      if (value === "") continue;
      if (!LLM_MODEL_NAME.test(value)) problems.push("VTES_LLM_FALLBACK_MODELS names an invalid model.");
      else if (!fallbackModels.includes(value)) fallbackModels.push(value);
    }
  }

  // Named engines. A name that is wrong, or listed twice, leaves out that engine only.
  const listed = text("VTES_LLM_ENGINES").split(",").map((s) => s.trim()).filter((s) => s !== "");
  const named: LlmEngine[] = [];
  for (const name of new Set(listed)) {
    if (name === LLM_DEFAULT_ENGINE) problems.push(`Engine "${name}": this name is taken by the default engine (VTES_LLM_BASE_URL).`);
    else if (!LLM_ENGINE_NAME.test(name)) problems.push(`Engine "${name.slice(0, 40)}": a name may use only lowercase letters, digits and hyphens (up to 32).`);
    else if (listed.filter((n) => n === name).length > 1) problems.push(`Engine "${name}": it is listed more than once in VTES_LLM_ENGINES.`);
    else {
      const engine = readEngine(env, name, problems);
      if (engine) named.push(engine);
    }
  }

  const timeoutMs = positiveInt(env["VTES_LLM_TIMEOUT_MS"], DEFAULT_TIMEOUT_MS, 1000, 3_600_000, "VTES_LLM_TIMEOUT_MS", problems)!;
  const cutDir = text("VTES_LLM_CUT_DIR") || null;

  const unique = [...new Set(problems)];
  // The global deadline is shared, so a bad one makes the whole configuration unusable; so does having no engine left.
  if (unique.some((p) => p.startsWith("VTES_LLM_TIMEOUT_MS")) || (defaultEngine === null && named.length === 0)) return { config: null, problems: unique };
  const d = defaultEngine;
  return {
    config: {
      baseUrl: d?.baseUrl ?? "", apiKey: d?.apiKey ?? null, defaultModel: d?.model ?? "", roleModels, fallbackModels,
      rpm: d?.rpm ?? DEFAULT_RPM, rpmTotal: d?.rpmTotal ?? null, timeoutMs, tryTimeoutMs: d?.tryTimeoutMs ?? null,
      maxTokens: d?.maxTokens ?? DEFAULT_MAX_TOKENS, providerOrder: d?.providerOrder ?? [], ...protocolOf(d), cutDir, engines: named,
    },
    problems: unique,
  };
}

/** The default engine, built from the flat fields; null when only named engines are set up. */
export function defaultEngineOf(config: LlmConfig): LlmEngine | null {
  if (config.baseUrl === "") return null;
  return {
    name: LLM_DEFAULT_ENGINE, label: LLM_DEFAULT_ENGINE, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.defaultModel, paid: false,
    rpm: config.rpm, rpmTotal: config.rpmTotal, tryTimeoutMs: config.tryTimeoutMs, maxTokens: config.maxTokens, providerOrder: config.providerOrder,
    ...protocolOf(config),
  };
}

/** Every working engine, the default first. */
export function allEngines(config: LlmConfig): LlmEngine[] {
  const d = defaultEngineOf(config);
  return d ? [d, ...config.engines] : [...config.engines];
}

/**
 * The engine a request names. No name means the default engine; a name that
 * is not set up gives null, never another engine.
 */
export function engineOf(config: LlmConfig, name?: string | null): LlmEngine | null {
  if (name === undefined || name === null || name === LLM_DEFAULT_ENGINE) return defaultEngineOf(config);
  return config.engines.find((e) => e.name === name) ?? null;
}

/** Every key in a configuration, for scrubbing. */
export function allKeys(config: LlmConfig | null): string[] {
  if (!config) return [];
  return allEngines(config).flatMap((e) => (e.apiKey ? [e.apiKey] : []));
}

/** The model a role uses at the default engine: a valid override, else the role's own, else the default. */
export function modelForRole(config: LlmConfig, role: LlmRole, override?: string | null): string {
  if (override && LLM_MODEL_NAME.test(override)) return override;
  return config.roleModels[role] ?? config.defaultModel;
}

/**
 * The models to ask for a request, in order. At the default engine: the main
 * one, then the backups. At a named engine: its own model alone (or a valid
 * override of it, which a trial uses); role models and backups are the default's.
 */
export function modelChain(config: LlmConfig, role: LlmRole, override?: string | null, noBackup = false, engine?: string | null): string[] {
  if (engine !== undefined && engine !== null && engine !== LLM_DEFAULT_ENGINE) {
    const named = config.engines.find((e) => e.name === engine);
    return named ? [override && LLM_MODEL_NAME.test(override) ? override : named.model] : [];
  }
  const main = modelForRole(config, role, override);
  return noBackup ? [main] : [main, ...config.fallbackModels.filter((m) => m !== main)];
}

export function publicStatus(result: LlmConfigResult, overrides: Partial<Record<LlmRole, string | null>> = {}): LlmPublicStatus {
  const { config, problems } = result;
  if (!config) return { configured: false, engines: [], host: null, hasKey: false, roles: { strategist: null, tactician: null, playbook: null }, fallbackModels: [], problems };
  // Names, labels, models and marks only: no key and no address.
  const engines: LlmEngineInfo[] = allEngines(config).map((e) => ({ name: e.name, label: e.label, model: e.model, paid: e.paid, hasKey: e.apiKey !== null, rpm: e.rpm }));
  const hasDefault = config.baseUrl !== "";
  return {
    configured: true,
    engines,
    host: hasDefault ? new URL(config.baseUrl).host : null,
    hasKey: hasDefault && config.apiKey !== null,
    roles: hasDefault
      ? { strategist: modelForRole(config, "strategist", overrides.strategist), tactician: modelForRole(config, "tactician", overrides.tactician), playbook: modelForRole(config, "playbook", overrides.playbook) }
      : { strategist: null, tactician: null, playbook: null },
    fallbackModels: config.fallbackModels,
    problems,
    ...(hasDefault ? { rpm: config.rpm } : {}),
  };
}

/** `text` with every copy of the key (or of each of several keys) removed. A key too short to be one is ignored. */
export function scrubSecret(text: string, secret: string | null | undefined | readonly (string | null | undefined)[]): string {
  const secrets = (Array.isArray(secret) ? secret : [secret]) as readonly (string | null | undefined)[];
  // Longest first, so a key that contains another is removed whole.
  const keys = secrets.filter((s): s is string => !!s && s.length >= 4).sort((a, b) => b.length - a.length);
  let out = text;
  for (const k of keys) out = out.split(k).join("[key]");
  return out;
}
