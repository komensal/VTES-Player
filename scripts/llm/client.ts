/**
 * THE PROVIDER CLIENT (openspec boty-2-liga, D7). Server-side Node, no DOM.
 *
 * Speaks OpenAI chat completions to the configured base URL, or Google's
 * Decisions API for an engine set to it (`decisions.ts`). The Vite bridge
 * (`bridge.ts`) and the command-line tools are two front doors onto this one
 * class, so the same request is paced, retried and failed the same way in both.
 *
 * WHAT IT PROMISES
 *  - The key is sent to the configured host and nowhere else: `redirect:
 *    "error"`, and a redirect that slips through anyway is a failure.
 *  - Nothing the provider SAYS comes out. A failure is a code and a fixed
 *    sentence of ours (`LLM_ERROR_TEXT`); a response body, a header or a
 *    fetch error message is never copied into a result, a log line or an
 *    exception, because provider errors echo account ids and sometimes keys.
 *    The one exception is the owner's own: `VTES_LLM_CUT_DIR` keeps cut-off
 *    answers in local files, with the key scrubbed (`cut-answers.ts`).
 *  - A request ends: one overall deadline, a share of it kept for backups.
 *  - No request carries a temperature, and none lowers the reasoning effort
 *    after a failure: at a temperature of 0 a reasoning model can repeat the
 *    very same endless reasoning, so both are left to the provider. An answer
 *    that reasons to the token limit, or past the time of one try, is asked
 *    again a few times as it was.
 *  - A request may name an engine. Its address and key are looked up here, a key
 *    goes to its own engine's base URL only, and an unknown engine is an error,
 *    never another engine.
 *  - A failed model is skipped for a cooldown, a rejected key stops the chain
 *    (every model shares it), and `noBackup` makes a measurement one model's.
 *
 * Measured on the real provider (2026-12-13): answers take 11-290 s, overload
 * is HTTP 503 or 429 with NO `Retry-After`, a model can answer 404 for minutes
 * and then work again, and reasoning counts towards `max_tokens` (a cut-off
 * answer, `finish_reason: "length"`, is a failure, not an answer).
 */

import { readFileSync } from "node:fs";
import {
  BUSY_TRY_MS, LLM_ERROR_TEXT, llmFailure, validateJson,
  type LlmAttempt, type LlmChatRequest, type LlmChatResult, type LlmErrorCode, type LlmProgressHandler,
} from "../../src/ai/llm-types.ts";
import { cutFileRecorder, isStream, joinStream, type CutAnswer, type CutRecorder } from "./cut-answers.ts";
import { MAX_DECISION_OPTIONS, decisionsBody, enumQuestions, enumSchema, readDecisions, splitOptions } from "./decisions.ts";
import { allKeys, engineOf, modelChain, type LlmConfig, type LlmEngine } from "./env.ts";
import { nodeFetch } from "./node-fetch.ts";

