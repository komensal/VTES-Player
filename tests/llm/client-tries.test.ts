/**
 * The table's count of failed tries and the progress the client reports (boty-2-liga 7.12a, 7.12b; D19).
 *
 * `maxTries` is the ONE place that decides the third try has failed at a table. A trial sends no
 * `maxTries` and keeps the client's own limits, which the controls below pin.
 */
import { describe, expect, it } from "vitest";
import { LlmClient } from "../../scripts/llm/client.ts";
import { BUSY_TRY_MS, type LlmProgress } from "../../src/ai/llm-types.ts";
import { FAKE_KEY, FakeClock, answer, completion, config, request, stubFetch } from "./helpers.ts";

function make(doFetch: typeof fetch, cfg: Parameters<typeof config>[0] = {}) {
  const clock = new FakeClock();
  const client = new LlmClient({ config: config(cfg), fetch: doFetch, clock, random: () => 0.5 });
  const events: LlmProgress[] = [];
  const ask = (over: Parameters<typeof request>[0] = {}) => clock.settle(client.chat(request(over), undefined, (p) => events.push(p)));
  return { client, clock, events, ask };
}
const status = (code: number, headers: Record<string, string> = {}, body = "{}"): Response => new Response(body, { status: code, headers });
const cut = (): Response => completion('{"id":"a"', {}, "length");

describe("progress: what the client says while a request runs", () => {
  it("says sent for a good answer, with no failure in it", async () => {
    const { fn } = stubFetch(() => answer("a"));
    const { ask, events } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: true });
    expect(events).toEqual([{ state: "sent", attempt: 1 }]);
  });

  it("tells which try failed and why, then that the next is out (a cut answer, then a good one)", async () => {
    const { fn, calls } = stubFetch((_c, n) => (n === 0 ? cut() : answer("a")));
    const { ask, events } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: true, value: { id: "a" } });
    expect(calls).toHaveLength(2);
    expect(events).toEqual([
      { state: "sent", attempt: 1 },
      { state: "failed", attempt: 1, code: "truncated" },
      { state: "sent", attempt: 2 },
    ]);
  });

  it("says slot while it waits for a free request slot (the client paces itself)", async () => {
    const { fn } = stubFetch(() => answer("a"));
    const { ask, events } = make(fn, { rpm: 6 });
    await ask();
    expect(events.map((e) => e.state)).toEqual(["sent"]);
    events.length = 0;
    await ask();
    expect(events.map((e) => e.state)).toEqual(["slot", "sent"]);
  });

  it("carries only states, numbers and codes: nothing the provider wrote", async () => {
    const wrote = "ACCOUNT-4471-and-a-key-sk-ZZZ";
    const { fn } = stubFetch(() => status(500, {}, JSON.stringify({ error: wrote })));
    const { ask, events } = make(fn);
    const result = await ask({ maxTries: 3 });
    expect(result).toMatchObject({ ok: false, error: "provider_error" });
    const text = JSON.stringify(events) + JSON.stringify(result);
    expect(text).not.toContain("ACCOUNT");
    expect(text).not.toContain(FAKE_KEY);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) expect(Object.keys(e).every((k) => ["state", "attempt", "code"].includes(k))).toBe(true);
  });
});

describe("maxTries: three failed tries in a row, then the client gives up", () => {
  it("a cut answer three times is three requests (a trial's own limit is four: the control)", async () => {
    const table = stubFetch(() => cut());
    const t = make(table.fn);
    expect(await t.ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "truncated" });
    expect(table.calls).toHaveLength(3);
    expect(t.events.filter((e) => e.state === "failed").map((e) => (e as { attempt: number }).attempt)).toEqual([1, 2]);
    // Control: without maxTries the client keeps its own limit, one try more.
    const trial = stubFetch(() => cut());
    const c = make(trial.fn);
    expect(await c.ask()).toMatchObject({ ok: false, error: "truncated" });
    expect(trial.calls).toHaveLength(4);
  });

  it("an answer that is no valid JSON for the schema counts too", async () => {
    const { fn, calls } = stubFetch(() => completion("not json"));
    const { ask } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "invalid_answer" });
    expect(calls).toHaveLength(3);
  });

  it("a server error counts each time; a trial retries once more (the control)", async () => {
    const t = stubFetch(() => status(500));
    expect(await make(t.fn).ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "provider_error" });
    expect(t.calls).toHaveLength(3);
    const trial = stubFetch(() => status(500));
    expect(await make(trial.fn).ask()).toMatchObject({ ok: false, error: "provider_error" });
    expect(trial.calls).toHaveLength(4);
  });

  it("a dropped connection counts each time", async () => {
    const { fn, calls } = stubFetch(() => { throw new TypeError("fetch failed"); });
    expect(await make(fn).ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "network" });
    expect(calls).toHaveLength(3);
  });

  it("a try that runs out of its own time counts, and so does a mixture", async () => {
    const mix = [cut, () => status(500), () => completion("nonsense")];
    const { fn, calls } = stubFetch((_c, n) => mix[n % 3]!());
    const { ask } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "invalid_answer" });
    expect(calls).toHaveLength(3);
  });

  it("a good answer on the third try is an answer", async () => {
    const { fn, calls } = stubFetch((_c, n) => (n < 2 ? cut() : answer("b")));
    expect(await make(fn).ask({ maxTries: 3 })).toMatchObject({ ok: true, value: { id: "b" } });
    expect(calls).toHaveLength(3);
  });
});

