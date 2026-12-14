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
 *
 * There is no `VITE_` prefix on purpose: Vite exposes only `VITE_*` to the
 * browser bundle, so none of this can reach it. The key leaves this module only
 * inside `LlmConfig`, which the provider client reads and nothing else may print.
 */

import { loadEnv } from "vite";
import { LLM_MODEL_NAME, type LlmPublicStatus, type LlmRole } from "../../src/ai/llm-types.ts";

export interface LlmConfig {
  /** http or https, no credentials, no query, no trailing slash. */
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
  /** Where cut-off answers are kept; null keeps none. */
  cutDir: string | null;
}

export interface LlmConfigResult {
  /** Null when no provider is configured, or the configuration is unusable. */
  config: LlmConfig | null;
  /** Why the configuration is unusable, in words that never include a value. */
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

/** Turn the raw variables into a configuration, or say what is wrong with them. */
export function resolveLlmConfig(env: Record<string, string | undefined>): LlmConfigResult {
  const problems: string[] = [];
  const text = (name: string): string => (env[name] ?? "").trim();
  const rawBase = text("VTES_LLM_BASE_URL");
  if (rawBase === "") return { config: null, problems: [] };

  let baseUrl = "";
  try {
    const url = new URL(rawBase);
    if (url.protocol !== "http:" && url.protocol !== "https:") problems.push("VTES_LLM_BASE_URL must start with http:// or https://.");
    else if (url.username || url.password) problems.push("VTES_LLM_BASE_URL must not contain a user name or password; use VTES_LLM_API_KEY.");
    else if (url.search || url.hash) problems.push("VTES_LLM_BASE_URL must not contain a query or a fragment.");
    else baseUrl = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    problems.push("VTES_LLM_BASE_URL is not a valid address.");
  }

  const defaultModel = text("VTES_LLM_MODEL");
  if (defaultModel === "") problems.push("VTES_LLM_MODEL is missing.");
  else if (!LLM_MODEL_NAME.test(defaultModel)) problems.push("VTES_LLM_MODEL is not a valid model name.");

  const roleModels: Partial<Record<LlmRole, string>> = {};
  for (const [role, name] of [["strategist", "VTES_LLM_MODEL_STRATEGIST"], ["playbook", "VTES_LLM_MODEL_PLAYBOOK"]] as const) {
    const value = text(name);
    if (value === "") continue;
    if (LLM_MODEL_NAME.test(value)) roleModels[role] = value;
    else problems.push(`${name} is not a valid model name.`);
  }

  const fallbackModels: string[] = [];
  for (const piece of text("VTES_LLM_FALLBACK_MODELS").split(",")) {
    const value = piece.trim();
    if (value === "") continue;
    if (!LLM_MODEL_NAME.test(value)) problems.push("VTES_LLM_FALLBACK_MODELS names an invalid model.");
    else if (!fallbackModels.includes(value)) fallbackModels.push(value);
  }

  const rpm = positiveInt(env["VTES_LLM_RPM"], DEFAULT_RPM, 1, 6000, "VTES_LLM_RPM", problems)!;
  const rpmTotal = positiveInt(env["VTES_LLM_RPM_TOTAL"], null, 1, 6000, "VTES_LLM_RPM_TOTAL", problems);
  const timeoutMs = positiveInt(env["VTES_LLM_TIMEOUT_MS"], DEFAULT_TIMEOUT_MS, 1000, 3_600_000, "VTES_LLM_TIMEOUT_MS", problems)!;
  const tryTimeoutMs = positiveInt(env["VTES_LLM_TRY_TIMEOUT_MS"], null, 1000, 3_600_000, "VTES_LLM_TRY_TIMEOUT_MS", problems);
  const maxTokens = positiveInt(env["VTES_LLM_MAX_TOKENS"], DEFAULT_MAX_TOKENS, 256, 1_000_000, "VTES_LLM_MAX_TOKENS", problems)!;
  const providerOrder = text("VTES_LLM_PROVIDER_ORDER").split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (providerOrder.some((s) => !/^[\w./-]{1,60}$/.test(s))) problems.push("VTES_LLM_PROVIDER_ORDER names an invalid provider.");
  const cutDir = text("VTES_LLM_CUT_DIR") || null;
  const key = (env["VTES_LLM_API_KEY"] ?? "").trim();

  if (problems.length > 0) return { config: null, problems };
  return {
    config: { baseUrl, apiKey: key === "" ? null : key, defaultModel, roleModels, fallbackModels, rpm, rpmTotal, timeoutMs, tryTimeoutMs, maxTokens, providerOrder, cutDir },
    problems,
  };
}

/** The model a role uses: a valid override, else the role's own, else the default. */
export function modelForRole(config: LlmConfig, role: LlmRole, override?: string | null): string {
  if (override && LLM_MODEL_NAME.test(override)) return override;
  return config.roleModels[role] ?? config.defaultModel;
}

/** The models to ask for a request, in order: the main one, then the backups. */
export function modelChain(config: LlmConfig, role: LlmRole, override?: string | null, noBackup = false): string[] {
  const main = modelForRole(config, role, override);
  return noBackup ? [main] : [main, ...config.fallbackModels.filter((m) => m !== main)];
}

export function publicStatus(result: LlmConfigResult, overrides: Partial<Record<LlmRole, string | null>> = {}): LlmPublicStatus {
  const { config, problems } = result;
  if (!config) return { configured: false, host: null, hasKey: false, roles: { strategist: null, playbook: null }, fallbackModels: [], problems };
  return {
    configured: true,
    host: new URL(config.baseUrl).host,
    hasKey: config.apiKey !== null,
    roles: { strategist: modelForRole(config, "strategist", overrides.strategist), playbook: modelForRole(config, "playbook", overrides.playbook) },
    fallbackModels: config.fallbackModels,
    problems,
    rpm: config.rpm,
  };
}

/** `text` with every copy of the key removed. A key too short to be one is ignored. */
export function scrubSecret(text: string, secret: string | null | undefined): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join("[key]");
}