/** Time, injectable so tests never wait. */
export interface Clock {
  now(): number;
  /** Run `fn` after `ms`; the returned function cancels it. */
  setTimer(ms: number, fn: () => void): () => void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimer: (ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
};

export interface LlmClientOptions {
  config: LlmConfig;
  fetch?: typeof fetch;
  clock?: Clock;
  random?: () => number;
  /** Receives one short line per request; never a body, header or provider text. */
  log?: (line: string) => void;
  /** Largest response body read, in bytes. The default (2 MB) leaves room for
   *  reasoning sent back as an encrypted block beside a two-line answer: at
   *  256 KB that stopped two trial games of Muse Ember 1.1 (2026-12-13).
   *  16 MB when cut answers are kept: a streamed answer wraps every few letters. */
  maxResponseBytes?: number;
  /** Extra tries for an answer cut off at the token limit or at the try's time. */
  maxCuts?: number;
  /** Receives every cut-off answer; the default writes to `config.cutDir`, when set. */
  recordCut?: CutRecorder;
  /** Extra tries for an answer that is not valid JSON for the schema. */
  maxMalformed?: number;
  /** Extra tries for an overloaded provider or a dropped connection, per model. */
  maxRetries?: number;
  /** How long a failed model is skipped when a backup can answer. */
  cooldownMs?: number;
  /** The same for HTTP 404, which has been seen to last minutes and then clear. */
  unavailableCooldownMs?: number;
  /** Share of the remaining deadline a model may use while a backup still waits. */
  primaryShare?: number;
}

/** Outcome of asking one model. */
type ModelOutcome =
  | { ok: true; value: unknown; attempt: LlmAttempt }
  | { ok: false; error: LlmErrorCode; attempt: LlmAttempt; fatal: boolean };

type Raced<T> = { kind: "ok"; value: T } | { kind: "timeout" } | { kind: "aborted" } | { kind: "error"; error: unknown };

/** What one HTTP request came to. */
type Wire =
  | { kind: "response"; status: number; retryAfterMs: number | null; body: string | null; bodyTooLarge: boolean }
  | { kind: "redirect" }
  | { kind: "network" };

/**
 * The count of failed tries of ONE request, shared by every model it asks.
 * `limit` is the table's `maxTries`, or null when the client keeps its own
 * limits (a trial). The count and the progress reports run in both cases.
 */
interface Tries {
  failed: number;
  limit: number | null;
  /** Since when the provider has been refusing without a break, or null. */
  busySince: number | null;
  progress: LlmProgressHandler | undefined;
}

/** A wait for a free request slot is reported to the table only when it is this long (ms). */
const SLOT_WORTH_SHOWING_MS = 1000;

/** A minute, and a second of margin for the provider's own counting. */
const TOKEN_WINDOW_MS = 61_000;

/** The attempts of two requests that made one decision, summed by model. */
function joinAttempts(first: LlmAttempt[], last: LlmAttempt[]): LlmAttempt[] {
  const out = first.map((a) => ({ ...a }));
  const sum = (a?: number, b?: number): number | undefined => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));
  for (const next of last) {
    const at = out.findIndex((a) => a.model === next.model);
    if (at < 0) { out.push(next); continue; }
    const a = out[at]!;
    const promptTokens = sum(a.promptTokens, next.promptTokens), completionTokens = sum(a.completionTokens, next.completionTokens), cut = sum(a.cut, next.cut);
    out[at] = {
      ...next, retries: a.retries + next.retries, latencyMs: a.latencyMs + next.latencyMs,
      ...(promptTokens !== undefined ? { promptTokens } : {}), ...(completionTokens !== undefined ? { completionTokens } : {}), ...(cut !== undefined ? { cut } : {}),
    };
  }
  return out;
}

/** Models whose failure should not be held against them for long, and those where it is ours. */
const COOLS_DOWN: ReadonlySet<LlmErrorCode> = new Set(["overloaded", "timeout", "network", "provider_error"]);

export class LlmClient {
  private readonly config: LlmConfig;
  private readonly doFetch: typeof fetch;
  private readonly clock: Clock;
  private readonly random: () => number;
  private readonly log: ((line: string) => void) | undefined;
  private readonly maxResponseBytes: number;
  private readonly maxMalformed: number;
  private readonly maxCuts: number;
  private readonly recordCut: CutRecorder | undefined;
  private readonly maxRetries: number;
  private readonly cooldownMs: number;
  private readonly unavailableCooldownMs: number;
  private readonly primaryShare: number;
  /** `(baseURL, model)` pairs the provider refused a JSON schema for. */
  private readonly downgraded = new Set<string>();
  /** When a model may be asked again. */
  private readonly coolUntil = new Map<string, number>();
  /** The earliest time the next request to a bucket may go out. */
  private readonly nextSlot = new Map<string, number>();
  /** Input tokens sent or booked per bucket in the last minute, oldest first. */
  private readonly spent = new Map<string, Array<{ at: number; tokens: number }>>();
  /** Tokens per character of a request body, learned from the provider's counts. */
  private readonly tokensPerChar = new Map<string, number>();

  constructor(options: LlmClientOptions) {
    this.config = options.config;
    // Not the built-in fetch: it gives up on a slow answer after 300 s (see node-fetch.ts).
    this.doFetch = options.fetch ?? nodeFetch;
    this.clock = options.clock ?? realClock;
    this.random = options.random ?? Math.random;
    this.log = options.log;
    this.recordCut = options.recordCut ?? (this.config.cutDir ? cutFileRecorder(this.config.cutDir, allKeys(this.config)) : undefined);
    this.maxResponseBytes = options.maxResponseBytes ?? (this.recordCut ? 16 : 2) * 1024 * 1024;
    this.maxMalformed = options.maxMalformed ?? 2;
    this.maxCuts = options.maxCuts ?? 3;
    this.maxRetries = options.maxRetries ?? 3;
    this.cooldownMs = options.cooldownMs ?? 120_000;
    this.unavailableCooldownMs = options.unavailableCooldownMs ?? 300_000;
    this.primaryShare = options.primaryShare ?? 0.6;
  }

