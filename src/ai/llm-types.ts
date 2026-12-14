/**
 * What a language-model request and its answer look like, on both sides of
 * the local bridge (openspec boty-2-liga, D7).
 *
 * Pure types and one pure helper: no DOM, no network, no Node. The provider
 * client (`scripts/llm/client.ts`) produces these, the bridge carries them as
 * JSON, and the browser-side agents consume them, so every field is plain data.
 *
 * NOTHING HERE MAY HOLD A SECRET. An answer names its model and says what went
 * wrong in a short fixed sentence of ours; it never carries a provider's own
 * text, because that text can echo an account id or the key.
 */

/** What the model is being asked to do. Each role may have its own model. */
export type LlmRole = "strategist" | "playbook";

export const LLM_ROLES: readonly LlmRole[] = ["strategist", "playbook"];

/** A model name as the provider spells it, e.g. `nvidia/nemotron-3-ultra`. */
export const LLM_MODEL_NAME = /^[a-zA-Z0-9_.:/-]{1,120}$/;

/** A JSON schema the answer must match (the subset `validateJson` reads). */
export interface LlmSchema {
  /** Letters, digits, `_` and `-` only: some providers insist on it. */
  name: string;
  schema: Record<string, unknown>;
}

export interface LlmChatRequest {
  role: LlmRole;
  /** What kind of bot asks (a label for the counters, e.g. `direct`). */
  kind?: string;
  system?: string;
  prompt: string;
  schema: LlmSchema;
  /** Overrides the role's model (a trial names the model under test). */
  model?: string;
  /** Measurements switch the backup models off: a score belongs to one model. */
  noBackup?: boolean;
  /** Includes reasoning, which counts towards it. Defaults to a generous cap. */
  maxTokens?: number;
  /**
   * This request's own overall deadline in ms, in place of the configured one.
   * A trial sets it (default 600 s), because a slow model needs minutes and
   * the deadline that suits play at the table would lose its decisions.
   */
  timeoutMs?: number;
  /**
   * Keep trying through the provider's own unreliability until the deadline:
   * overload, 5xx, 404 and dropped connections are retried with backoff
   * (30 s at most between tries) instead of after three tries. A trial sets
   * it, because one failed request would cost a whole game of ~70 answers.
   */
  patient?: boolean;
}

/** Why a request failed. One short fixed sentence per code, never provider text. */
export type LlmErrorCode =
  | "not_configured"
  | "key_rejected"
  | "model_unavailable"
  | "overloaded"
  | "timeout"
  | "network"
  | "redirect"
  | "truncated"
  | "invalid_answer"
  | "too_large"
  | "bad_request"
  | "provider_error"
  | "aborted"
  | "unavailable_here";

export const LLM_ERROR_TEXT: Record<LlmErrorCode, string> = {
  not_configured: "No language-model provider is configured.",
  key_rejected: "The provider rejected the API key.",
  model_unavailable: "The provider does not offer this model right now.",
  overloaded: "The provider is overloaded or limiting requests.",
  timeout: "The provider did not answer in time.",
  network: "The provider could not be reached.",
  redirect: "The provider answered with a redirect, which is refused.",
  truncated: "The answer was cut off at the token limit.",
  invalid_answer: "The model gave no valid answer.",
  too_large: "The answer was larger than the allowed size.",
  bad_request: "The provider refused the request.",
  provider_error: "The provider reported an error.",
  aborted: "The request was cancelled.",
  unavailable_here: "Language-model bots are not available in this build.",
};

/** One model's part in one request. */
export interface LlmAttempt {
  model: string;
  ok: boolean;
  /** Set when `ok` is false. */
  error?: LlmErrorCode;
  /** Extra HTTP requests this model needed (backoff, malformed answers, schema downgrade). */
  retries: number;
  /** Answers cut off at the token limit or at one try's time; set when there were any. */
  cut?: number;
  /** Time spent on this model, waiting included. */
  latencyMs: number;
  /** The last HTTP status the provider gave, when it gave one. */
  status?: number;
  /** Tokens, when the provider reports them. */
  promptTokens?: number;
  completionTokens?: number;
  /** True when this model was skipped, not asked, because it had just failed. */
  skipped?: boolean;
}

