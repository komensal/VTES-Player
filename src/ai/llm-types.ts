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

/**
 * What the model is being asked to do. Each role may have its own model at the
 * default engine: `strategist` plans a round, `tactician` makes the single
 * decisions of a seat, `playbook` drafts and reviews decks.
 */
export type LlmRole = "strategist" | "tactician" | "playbook";

export const LLM_ROLES: readonly LlmRole[] = ["strategist", "tactician", "playbook"];

/** The engine today's `VTES_LLM_*` variables describe. A request without an engine uses it. */
export const LLM_DEFAULT_ENGINE = "default";

/**
 * The wire protocol of an engine: OpenAI chat completions, or Google's
 * Decisions API (a model that only picks among listed options).
 */
export type LlmApi = "chat" | "decisions";

/** An engine's name: lowercase letters, digits and hyphens. */
export const LLM_ENGINE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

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
  /** What each offered value means, in words; a Decisions engine sends them as the option descriptions. */
  labels?: Record<string, string>;
  /**
   * The engine to ask, by name (never an address or a key: the server side
   * looks those up). Absent means the default engine, with the role's model.
   * An unknown name fails with `unknown_engine`; it never falls through.
   */
  engine?: string;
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
  /**
   * THE TABLE'S COUNT (boty-2-liga D19): give up after this many failed tries
   * in this one request, instead of the client's own repeat limits. Set only
   * for a bot at a table with a player, who is then offered another engine.
   * Cut answers, timeouts, invalid answers, server errors and network
   * failures each count as one try; a minute of refusals from a busy provider
   * counts as one. A failure a repeat cannot mend (a rejected key, an unknown
   * engine, a missing model) ends the request at once. Without it the client
   * behaves exactly as before: a trial keeps its own patience.
   */
  maxTries?: number;
}

/** How many failed tries in a row one decision gets at a table before the player is asked. */
export const TABLE_TRIES = 3;

/** How long a provider may keep refusing before the refusals count as one failed try (ms). */
export const BUSY_TRY_MS = 60_000;

/**
 * What the client tells the table while one request runs: plain states, never
 * a card, an option, provider text or reasoning. `attempt` is the number of
 * the try (1 for the first).
 *
 *  - `slot`    waiting for a free request slot (the client paces itself);
 *  - `sent`    a request is out and the model is thinking;
 *  - `busy`    the provider refused for now and the client waits to repeat;
 *  - `failed`  try `attempt` failed with `code`, and another follows.
 */
export type LlmProgress =
  | { state: "slot" }
  | { state: "sent"; attempt: number }
  | { state: "busy"; attempt: number }
  | { state: "failed"; attempt: number; code: LlmErrorCode };

export type LlmProgressHandler = (progress: LlmProgress) => void;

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
  | "unavailable_here"
  | "unknown_engine";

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
  unknown_engine: "This engine is not configured.",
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

/** `engine` is set when the request named one. */
export type LlmChatResult =
  | { ok: true; value: unknown; model: string; latencyMs: number; attempts: LlmAttempt[]; engine?: string }
  | { ok: false; error: LlmErrorCode; message: string; model: string; latencyMs: number; attempts: LlmAttempt[]; engine?: string };

/** How an agent asks a model: the browser posts to the bridge, Node calls the client. */
export type LlmTransport = (request: LlmChatRequest, signal?: AbortSignal, onProgress?: LlmProgressHandler) => Promise<LlmChatResult>;

/** What the browser may know about one engine: never its key, never its address. */
export interface LlmEngineInfo {
  name: string;
  label: string;
  model: string;
  paid: boolean;
  hasKey: boolean;
  /** Requests per minute per model the client paces itself to. */
  rpm: number;
}

/**
 * What the browser may know about the providers: which engines are set up and
 * which model each role uses at the default engine. Never a key or an address.
 */
export interface LlmPublicStatus {
  /** True when at least one engine works. */
  configured: boolean;
  /** Every working engine, the default first; empty when none is. */
  engines: LlmEngineInfo[];
  /** Host name of the default engine's provider, for the settings screen. */
  host: string | null;
  hasKey: boolean;
  roles: Record<LlmRole, string | null>;
  fallbackModels: string[];
  problems: string[];
  /** Requests per minute per model the default engine paces itself to (the trial's estimate reads it). */
  rpm?: number;
}

/** What `/__vtes_llm/test` says about one role. */
export interface LlmRoleTest {
  model: string;
  state: "available" | "unavailable" | "unknown";
}

/** What `/__vtes_llm/test` says about one engine. */
export interface LlmEngineTest {
  name: string;
  label: string;
  /** The engine's own model, as the default engine's strategist model is for it. */
  model: string;
  reachable: boolean;
  /** Our sentence when it was not reachable, never the provider's. */
  message: string | null;
  state: "available" | "unavailable" | "unknown";
}

export interface LlmTestResult {
  configured: boolean;
  /** Whether the default engine's provider answered the model listing (else: whether any engine's did). */
  reachable: boolean;
  /** Our sentence when it did not, never the provider's. */
  message: string | null;
  /** The default engine's roles; null for each when there is no default engine. */
  roles: Record<LlmRole, LlmRoleTest | null>;
  /** One entry per tested engine: all of them, or the one the request named. */
  engines: LlmEngineTest[];
}

/** A failure result built here, with our own sentence. */
export function llmFailure(error: LlmErrorCode, model: string, attempts: LlmAttempt[] = [], latencyMs = 0, engine?: string): LlmChatResult {
  return { ok: false, error, message: LLM_ERROR_TEXT[error], model, latencyMs, attempts, ...(engine !== undefined ? { engine } : {}) };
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