  private readonly references = new Map<string, string>();

  /** The engine's reference text, read once. An unreadable file throws: a run without it must not pass for a run with it. */
  private reference(engine: LlmEngine): string | undefined {
    if (!engine.referenceFile) return undefined;
    let text = this.references.get(engine.referenceFile);
    if (text === undefined) {
      text = readFileSync(engine.referenceFile, "utf8");
      this.references.set(engine.referenceFile, text);
    }
    return text;
  }

  private key(engine: LlmEngine, model: string): string {
    return `${engine.baseUrl}|${model}`;
  }

  /** Ask for one JSON answer. Never throws: every failure is a result. */
  async chat(request: LlmChatRequest, signal?: AbortSignal, onProgress?: LlmProgressHandler): Promise<LlmChatResult> {
    if (engineOf(this.config, request.engine)?.api !== "decisions") return this.ask(request, signal, onProgress);
    return this.decide(request, signal, onProgress);
  }

  /**
   * A request at a Decisions engine. It can only pick among listed values, so a
   * schema with anything else is refused here, unsent. Past 255 values the
   * groups are asked first, then their winners; the two count as one request
   * in the result (latency, tokens and retries summed).
   */
  private async decide(request: LlmChatRequest, signal?: AbortSignal, onProgress?: LlmProgressHandler): Promise<LlmChatResult> {
    const questions = enumQuestions(request.schema);
    const large = questions?.filter((q) => q.values.length > MAX_DECISION_OPTIONS) ?? [];
    const model = request.model ?? "";
    if (!questions || questions.some((q) => q.values.length < 2) || (large.length > 0 && questions.length > 1)) {
      return llmFailure("bad_request", model, [], 0, request.engine);
    }
    const question = large[0];
    if (!question) return this.ask(request, signal, onProgress);
    const start = this.clock.now();
    const groups = splitOptions(question.values).map((values, i) => ({ name: `g${i + 1}`, values }));
    const first = await this.ask({ ...request, schema: enumSchema(request.schema.name, groups) }, signal, onProgress);
    if (!first.ok) return first;
    const winners = groups.map((g) => (first.value as Record<string, string>)[g.name]!);
    const left = (request.timeoutMs ?? this.config.timeoutMs) - (this.clock.now() - start);
    const last = await this.decide({ ...request, schema: enumSchema(request.schema.name, [{ name: question.name, values: winners }]), timeoutMs: Math.max(0, left) }, signal, onProgress);
    return { ...last, latencyMs: this.clock.now() - start, attempts: joinAttempts(first.attempts, last.attempts) };
  }

  private async ask(request: LlmChatRequest, signal?: AbortSignal, onProgress?: LlmProgressHandler): Promise<LlmChatResult> {
    const start = this.clock.now();
    const tries: Tries = { failed: 0, limit: request.maxTries ?? null, busySince: null, progress: onProgress };
    const tag = request.engine !== undefined ? { engine: request.engine } : {};
    // An engine that is not set up is an error here: never another engine's address or key.
    const engine = engineOf(this.config, request.engine);
    if (!engine) return { ...llmFailure(request.engine !== undefined ? "unknown_engine" : "not_configured", request.model ?? ""), ...tag };
    const deadline = start + (request.timeoutMs ?? this.config.timeoutMs);
    const noBackup = request.noBackup === true;
    const chain = modelChain(this.config, request.role, request.model, noBackup, request.engine);
    let candidates = noBackup ? chain : chain.filter((m) => (this.coolUntil.get(this.key(engine, m)) ?? 0) <= start);
    if (candidates.length === 0) candidates = [chain[0]!];
    const attempts: LlmAttempt[] = chain
      .filter((m) => !candidates.includes(m))
      .map((model) => ({ model, ok: false, retries: 0, latencyMs: 0, skipped: true }));

    let lastModel = candidates[0]!;
    let lastError: LlmErrorCode = "timeout";
    for (const [i, model] of candidates.entries()) {
      const now = this.clock.now();
      const remaining = deadline - now;
      if (remaining <= 0) break;
      lastModel = model;
      const budget = i === candidates.length - 1 ? remaining : remaining * this.primaryShare;
      const outcome = await this.runModel(engine, model, request, now + budget, signal, tries);
      attempts.push(outcome.attempt);
      this.note(request, outcome);
      if (outcome.ok) {
        return { ok: true, value: outcome.value, model, latencyMs: this.clock.now() - start, attempts, ...tag };
      }
      lastError = outcome.error;
      if (outcome.error === "aborted") break;
      if (COOLS_DOWN.has(outcome.error)) this.coolUntil.set(this.key(engine, model), this.clock.now() + this.cooldownMs);
      if (outcome.error === "model_unavailable") this.coolUntil.set(this.key(engine, model), this.clock.now() + this.unavailableCooldownMs);
      if (outcome.fatal) break;
    }
    return { ok: false, error: lastError, message: LLM_ERROR_TEXT[lastError], model: lastModel, latencyMs: this.clock.now() - start, attempts, ...tag };
  }