describe("a failure a repeat cannot mend brings the offer after that one request", () => {
  it("a rejected key", async () => {
    const { fn, calls } = stubFetch(() => status(401));
    const { ask, events } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "key_rejected" });
    expect(calls).toHaveLength(1);
    expect(events.filter((e) => e.state === "failed")).toEqual([]);
  });

  it("an engine that is not configured", async () => {
    const { fn, calls } = stubFetch(() => answer("a"));
    expect(await make(fn).ask({ maxTries: 3, engine: "ghost" })).toMatchObject({ ok: false, error: "unknown_engine" });
    expect(calls).toHaveLength(0);
  });

  it("a model the provider does not have", async () => {
    const { fn, calls } = stubFetch(() => status(404));
    expect(await make(fn).ask({ maxTries: 3 })).toMatchObject({ ok: false, error: "model_unavailable" });
    expect(calls).toHaveLength(1);
  });

  it("a backup the owner configured is still asked when the model is not found", async () => {
    const { fn, calls } = stubFetch((c) => (c.model === "m-main" ? status(404) : answer("a")));
    expect(await make(fn, { fallbackModels: ["m-backup"] }).ask({ maxTries: 3 })).toMatchObject({ ok: true, model: "m-backup" });
    expect(calls.map((c) => c.model)).toEqual(["m-main", "m-backup"]);
  });
});

describe("a busy provider: a minute of refusals is one failed try", () => {
  it("quick refusals do not raise the offer: it waits, and tells the table it is waiting", async () => {
    // The provider refuses four times in a row, then answers: far more than three refusals, well under a minute.
    const { fn, calls } = stubFetch((_c, n) => (n < 4 ? status(429) : answer("a")));
    const { ask, events, clock } = make(fn);
    const started = clock.now();
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: true, value: { id: "a" } });
    expect(calls).toHaveLength(5);
    expect(clock.now() - started).toBeLessThan(BUSY_TRY_MS);
    expect(events.filter((e) => e.state === "busy").length).toBeGreaterThanOrEqual(4);
    expect(events.filter((e) => e.state === "failed")).toEqual([]);
  });

  it("three minutes of refusals are three failed tries, and then it gives up (the control: not before)", async () => {
    const { fn, calls } = stubFetch(() => status(429));
    const { ask, events, clock } = make(fn, { timeoutMs: 3_600_000 });
    const started = clock.now();
    const result = await ask({ maxTries: 3, timeoutMs: 3_600_000 });
    expect(result).toMatchObject({ ok: false, error: "overloaded" });
    const waited = clock.now() - started;
    expect(waited).toBeGreaterThanOrEqual(3 * BUSY_TRY_MS);
    expect(waited).toBeLessThan(5 * BUSY_TRY_MS);
    // Far more than three requests were refused in that time, and each minute was one try.
    expect(calls.length).toBeGreaterThan(5);
    expect(events.filter((e) => e.state === "failed")).toHaveLength(2);
  });

  it("without maxTries a trial gives up after its own few refusals", async () => {
    const { fn, calls } = stubFetch(() => status(429));
    const { ask } = make(fn);
    expect(await ask()).toMatchObject({ ok: false, error: "overloaded" });
    expect(calls).toHaveLength(4);
  });

  it("a refusal between two other failures does not carry the minute over", async () => {
    // refuse, cut, refuse, cut: the busy streak restarts after the cut, so no minute adds up and the two cuts are the only failed tries.
    const script = [() => status(429), cut, () => status(429), cut, () => answer("a")];
    const { fn } = stubFetch((_c, n) => script[n]!());
    const { ask } = make(fn);
    expect(await ask({ maxTries: 3 })).toMatchObject({ ok: true });
  });
});
