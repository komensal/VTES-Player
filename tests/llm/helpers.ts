/** Shared fixtures for the language-model bridge tests: a clock that never waits, a fake key, stub providers. */
import { vi } from "vitest";
import type { Clock } from "../../scripts/llm/client.ts";
import type { LlmConfig } from "../../scripts/llm/env.ts";
import type { LlmChatRequest } from "../../src/ai/llm-types.ts";

/** A made-up key. Every test that handles it searches all outputs for this string. */
export const FAKE_KEY = "sk-FAKE-do-not-leak-0123456789abcdef";

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Time that moves only when a test says so: a 290 s timeout takes no real time. */
export class FakeClock implements Clock {
  t = 1_000_000;
  private timers: Array<{ at: number; fn: () => void }> = [];
  now(): number { return this.t; }
  setTimer(ms: number, fn: () => void): () => void {
    const entry = { at: this.t + ms, fn };
    this.timers.push(entry);
    return () => { this.timers = this.timers.filter((e) => e !== entry); };
  }
  /** Let the promise finish, jumping to the next timer whenever everything else is idle. */
  async settle<T>(promise: Promise<T>): Promise<T> {
    let finished = false;
    void promise.then(() => { finished = true; }, () => { finished = true; });
    for (let i = 0; i < 100_000; i++) {
      await flush();
      if (finished) return promise;
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers.shift();
      if (!next) { await flush(); if (finished) return promise; throw new Error("test is stuck: nothing is pending"); }
      this.t = Math.max(this.t, next.at);
      next.fn();
    }
    throw new Error("test is stuck: too many timers");
  }
}

export function config(over: Partial<LlmConfig> = {}): LlmConfig {
  return {
    baseUrl: "https://provider.test/v1", apiKey: FAKE_KEY, defaultModel: "m-main",
    roleModels: {}, fallbackModels: [], rpm: 6000, rpmTotal: null, timeoutMs: 300_000,
    tryTimeoutMs: null, maxTokens: 24_000, providerOrder: [], cutDir: null, engines: [], ...over,
  };
}

export const SCHEMA = {
  name: "choice",
  schema: { type: "object", properties: { id: { type: "string", enum: ["a", "b"] } }, required: ["id"], additionalProperties: false },
};

export function request(over: Partial<LlmChatRequest> = {}): LlmChatRequest {
  return { role: "strategist", prompt: "choose", schema: SCHEMA, ...over };
}

/** A chat-completions answer. */
export function completion(content: string | null, extra: Record<string, unknown> = {}, finish = "stop"): Response {
  return new Response(JSON.stringify({
    choices: [{ message: { content, reasoning_content: "thinking that must never be used" }, finish_reason: finish }],
    usage: { prompt_tokens: 100, completion_tokens: 40 }, ...extra,
  }), { status: 200, headers: { "content-type": "application/json" } });
}

export const answer = (id: string): Response => completion(JSON.stringify({ id }));

export interface Call { url: string; init: RequestInit & { redirect?: string }; body: Record<string, unknown>; model: string; at: number }

/** A stub fetch that logs every call and answers by `handler(call, n)`. */
export function stubFetch(handler: (call: Call, n: number) => Response | Promise<Response>, clock?: FakeClock) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};
    const call: Call = { url: String(input), init: (init ?? {}) as Call["init"], body, model: String(body["model"] ?? ""), at: clock?.now() ?? 0 };
    calls.push(call);
    return handler(call, calls.length - 1);
  });
  return { fn: fn as unknown as typeof fetch, calls };
}