  /** Models an engine's provider lists (the default engine's when none is named), for the connection test. Never throws. */
  async listModels(signal?: AbortSignal, engineName?: string): Promise<{ ok: true; models: string[] } | { ok: false; error: LlmErrorCode }> {
    const engine = engineOf(this.config, engineName);
    if (!engine) return { ok: false, error: engineName !== undefined ? "unknown_engine" : "not_configured" };
    const raced = await this.race(Math.min(this.config.timeoutMs, 30_000), signal, async (inner) => {
      // Google's native listing is `{ models: [{ name: "models/…" }] }`, read below.
      const response = await this.doFetch(`${engine.baseUrl}/models`, { method: "GET", headers: this.headers(engine), redirect: "error", signal: inner });
      if (response.status >= 300 && response.status < 400) { void response.body?.cancel(); return { error: "redirect" as LlmErrorCode }; }
      if (!response.ok) { void response.body?.cancel(); return { error: this.statusError(response.status) }; }
      const text = await this.readCapped(response);
      return text === null ? { error: "too_large" as LlmErrorCode } : { text };
    });
    if (raced.kind === "timeout") return { ok: false, error: "timeout" };
    if (raced.kind === "aborted") return { ok: false, error: "aborted" };
    if (raced.kind === "error") return { ok: false, error: this.isRedirectError(raced.error) ? "redirect" : "network" };
    if ("error" in raced.value) return { ok: false, error: raced.value.error };
    try {
      const parsed = JSON.parse(raced.value.text) as { data?: Array<{ id?: unknown }>; models?: Array<{ name?: unknown }> };
      const models = engine.api === "decisions"
        ? (Array.isArray(parsed.models) ? parsed.models : []).flatMap((m) => (typeof m?.name === "string" ? [m.name.replace(/^models\//, "")] : []))
        : (Array.isArray(parsed.data) ? parsed.data : []).flatMap((m) => (typeof m?.id === "string" ? [m.id] : []));
      return { ok: true, models };
    } catch {
      return { ok: false, error: "provider_error" };
    }
  }

  // ---- one model --------------------------------------------------------

  private async runModel(engine: LlmEngine, model: string, request: LlmChatRequest, modelDeadline: number, signal: AbortSignal | undefined, tries: Tries): Promise<ModelOutcome> {
    const started = this.clock.now();
    const table = tries.limit !== null;
    /**
     * A try failed with `code`. At a table (`maxTries`), true means the tries are
     * used up and the caller gives up for good; false means another follows and
     * the table is told which one failed. Counted either way.
     */
    const spent = (code: LlmErrorCode): boolean => {
      if (code !== "overloaded") tries.busySince = null;
      tries.failed++;
      if (tries.limit !== null && tries.failed >= tries.limit) return true;
      tries.progress?.({ state: "failed", attempt: tries.failed, code });
      return false;
    };
    let retries = 0, malformed = 0, transient = 0, cuts = 0;
    let lastCut: LlmErrorCode | null = null;
    let status: number | undefined;
    let tokens: { promptTokens?: number; completionTokens?: number } = {};
    const done = (error: LlmErrorCode | null, value?: unknown, fatal = false): ModelOutcome => {
      const attempt: LlmAttempt = {
        model, ok: error === null, retries, latencyMs: this.clock.now() - started,
        ...(error !== null ? { error } : {}), ...(status !== undefined ? { status } : {}), ...tokens, ...(cuts > 0 ? { cut: cuts } : {}),
      };
      return error === null ? { ok: true, value, attempt } : { ok: false, error, attempt, fatal };
    };

    let corrective = false;
    for (;;) {
      if (signal?.aborted) return done("aborted", undefined, true);
      const remaining = modelDeadline - this.clock.now();
      if (remaining <= 0) return done(lastCut ?? "timeout");
      const decisions = engine.api === "decisions";
      const useSchema = !decisions && !this.downgraded.has(this.key(engine, model));
      const body = JSON.stringify(decisions ? decisionsBody(model, request, this.reference(engine)) : this.body(engine, model, request, useSchema, corrective, cuts));
      const reserved = this.reserve(engine, model, remaining, body.length);
      if (reserved === null) return done(lastCut ?? "timeout");
      const { wait, booked } = reserved;
      if (wait > 0) {
        // Only a wait worth reading: the client's own pacing between two tries is a moment, not a state.
        if (wait >= SLOT_WORTH_SHOWING_MS) tries.progress?.({ state: "slot" });
        const slept = await this.race(wait, signal, () => new Promise<never>(() => undefined));
        if (slept.kind === "aborted") return done("aborted", undefined, true);
      }

      const sentAt = this.clock.now();
      tries.progress?.({ state: "sent", attempt: tries.failed + 1 });
      const left = Math.max(1, modelDeadline - sentAt);
      const arrived: Uint8Array[] = [];
      const cutOff = (reason: CutAnswer["reason"]): void => {
        cuts++;
        lastCut = reason;
        this.recordCut?.({ model, reason, cut: cuts, latencyMs: this.clock.now() - sentAt, request: body, text: decode(arrived) });
      };
      const raced = await this.race(Math.min(left, engine.tryTimeoutMs ?? left), signal, (inner) => this.send(engine, body, inner, arrived));
      if (raced.kind === "aborted") return done("aborted", undefined, true);
      if (raced.kind === "timeout") {
        cutOff("timeout");
        if (table ? spent("timeout") : cuts > this.maxCuts) return done("timeout", undefined, table);
        if (this.clock.now() >= modelDeadline) return done("timeout");
        retries++;
        continue;
      }
      const wire: Wire = raced.kind === "ok" ? raced.value : this.isRedirectError(raced.error) ? { kind: "redirect" } : { kind: "network" };

      if (wire.kind === "redirect") return done("redirect", undefined, true);
      let retryAfterMs: number | null = null;
      let failure: LlmErrorCode | null = null;
      if (wire.kind === "network") failure = "network";
      else {
        status = wire.status;
        if (wire.status >= 300 && wire.status < 400) return done("redirect", undefined, true);
        if (wire.status === 401 || wire.status === 403) return done("key_rejected", undefined, true);
        // A model has answered 404 for minutes and then worked again: a patient request waits it out.
        if (wire.status === 404 && !request.patient) return done("model_unavailable");
        if (wire.status === 400) {
          if (useSchema) { this.downgraded.add(this.key(engine, model)); retries++; continue; }
          if (table) { if (spent("bad_request")) return done("bad_request", undefined, true); retries++; continue; }
          return done("bad_request");
        }
        if (wire.status === 404 || wire.status === 408 || wire.status === 429 || wire.status >= 500) {
          failure = wire.status === 404 ? "model_unavailable" : wire.status === 429 || wire.status === 503 ? "overloaded" : "provider_error";
          retryAfterMs = wire.retryAfterMs;
        } else if (wire.status < 200 || wire.status >= 300) {
          if (table) { if (spent("bad_request")) return done("bad_request", undefined, true); retries++; continue; }
          return done("bad_request");
        } else if (wire.bodyTooLarge || wire.body === null) return done("too_large");
        else {
          const answer = decisions ? readDecisions(wire.body, request) : this.readAnswer(wire.body, request);
          if (answer.tokens) tokens = answer.tokens;
          // The booking was a guess from the body's length; the provider's count replaces it.
          if (booked && answer.tokens?.promptTokens) {
            booked.tokens = answer.tokens.promptTokens;
            this.tokensPerChar.set(this.key(engine, model), answer.tokens.promptTokens / body.length);
          }
          if (answer.kind === "ok") return done(null, answer.value);
          if (answer.kind === "truncated") {
            cutOff("truncated");
            if (table ? spent("truncated") : cuts > this.maxCuts) return done("truncated", undefined, table);
            retries++;
            continue;
          }
          if (table ? spent("invalid_answer") : malformed >= this.maxMalformed) return done("invalid_answer", undefined, table);
          malformed++; retries++; corrective = true;
          continue;
        }
      }

      // A transient failure: back off, inside this model's share of the deadline.
      // A patient request has no count, only its deadline. At a table every
      // failed try counts, except a busy provider: a minute of refusals is one.
      if (table) {
        if (failure === "overloaded") {
          const now = this.clock.now();
          tries.busySince ??= now;
          if (now - tries.busySince >= BUSY_TRY_MS) {
            tries.busySince = null;
            if (spent("overloaded")) return done("overloaded", undefined, true);
          } else tries.progress?.({ state: "busy", attempt: tries.failed + 1 });
        } else if (failure !== null && spent(failure)) return done(failure, undefined, true);
      } else if (!request.patient && transient >= this.maxRetries) return done(failure);
      const backoff = Math.min(30_000, 2000 * 2 ** transient) * (0.75 + 0.5 * this.random());
      // The provider's own delay when it gives one; it often gives none.
      const delay = retryAfterMs ?? backoff;
      if (this.clock.now() + delay >= modelDeadline) return done(failure);
      transient++; retries++;
      this.nextSlot.set(this.key(engine, model), Math.max(this.nextSlot.get(this.key(engine, model)) ?? 0, this.clock.now() + delay));
      const slept = await this.race(delay, signal, () => new Promise<never>(() => undefined));
      if (slept.kind === "aborted") return done("aborted", undefined, true);
    }
  }

  /** The engine's own key, and only that one. */
  private headers(engine: LlmEngine): Record<string, string> {
    return {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(!engine.apiKey ? {} : engine.api === "decisions" ? { "x-goog-api-key": engine.apiKey } : { Authorization: `Bearer ${engine.apiKey}` }),
    };
  }

  private body(engine: LlmEngine, model: string, request: LlmChatRequest, useSchema: boolean, corrective: boolean, cuts: number): Record<string, unknown> {
    const jsonOnly = `Reply with only one JSON object and no other text. It must match this JSON schema: ${JSON.stringify(request.schema.schema)}`;
    const system = [request.system, useSchema ? null : jsonOnly].filter((s): s is string => !!s).join("\n\n");
    const messages: Array<{ role: string; content: string }> = [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: request.prompt },
      ...(corrective ? [{ role: "user", content: "Your last answer was not valid JSON for the schema. Reply again with only the JSON object." }] : []),
    ];
    // The first repeat after a cut asks the same company; from the second on, the next one goes first.
    const order = engine.providerOrder;
    const first = order.length > 0 ? Math.max(0, cuts - 1) % order.length : 0;
    return {
      model, messages,
      // No temperature, on any try: at 0 the same question runs into the same endless reasoning
      // again (5 of 5 tries on one move, 2026-12-14; 5 of 5 ended normally without it). The
      // reasoning effort is not sent either, so a failure never lowers it — unless
      // VTES_LLM_REASONING_EFFORT=high asks for the highest (it can only raise it, never lower it).
      // Streamed only to keep cut answers: an unstreamed one has sent nothing when it is cut.
      ...(this.recordCut ? { stream: true, stream_options: { include_usage: true } } : { stream: false }),
      ...(order.length > 0 ? { provider: { order: [...order.slice(first), ...order.slice(0, first)] } } : {}),
      ...(process.env.VTES_LLM_REASONING_EFFORT === "high" ? { reasoning_effort: "high" } : {}),
      max_tokens: request.maxTokens ?? engine.maxTokens,
      ...(useSchema ? { response_format: { type: "json_schema", json_schema: { name: request.schema.name, strict: true, schema: request.schema.schema } } } : {}),
    };
  }

  /** Post one request. `arrived` collects the answer as it comes, so a cut one is not lost. */
  private async send(engine: LlmEngine, body: string, signal: AbortSignal, arrived: Uint8Array[]): Promise<Wire> {
    let response: Response;
    try {
      response = await this.doFetch(`${engine.baseUrl}/${engine.api === "decisions" ? "decisions" : "chat/completions"}`, { method: "POST", headers: this.headers(engine), body, redirect: "error", signal });
    } catch (error) {
      if (signal.aborted) throw error;
      return this.isRedirectError(error) ? { kind: "redirect" } : { kind: "network" };
    }
    const retryAfterMs = this.parseRetryAfter(response.headers.get("retry-after"));
    if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
      void response.body?.cancel().catch(() => undefined);
      return { kind: "redirect" };
    }
    if (response.status < 200 || response.status >= 300) {
      // The body of an error is never read: it can hold an account id or an echoed key.
      void response.body?.cancel().catch(() => undefined);
      return { kind: "response", status: response.status, retryAfterMs, body: null, bodyTooLarge: false };
    }
    try {
      const text = await this.readCapped(response, arrived);
      return { kind: "response", status: response.status, retryAfterMs, body: text, bodyTooLarge: text === null };
    } catch (error) {
      if (signal.aborted) throw error;
      return { kind: "network" };
    }
  }

  /** The text of a response, or null when it is larger than the cap. */
  private async readCapped(response: Response, chunks: Uint8Array[] = []): Promise<string | null> {
    const max = this.maxResponseBytes;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > max) { void response.body?.cancel().catch(() => undefined); return null; }
    if (!response.body) {
      const text = await response.text();
      return text.length > max ? null : text;
    }
    const reader = response.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) { void reader.cancel().catch(() => undefined); return null; }
      chunks.push(value);
    }
    return decode(chunks);
  }

  /** Read the model's answer out of a chat-completions envelope. */
  private readAnswer(
    text: string, request: LlmChatRequest,
  ): { kind: "ok"; value: unknown; tokens?: { promptTokens?: number; completionTokens?: number } } | { kind: "truncated" | "malformed"; tokens?: { promptTokens?: number; completionTokens?: number } } {
    let envelope: { choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }>; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
    try { envelope = isStream(text) ? joinStream(text) : JSON.parse(text); } catch { return { kind: "malformed" }; }
    const prompt = envelope.usage?.prompt_tokens, completion = envelope.usage?.completion_tokens;
    const tokens = {
      ...(typeof prompt === "number" && Number.isSafeInteger(prompt) && prompt >= 0 ? { promptTokens: prompt } : {}),
      ...(typeof completion === "number" && Number.isSafeInteger(completion) && completion >= 0 ? { completionTokens: completion } : {}),
    };
    const choice = envelope.choices?.[0];
    // Reasoning arrives in `reasoning_content` and is ignored; only `content` is the answer.
    if (choice?.finish_reason === "length") return { kind: "truncated", tokens };
    const content = choice?.message?.content;
    if (typeof content !== "string") return { kind: "malformed", tokens };
    const value = extractJson(content);
    if (value === undefined || validateJson(value, request.schema.schema) !== null) return { kind: "malformed", tokens };
    return { kind: "ok", value, tokens };
  }

  // ---- pacing, time, small helpers --------------------------------------

  /**
   * Reserve the next slot for a request to `model`: one per `60000 / rpm` ms
   * for the model, and one per `60000 / rpmTotal` ms for the base URL when a
   * cap on the whole key is set. Returns how long to wait, or null when the
   * wait would outlast `remaining`. A bucket with a burst of one: strictly
   * within the limit in every window, which a larger burst would not be.
   */
  private reserve(engine: LlmEngine, model: string, remaining: number, bodyLength: number): { wait: number; booked: { tokens: number } | null } | null {
    const now = this.clock.now();
    const modelKey = this.key(engine, model);
    const total = engine.rpmTotal;
    let slot = Math.max(now, this.nextSlot.get(modelKey) ?? 0, total ? this.nextSlot.get(engine.baseUrl) ?? 0 : 0);
    // Tokens a minute: wait until this request fits beside what the minute before it holds.
    // A request larger than the whole allowance goes alone, and the provider decides.
    let booking: { at: number; tokens: number } | null = null;
    let window: Array<{ at: number; tokens: number }> = [];
    if (engine.tpm !== undefined) {
      const tokens = Math.ceil(bodyLength * (this.tokensPerChar.get(modelKey) ?? 1 / 3));
      // Bookings are made in order of time, so none is slotted before the last one.
      window = (this.spent.get(modelKey) ?? []).filter((e) => e.at > now - TOKEN_WINDOW_MS);
      slot = Math.max(slot, window.at(-1)?.at ?? 0);
      let inWindow = window.filter((e) => e.at > slot - TOKEN_WINDOW_MS);
      while (inWindow.length > 0 && inWindow.reduce((sum, e) => sum + e.tokens, tokens) > engine.tpm) {
        slot = inWindow[0]!.at + TOKEN_WINDOW_MS;
        inWindow = inWindow.slice(1);
      }
      booking = { at: slot, tokens };
    }
    if (slot - now > remaining) return null;
    this.nextSlot.set(modelKey, slot + 60_000 / engine.rpm);
    if (total) this.nextSlot.set(engine.baseUrl, slot + 60_000 / total);
    if (booking) this.spent.set(modelKey, [...window, booking]);
    return { wait: slot - now, booked: booking };
  }

  /** Run `fn` against a timeout and a caller's signal. `fn` gets a signal that fires on either. */
  private race<T>(ms: number, signal: AbortSignal | undefined, fn: (signal: AbortSignal) => Promise<T>): Promise<Raced<T>> {
    const inner = new AbortController();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: Raced<T>): void => {
        if (settled) return;
        settled = true;
        cancel();
        signal?.removeEventListener("abort", onAbort);
        resolve(result);
      };
      const cancel = this.clock.setTimer(ms, () => { inner.abort(); finish({ kind: "timeout" }); });
      const onAbort = (): void => { inner.abort(); finish({ kind: "aborted" }); };
      if (signal?.aborted) { onAbort(); return; }
      signal?.addEventListener("abort", onAbort, { once: true });
      fn(inner.signal).then((value) => finish({ kind: "ok", value }), (error: unknown) => finish({ kind: "error", error }));
    });
  }

  private isRedirectError(error: unknown): boolean {
    const text = (e: unknown): string => (e instanceof Error ? e.message : "");
    const cause = (error as { cause?: unknown } | null)?.cause;
    return /redirect/i.test(text(error)) || /redirect/i.test(text(cause));
  }

  private statusError(status: number): LlmErrorCode {
    if (status === 401 || status === 403) return "key_rejected";
    if (status === 429 || status === 503) return "overloaded";
    return status >= 500 ? "provider_error" : "bad_request";
  }

  private parseRetryAfter(header: string | null): number | null {
    if (header === null || header.trim() === "") return null;
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 3_600_000);
    const date = Date.parse(header);
    return Number.isNaN(date) ? null : Math.max(0, date - this.clock.now());
  }

  /** One fixed line per finished model; nothing from the provider. */
  private note(request: LlmChatRequest, outcome: ModelOutcome): void {
    const a = outcome.attempt;
    this.log?.(`llm ${request.role}${request.engine !== undefined ? ` [${request.engine}]` : ""} ${a.model}: ${outcome.ok ? "ok" : outcome.error}${a.status !== undefined ? ` (HTTP ${a.status})` : ""} after ${(a.latencyMs / 1000).toFixed(1)} s, ${a.retries} retries`);
  }
}

/** Received pieces as text. */
function decode(chunks: Uint8Array[]): string {
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) { all.set(chunk, at); at += chunk.length; }
  return new TextDecoder().decode(all);
}

/** The JSON a model wrote, with reasoning and code fences taken off; undefined when there is none. */
export function extractJson(content: string): unknown | undefined {
  let text = content.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const stray = text.toLowerCase().lastIndexOf("</think>");
  if (stray >= 0) text = text.slice(stray + "</think>".length);
  if (/<think>/i.test(text)) return undefined; // reasoning never closed: no answer follows
  text = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced) text = fenced[1]!.trim();
  try { return JSON.parse(text); } catch { /* fall through to the outermost braces */ }
  const open = text.indexOf("{"), close = text.lastIndexOf("}");
  if (open >= 0 && close > open) {
    try { return JSON.parse(text.slice(open, close + 1)); } catch { /* no JSON */ }
  }
  return undefined;
}

/** A request that could not even start (no provider configured). */
export function notConfigured(model = ""): LlmChatResult {
  return llmFailure("not_configured", model);
}