export type LlmChatResult =
  | { ok: true; value: unknown; model: string; latencyMs: number; attempts: LlmAttempt[] }
  | { ok: false; error: LlmErrorCode; message: string; model: string; latencyMs: number; attempts: LlmAttempt[] };

/** How an agent asks a model: the browser posts to the bridge, Node calls the client. */
export type LlmTransport = (request: LlmChatRequest, signal?: AbortSignal) => Promise<LlmChatResult>;

/** What the browser may know about the provider: set up or not, and which model each role uses. Never the key. */
export interface LlmPublicStatus {
  configured: boolean;
  /** Host name of the provider, for the settings screen. */
  host: string | null;
  hasKey: boolean;
  roles: Record<LlmRole, string | null>;
  fallbackModels: string[];
  problems: string[];
  /** Requests per minute per model the client paces itself to (the trial's estimate reads it). */
  rpm?: number;
}

/** What `/__vtes_llm/test` says about one role. */
export interface LlmRoleTest {
  model: string;
  state: "available" | "unavailable" | "unknown";
}

export interface LlmTestResult {
  configured: boolean;
  /** Whether the provider answered the model listing. */
  reachable: boolean;
  /** Our sentence when it did not, never the provider's. */
  message: string | null;
  roles: Record<LlmRole, LlmRoleTest | null>;
}

/** A failure result built here, with our own sentence. */
export function llmFailure(error: LlmErrorCode, model: string, attempts: LlmAttempt[] = [], latencyMs = 0): LlmChatResult {
  return { ok: false, error, message: LLM_ERROR_TEXT[error], model, latencyMs, attempts };
}

/**
 * Check `value` against the subset of JSON Schema the bots use: `type`
 * (object, array, string, number, integer, boolean), `properties`, `required`,
 * `additionalProperties: false`, `enum`, `items`, `minItems`, `maxItems`,
 * `maxLength`, `minimum`, `maximum`. Returns null when it matches, else a
 * short reason. An unknown keyword is ignored, so a richer schema is only
 * checked as far as this reads it.
 */
export function validateJson(value: unknown, schema: Record<string, unknown>, path = "answer"): string | null {
  const type = schema["type"];
  if (type !== undefined) {
    const ok =
      type === "object" ? typeof value === "object" && value !== null && !Array.isArray(value)
      : type === "array" ? Array.isArray(value)
      : type === "string" ? typeof value === "string"
      : type === "number" ? typeof value === "number" && Number.isFinite(value)
      : type === "integer" ? typeof value === "number" && Number.isSafeInteger(value)
      : type === "boolean" ? typeof value === "boolean"
      : true;
    if (!ok) return `${path} is not ${String(type)}`;
  }
  const allowed = schema["enum"];
  if (Array.isArray(allowed) && !allowed.includes(value)) return `${path} is not one of the allowed values`;
  if (typeof value === "string" && typeof schema["maxLength"] === "number" && value.length > schema["maxLength"]) return `${path} is too long`;
  if (typeof value === "number") {
    if (typeof schema["minimum"] === "number" && value < schema["minimum"]) return `${path} is below the minimum`;
    if (typeof schema["maximum"] === "number" && value > schema["maximum"]) return `${path} is above the maximum`;
  }
  if (Array.isArray(value)) {
    if (typeof schema["minItems"] === "number" && value.length < schema["minItems"]) return `${path} has too few items`;
    if (typeof schema["maxItems"] === "number" && value.length > schema["maxItems"]) return `${path} has too many items`;
    const items = schema["items"];
    if (items && typeof items === "object") {
      for (const [i, item] of value.entries()) {
        const problem = validateJson(item, items as Record<string, unknown>, `${path}[${i}]`);
        if (problem) return problem;
      }
    }
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const properties = (schema["properties"] ?? {}) as Record<string, Record<string, unknown>>;
    const required = Array.isArray(schema["required"]) ? (schema["required"] as string[]) : [];
    for (const key of required) if (!(key in record)) return `${path}.${key} is missing`;
    for (const [key, sub] of Object.entries(properties)) {
      if (key in record) {
        const problem = validateJson(record[key], sub, `${path}.${key}`);
        if (problem) return problem;
      }
    }
    if (schema["additionalProperties"] === false) {
      for (const key of Object.keys(record)) if (!(key in properties)) return `${path}.${key} is not allowed`;
    }
  }
  return null;
}
