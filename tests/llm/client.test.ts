import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LlmClient, extractJson } from "../../scripts/llm/client.ts";
import { validateJson } from "../../src/ai/llm-types.ts";
import { FAKE_KEY, FakeClock, answer, completion, config, request, stubFetch } from "./helpers.ts";

function make(opts: { fetch: typeof fetch; clock?: FakeClock; cfg?: Parameters<typeof config>[0]; log?: (l: string) => void; extra?: Record<string, number> }) {
  const clock = opts.clock ?? new FakeClock();
  const client = new LlmClient({ config: config(opts.cfg), fetch: opts.fetch, clock, random: () => 0.5, ...(opts.log ? { log: opts.log } : {}), ...opts.extra });
  return { client, clock };
}
const status = (code: number, headers: Record<string, string> = {}, body = "{}"): Response => new Response(body, { status: code, headers });

describe("provider client: one request", () => {
  it("posts chat completions with a JSON schema, the key, and no redirects", async () => {
    const { fn, calls } = stubFetch(() => answer("a"));
    const { client, clock } = make({ fetch: fn });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: true, value: { id: "a" }, model: "m-main" });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe("https://provider.test/v1/chat/completions");
    expect(call.init.redirect).toBe("error");
    expect((call.init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${FAKE_KEY}`);
    expect(call.body).toMatchObject({ model: "m-main", max_tokens: 24000, stream: false });
    expect(call.body["response_format"]).toMatchObject({ type: "json_schema", json_schema: { name: "choice", strict: true } });
    if (result.ok) expect(result.attempts[0]).toMatchObject({ model: "m-main", ok: true, retries: 0, promptTokens: 100, completionTokens: 40 });
  });

  it("sends no authorization header to a local server without a key", async () => {
    const { fn, calls } = stubFetch(() => answer("b"));
    const { client, clock } = make({ fetch: fn, cfg: { apiKey: null, baseUrl: "http://127.0.0.1:1234/v1" } });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(Object.keys(calls[0]!.init.headers as object).map((h) => h.toLowerCase())).not.toContain("authorization");
  });

  it("strips reasoning and code fences, and ignores reasoning_content", async () => {
    const wrapped = '<think>maybe {"id":"b"}</think>\n```json\n{"id":"a"}\n```';
    const { fn } = stubFetch(() => completion(wrapped));
    const { client, clock } = make({ fetch: fn });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, value: { id: "a" } });
    expect(extractJson('</think>{"id":"b"}')).toEqual({ id: "b" });
    // negative controls: reasoning that never closes holds no answer; prose is not JSON
    expect(extractJson('<think>{"id":"b"}')).toBeUndefined();
    expect(extractJson("I choose a.")).toBeUndefined();
  });

  it("retries a malformed or schema-violating answer a bounded number of times", async () => {
    const replies = ["not json at all", '{"id":"zzz"}', '{"id":"a"}'];
    const { fn, calls } = stubFetch((_c, n) => completion(replies[n]!));
    const { client, clock } = make({ fetch: fn });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: true, value: { id: "a" } });
    expect(calls).toHaveLength(3);
    expect(JSON.stringify(calls[1]!.body["messages"])).toContain("not valid JSON");
    if (result.ok) expect(result.attempts[0]!.retries).toBe(2);
    // negative control: always malformed ends after 1 + 2 tries
    const bad = stubFetch(() => completion("nonsense"));
    const again = make({ fetch: bad.fn });
    expect(await again.clock.settle(again.client.chat(request()))).toMatchObject({ ok: false, error: "invalid_answer" });
    expect(bad.calls).toHaveLength(3);
  });

  it("treats finish_reason length as a failure, not an answer, and asks again three times at most", async () => {
    const { fn, calls } = stubFetch(() => completion('{"id":"a"}', {}, "length"));
    const { client, clock } = make({ fetch: fn });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: false, error: "truncated", attempts: [{ cut: 4, retries: 3 }] });
    expect(calls).toHaveLength(4);
  });

  it("rejects an answer above the size cap", async () => {
    const big = completion(JSON.stringify({ id: "a", pad: "x".repeat(5000) }));
    const { fn } = stubFetch(() => big);
    const { client, clock } = make({ fetch: fn, extra: { maxResponseBytes: 1000 } });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: false, error: "too_large" });
    const declared = new Response("{}", { status: 200, headers: { "content-length": "999999" } });
    const second = make({ fetch: stubFetch(() => declared).fn, extra: { maxResponseBytes: 1000 } });
    expect(await second.clock.settle(second.client.chat(request()))).toMatchObject({ ok: false, error: "too_large" });
  });

  it("reads a short answer that comes with a long block of reasoning, by default", async () => {
    const body = { choices: [{ message: { content: '{"id":"a"}', reasoning_details: [{ type: "reasoning.encrypted", data: "x".repeat(600_000) }] }, finish_reason: "stop" }] };
    const { fn } = stubFetch(() => new Response(JSON.stringify(body), { status: 200 }));
    const { client, clock } = make({ fetch: fn });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, value: { id: "a" } });
  });

  it("remembers per (base URL, model) that a provider refuses the schema", async () => {
    const { fn, calls } = stubFetch((c) => (c.body["response_format"] && c.model === "m-main" ? status(400) : answer("a")));
    const { client, clock } = make({ fetch: fn });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(calls.map((c) => Boolean(c.body["response_format"]))).toEqual([true, false]);
    expect(JSON.stringify(calls[1]!.body["messages"])).toContain("JSON schema");
    await clock.settle(client.chat(request()));
    expect(calls.map((c) => Boolean(c.body["response_format"]))).toEqual([true, false, false]);
    // another model has not refused it
    await clock.settle(client.chat(request({ model: "m-other" })));
    expect(calls.at(-1)!.body["response_format"]).toBeTruthy();
    // negative control: a 400 that persists without the schema is a failure, not a loop
    const stubborn = stubFetch(() => status(400));
    const s = make({ fetch: stubborn.fn });
    expect(await s.clock.settle(s.client.chat(request()))).toMatchObject({ ok: false, error: "bad_request" });
    expect(stubborn.calls).toHaveLength(2);
  });
});

describe("provider client: failures, retries and backups", () => {
  it("backs off on overload without a Retry-After header", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch((_c, n) => (n < 2 ? status(503, {}, '{"type":"Overloaded"}') : answer("a")), clock);
    const { client } = make({ fetch: fn, clock });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(calls.map((c) => c.at - calls[0]!.at)).toEqual([0, 2000, 6000]);
  });

  it("honours Retry-After on a 429 inside the deadline, and fails fast when it would not fit", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch((_c, n) => (n === 0 ? status(429, { "retry-after": "7" }) : answer("a")), clock);
    const { client } = make({ fetch: fn, clock });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(calls[1]!.at - calls[0]!.at).toBe(7000);
    // negative control: a delay longer than the deadline is not waited for
    const c2 = new FakeClock();
    const slow = stubFetch(() => status(429, { "retry-after": "600" }), c2);
    const t0 = c2.now();
    const m2 = make({ fetch: slow.fn, clock: c2, cfg: { timeoutMs: 20_000 } });
    expect(await c2.settle(m2.client.chat(request()))).toMatchObject({ ok: false, error: "overloaded" });
    expect(slow.calls).toHaveLength(1);
    expect(c2.now() - t0).toBeLessThan(1000);
  });

  it("gives up a model after its retries and asks the backup, naming who answered", async () => {
    const { fn, calls } = stubFetch((c) => (c.model === "m-main" ? status(503) : answer("b")));
    const { client, clock } = make({ fetch: fn, cfg: { fallbackModels: ["m-backup"] } });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: true, model: "m-backup", value: { id: "b" } });
    expect(calls.filter((c) => c.model === "m-main")).toHaveLength(4); // first try + 3 retries
    if (result.ok) expect(result.attempts.map((a) => [a.model, a.ok])).toEqual([["m-main", false], ["m-backup", true]]);
  });

  it("treats 404 as a failed model with a cooldown, not as gone for ever", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch((c) => (c.model === "m-main" ? status(404, {}, '{"detail":"Function not found for account acct-123"}') : answer("b")), clock);
    const { client } = make({ fetch: fn, clock, cfg: { fallbackModels: ["m-backup"] } });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, model: "m-backup" });
    expect(calls.map((c) => c.model)).toEqual(["m-main", "m-backup"]); // a 404 is not retried
    // cooling down: the next request does not wait for the main model again
    const second = await clock.settle(client.chat(request()));
    expect(calls.map((c) => c.model)).toEqual(["m-main", "m-backup", "m-backup"]);
    if (second.ok) expect(second.attempts.find((a) => a.model === "m-main")).toMatchObject({ skipped: true });
    // positive control: after the cooldown the main model is asked again
    clock.t += 301_000;
    await clock.settle(client.chat(request()));
    expect(calls.at(-2)!.model).toBe("m-main");
  });

  it("does not skip a lone model that failed: someone has to answer", async () => {
    const { fn, calls } = stubFetch((_c, n) => (n === 0 ? status(404) : answer("a")));
    const { client, clock } = make({ fetch: fn });
    expect((await clock.settle(client.chat(request()))).ok).toBe(false);
    expect((await clock.settle(client.chat(request()))).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("stops the whole chain when the key is rejected, and never repeats provider text", async () => {
    const lines: string[] = [];
    const { fn, calls } = stubFetch(() => status(401, {}, JSON.stringify({ error: `Invalid key ${FAKE_KEY} for account acct-123` })));
    const { client, clock } = make({ fetch: fn, cfg: { fallbackModels: ["m-backup"] }, log: (l) => lines.push(l) });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: false, error: "key_rejected", message: expect.stringMatching(/rejected the API key/) });
    expect(calls).toHaveLength(1);
    const everything = JSON.stringify(result) + lines.join("\n");
    expect(everything).not.toContain(FAKE_KEY);
    expect(everything).not.toContain("acct-123");
  });

  it("uses only the model under test when backups are switched off", async () => {
    const { fn, calls } = stubFetch((c) => (c.model === "m-main" ? status(500) : answer("a")));
    const { client, clock } = make({ fetch: fn, cfg: { fallbackModels: ["m-backup"] } });
    const result = await clock.settle(client.chat(request({ noBackup: true })));
    expect(result).toMatchObject({ ok: false, model: "m-main" });
    expect(new Set(calls.map((c) => c.model))).toEqual(new Set(["m-main"]));
    // positive control: the same failure with backups on is answered
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, model: "m-backup" });
  });

  it("times out, and keeps part of the deadline for the backup", async () => {
    const clock = new FakeClock();
    const hang = (c: { init: RequestInit; model: string }): Promise<Response> =>
      c.model === "m-main"
        ? new Promise((_resolve, reject) => c.init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))))
        : Promise.resolve(answer("a"));
    const { fn } = stubFetch((c) => hang(c), clock);
    const t0 = clock.now();
    const { client } = make({ fetch: fn, clock, cfg: { timeoutMs: 10_000, fallbackModels: ["m-backup"] } });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, model: "m-backup" });
    expect(clock.now() - t0).toBe(6000);
    // a lone model that never answers fails at the deadline
    const lone = stubFetch((c) => hang({ ...c, model: "m-main" }), clock);
    const m = make({ fetch: lone.fn, clock, cfg: { timeoutMs: 10_000 } });
    const t1 = clock.now();
    expect(await clock.settle(m.client.chat(request()))).toMatchObject({ ok: false, error: "timeout" });
    expect(clock.now() - t1).toBe(10_000);
  });

  it("fails a redirect without a second request and without asking a backup", async () => {
    const redirected = stubFetch(() => { throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") }); });
    const a = make({ fetch: redirected.fn, cfg: { fallbackModels: ["m-backup"] } });
    expect(await a.clock.settle(a.client.chat(request()))).toMatchObject({ ok: false, error: "redirect" });
    expect(redirected.calls).toHaveLength(1);
    // a fetch that ignores `redirect: "error"` and hands back a 302 is refused as well
    const handed = stubFetch(() => status(302, { location: "https://elsewhere.test/steal" }));
    const b = make({ fetch: handed.fn, cfg: { fallbackModels: ["m-backup"] } });
    expect(await b.clock.settle(b.client.chat(request()))).toMatchObject({ ok: false, error: "redirect" });
    expect(handed.calls).toHaveLength(1);
  });

  it("does not echo a network error, which can carry the key", async () => {
    const lines: string[] = [];
    const { fn } = stubFetch(() => { throw new Error(`connect failed with Authorization: Bearer ${FAKE_KEY}`); });
    const { client, clock } = make({ fetch: fn, log: (l) => lines.push(l), cfg: { timeoutMs: 60_000 } });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: false, error: "network" });
    expect(JSON.stringify(result) + lines.join("\n")).not.toContain(FAKE_KEY);
  });

  it("does not echo a model answer that holds the key", async () => {
    const { fn } = stubFetch(() => completion(`my key is ${FAKE_KEY}`));
    const { client, clock } = make({ fetch: fn });
    const result = await clock.settle(client.chat(request()));
    expect(result).toMatchObject({ ok: false, error: "invalid_answer" });
    expect(JSON.stringify(result)).not.toContain(FAKE_KEY);
  });

  it("stops at once when the caller cancels", async () => {
    const controller = new AbortController();
    const { fn, calls } = stubFetch((c) => new Promise<Response>((_r, reject) => c.init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))));
    const { client, clock } = make({ fetch: fn, cfg: { fallbackModels: ["m-backup"] } });
    const pending = client.chat(request(), controller.signal);
    await new Promise((r) => setImmediate(r));
    controller.abort();
    expect(await clock.settle(pending)).toMatchObject({ ok: false, error: "aborted" });
    expect(calls).toHaveLength(1);
  });
});

describe("provider client: pacing", () => {
  const times = async (cfg: Parameters<typeof config>[0], models: string[]) => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch(() => answer("a"), clock);
    const { client } = make({ fetch: fn, clock, cfg });
    await clock.settle(Promise.all(models.map((model) => client.chat(request({ model })))));
    return calls.map((c) => [c.model, c.at - calls[0]!.at] as const);
  };

  it("spaces one model's requests by its per-minute budget", async () => {
    expect(await times({ rpm: 30 }, ["m1", "m1", "m1"])).toEqual([["m1", 0], ["m1", 2000], ["m1", 4000]]);
  });

  it("gives two models independent budgets", async () => {
    expect(await times({ rpm: 30 }, ["m1", "m1", "m2", "m2"])).toEqual([["m1", 0], ["m2", 0], ["m1", 2000], ["m2", 2000]]);
  });

  it("keeps two models inside a cap on the whole key", async () => {
    const got = await times({ rpm: 30, rpmTotal: 30 }, ["m1", "m2", "m1", "m2"]);
    expect(got.map(([, at]) => at)).toEqual([0, 2000, 4000, 6000]);
    // in any 60 s window the total never exceeds the cap
    expect(got.filter(([, at]) => at < 60_000).length).toBeLessThanOrEqual(30);
  });

  it("does not send a request whose wait would outlast the deadline", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch(() => answer("a"), clock);
    const { client } = make({ fetch: fn, clock, cfg: { rpm: 1, timeoutMs: 20_000 } });
    const [first, second] = await clock.settle(Promise.all([client.chat(request()), client.chat(request())]));
    expect(first!.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, error: "timeout" });
    expect(calls).toHaveLength(1);
  });
});

describe("provider client: listing models", () => {
  it("lists the provider's models and fails closed", async () => {
    const ok = stubFetch(() => new Response(JSON.stringify({ data: [{ id: "m-main" }, { id: "m-other" }, { nope: 1 }] }), { status: 200 }));
    const a = make({ fetch: ok.fn });
    expect(await a.clock.settle(a.client.listModels())).toEqual({ ok: true, models: ["m-main", "m-other"] });
    expect(ok.calls[0]!.url).toBe("https://provider.test/v1/models");
    expect(ok.calls[0]!.init.redirect).toBe("error");
    const denied = stubFetch(() => status(401, {}, FAKE_KEY));
    const b = make({ fetch: denied.fn });
    expect(await b.clock.settle(b.client.listModels())).toEqual({ ok: false, error: "key_rejected" });
  });
});

describe("validateJson", () => {
  const schema = { type: "object", properties: { id: { type: "string", enum: ["a"] }, n: { type: "integer", minimum: 0 }, xs: { type: "array", items: { type: "number" }, maxItems: 2 } }, required: ["id"], additionalProperties: false };
  it("accepts a match and names each kind of mismatch", () => {
    expect(validateJson({ id: "a", n: 1, xs: [1, 2] }, schema)).toBeNull();
    expect(validateJson({}, schema)).toMatch(/missing/);
    expect(validateJson({ id: "b" }, schema)).toMatch(/allowed/);
    expect(validateJson({ id: "a", extra: 1 }, schema)).toMatch(/not allowed/);
    expect(validateJson({ id: "a", n: -1 }, schema)).toMatch(/minimum/);
    expect(validateJson({ id: "a", n: 1.5 }, schema)).toMatch(/integer/);
    expect(validateJson({ id: "a", xs: [1, 2, 3] }, schema)).toMatch(/too many/);
    expect(validateJson({ id: "a", xs: ["x"] }, schema)).toMatch(/number/);
    expect(validateJson([], schema)).toMatch(/object/);
  });
});

describe("provider client: a trial's patient request (openspec boty-2-liga, D7b)", () => {
  const patient = (over: Record<string, unknown> = {}) => request({ patient: true, noBackup: true, ...over });

  it("keeps trying through overload past the usual three tries, with at most 30 s between tries", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch((_c, n) => (n < 9 ? status(503) : answer("a")), clock);
    const { client } = make({ fetch: fn, clock });
    const result = await clock.settle(client.chat(patient()));
    expect(result).toMatchObject({ ok: true, value: { id: "a" } });
    expect(calls).toHaveLength(10);
    if (result.ok) expect(result.attempts[0]!.retries).toBe(9);
    const gaps = calls.slice(1).map((c, i) => c.at - calls[i]!.at);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(30_000);
    expect(gaps.slice(0, 5)).toEqual([2000, 4000, 8000, 16000, 30000]); // backoff, then the cap
    // negative control: an ordinary request gives up after three
    const plain = stubFetch(() => status(503));
    const p = make({ fetch: plain.fn });
    expect(await p.clock.settle(p.client.chat(request({ noBackup: true })))).toMatchObject({ ok: false, error: "overloaded" });
    expect(plain.calls).toHaveLength(4);
  });

  it("retries 404 and a dropped connection, which an ordinary request does not", async () => {
    const mixed = stubFetch((_c, n) => {
      if (n < 3) return status(404);
      if (n < 5) throw new TypeError("fetch failed");
      if (n < 7) return status(500);
      return answer("b");
    });
    const m = make({ fetch: mixed.fn });
    expect(await m.clock.settle(m.client.chat(patient()))).toMatchObject({ ok: true, value: { id: "b" } });
    expect(mixed.calls).toHaveLength(8);
    const plain404 = stubFetch(() => status(404));
    const p = make({ fetch: plain404.fn });
    expect(await p.clock.settle(p.client.chat(request({ noBackup: true })))).toMatchObject({ ok: false, error: "model_unavailable" });
    expect(plain404.calls).toHaveLength(1);
  });

  it("gives up at the request's own deadline, naming what kept failing", async () => {
    for (const [code, error] of [[503, "overloaded"], [404, "model_unavailable"], [502, "provider_error"]] as const) {
      const { fn } = stubFetch(() => status(code));
      const { client, clock } = make({ fetch: fn });
      const result = await clock.settle(client.chat(patient({ timeoutMs: 120_000 })));
      expect(result).toMatchObject({ ok: false, error });
      expect(result.latencyMs).toBeLessThanOrEqual(120_000);
      expect(result.latencyMs).toBeGreaterThan(60_000);
    }
  });

  it("uses the request's own deadline in place of the configured one, in either direction", async () => {
    // a provider that answers after 400 s: the configured 300 s would cut it, a trial's 600 s does not
    const slow = (clock: FakeClock) => stubFetch(async () => { await new Promise<void>((resolve) => clock.setTimer(400_000, resolve)); return answer("a"); });
    const c1 = new FakeClock();
    const cut = make({ fetch: slow(c1).fn, clock: c1 });
    expect(await c1.settle(cut.client.chat(request({ noBackup: true })))).toMatchObject({ ok: false, error: "timeout" });
    const c2 = new FakeClock();
    const kept = make({ fetch: slow(c2).fn, clock: c2 });
    expect(await c2.settle(kept.client.chat(request({ noBackup: true, timeoutMs: 600_000 })))).toMatchObject({ ok: true, value: { id: "a" } });
    // and a shorter one cuts earlier than the configured deadline
    const c3 = new FakeClock();
    const short = make({ fetch: slow(c3).fn, clock: c3 });
    const cutShort = await c3.settle(short.client.chat(request({ noBackup: true, timeoutMs: 100_000 })));
    expect(cutShort).toMatchObject({ ok: false, error: "timeout" });
    expect(cutShort.latencyMs).toBeLessThanOrEqual(100_000);
  });

  it("does not retry a refused key, and asks a cut-off answer again three times at most, however patient", async () => {
    const key = stubFetch(() => status(401));
    const a = make({ fetch: key.fn });
    expect(await a.clock.settle(a.client.chat(patient()))).toMatchObject({ ok: false, error: "key_rejected" });
    expect(key.calls).toHaveLength(1);
    const cut = stubFetch(() => completion('{"id":"a"', {}, "length"));
    const b = make({ fetch: cut.fn });
    expect(await b.clock.settle(b.client.chat(patient()))).toMatchObject({ ok: false, error: "truncated" });
    expect(cut.calls).toHaveLength(4);
  });
});

describe("provider client: an answer that is cut off is asked again", () => {
  const order = (c: { body: Record<string, unknown> }): unknown => (c.body["provider"] as { order?: string[] } | undefined)?.order;
  const hang = (signal: AbortSignal | null | undefined): Promise<Response> =>
    new Promise((_r, reject) => signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));

  it("repeats the same question after the token limit, and counts the cut answer", async () => {
    const { fn, calls } = stubFetch((_c, n) => (n === 0 ? completion("", {}, "length") : answer("a")));
    const { client, clock } = make({ fetch: fn, cfg: { maxTokens: 64_000 } });
    const result = await clock.settle(client.chat(request({ noBackup: true })));
    expect(result).toMatchObject({ ok: true, value: { id: "a" } });
    expect(result.attempts[0]).toMatchObject({ retries: 1, cut: 1 });
    expect(calls[0]!.body).toMatchObject({ max_tokens: 64_000, stream: false, temperature: 0 });
    // the same question with no "not valid JSON" remark, but without the temperature that can repeat the loop
    const { temperature: _t, ...rest } = calls[0]!.body;
    expect(calls[1]!.body).toEqual(rest);
    // negative control: a first answer that is whole counts no cut
    const whole = make({ fetch: stubFetch(() => answer("a")).fn });
    expect((await whole.clock.settle(whole.client.chat(request()))).attempts[0]).not.toHaveProperty("cut");
  });

  it("cuts one try at its own time, inside the overall deadline", async () => {
    const clock = new FakeClock();
    const { fn, calls } = stubFetch((c, n) => (n < 2 ? hang(c.init.signal) : answer("b")), clock);
    const { client } = make({ fetch: fn, clock, cfg: { tryTimeoutMs: 180_000, timeoutMs: 600_000 } });
    const result = await clock.settle(client.chat(request({ noBackup: true })));
    expect(result).toMatchObject({ ok: true, value: { id: "b" }, attempts: [{ cut: 2, retries: 2 }] });
    expect(calls.map((c) => c.at - calls[0]!.at)).toEqual([0, 180_000, 360_000]);
    // the overall deadline still ends it: 100 s leave room for one whole try and a part of the next
    const c2 = new FakeClock();
    const never = stubFetch((c) => hang(c.init.signal), c2);
    const m2 = make({ fetch: never.fn, clock: c2, cfg: { tryTimeoutMs: 60_000, timeoutMs: 100_000 } });
    const late = await c2.settle(m2.client.chat(request({ noBackup: true })));
    expect(late).toMatchObject({ ok: false, error: "timeout", latencyMs: 100_000 });
    expect(never.calls).toHaveLength(2);
    // negative control: without the setting the first try has the whole deadline
    const c3 = new FakeClock();
    const plain = stubFetch((c) => hang(c.init.signal), c3);
    const m3 = make({ fetch: plain.fn, clock: c3, cfg: { timeoutMs: 600_000 } });
    expect(await c3.settle(m3.client.chat(request({ noBackup: true })))).toMatchObject({ ok: false, error: "timeout" });
    expect(plain.calls).toHaveLength(1);
  });

  it("asks the same company once more, then the next one; names none when none is set", async () => {
    const { fn, calls } = stubFetch((_c, n) => (n < 3 ? completion("", {}, "length") : answer("a")));
    const { client, clock } = make({ fetch: fn, cfg: { providerOrder: ["meta", "google-vertex"] } });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(calls.map(order)).toEqual([["meta", "google-vertex"], ["meta", "google-vertex"], ["google-vertex", "meta"], ["meta", "google-vertex"]]);
    const none = stubFetch(() => answer("a"));
    const m = make({ fetch: none.fn });
    await m.clock.settle(m.client.chat(request()));
    expect(none.calls[0]!.body).not.toHaveProperty("provider");
  });

  const events = (pieces: unknown[]): string => `: PROCESSING\n\n${pieces.map((p) => `data: ${JSON.stringify(p)}\n\n`).join("")}`;
  const piece = (content: string, finish: string | null = null) => ({ choices: [{ delta: { content }, finish_reason: finish }] });

  it("streams when cut answers are kept, and reads the same answer out of the stream", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vtes-cut-"));
    try {
      const whole = events([piece('{"id"'), piece(':"b"}', "stop"), { choices: [], usage: { prompt_tokens: 5, completion_tokens: 9 } }]) + "data: [DONE]\n\n";
      const { fn, calls } = stubFetch(() => new Response(whole, { status: 200 }));
      const { client, clock } = make({ fetch: fn, cfg: { cutDir: dir } });
      const result = await clock.settle(client.chat(request()));
      expect(result).toMatchObject({ ok: true, value: { id: "b" }, attempts: [{ promptTokens: 5, completionTokens: 9 }] });
      expect(calls[0]!.body).toMatchObject({ stream: true });
      expect(readdirSync(dir)).toEqual([]); // a whole answer is not kept
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("keeps what had arrived before a cut, with the question and without the key", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vtes-cut-"));
    try {
      const clock = new FakeClock();
      const part = new TextEncoder().encode(events([{ choices: [{ delta: { reasoning: `round and round ${FAKE_KEY}` } }] }]));
      const { fn } = stubFetch((_c, n) => n === 0
        ? new Response(new ReadableStream({ start(c) { c.enqueue(part); } }), { status: 200 }) // starts, then never ends
        : n === 1 ? new Response(events([piece("{", "length")]), { status: 200 }) : new Response(events([piece('{"id":"a"}', "stop")]), { status: 200 }), clock);
      const { client } = make({ fetch: fn, clock, cfg: { cutDir: dir, tryTimeoutMs: 60_000 } });
      const result = await clock.settle(client.chat(request({ prompt: "which strike" })));
      expect(result).toMatchObject({ ok: true, value: { id: "a" }, attempts: [{ cut: 2 }] });
      const files = readdirSync(dir).sort((a, b) => Number(b.includes("timeout")) - Number(a.includes("timeout")));
      expect(files).toHaveLength(2);
      const [late, long] = files.map((f) => readFileSync(join(dir, f), "utf8"));
      expect(late).toContain("round and round [key]");
      expect(late).toContain("which strike");
      expect(long).toContain('"reason":"truncated"');
      expect(late! + long!).not.toContain(FAKE_KEY);
      expect(JSON.stringify(result)).not.toContain("round and round");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
