import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LlmClient } from "../../scripts/llm/client.ts";
import { enumSchema, splitOptions } from "../../scripts/llm/decisions.ts";
import { resolveLlmConfig } from "../../scripts/llm/env.ts";
import { FAKE_KEY, FakeClock, answer, config, request, stubFetch, type Call } from "./helpers.ts";

const BASE = "https://google.test/v1beta";
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `play:Card ${i}:-:m1:${i}`);
const ask = (values: string[]) => request({ system: "rules", prompt: "the table", schema: enumSchema("choice", [{ name: "id", values }]) });

type Questions = Record<string, { type: string; instructions: string; criteria: Record<string, string> }>;
const questionsOf = (call: Call): Questions => call.body["questions"] as Questions;

/** Answers every question with the key `pick` chooses among its criteria. */
function decisions(pick: (keys: string[], name: string) => string, tokens = 1000): Response | ((call: Call) => Response) {
  return (call: Call) => new Response(JSON.stringify({
    answers: Object.fromEntries(Object.entries(questionsOf(call)).map(([name, q]) => [name, { type: "choice", choice: pick(Object.keys(q.criteria), name), probabilities: {}, confidence: 1 }])),
    usage: { total_input_tokens: tokens, total_output_tokens: 0 },
  }), { status: 200 });
}

function make(handler: (call: Call, n: number) => Response, cfg: Parameters<typeof config>[0] = {}) {
  const clock = new FakeClock();
  const stub = stubFetch(handler, clock);
  const client = new LlmClient({ config: config({ api: "decisions", baseUrl: BASE, defaultModel: "gemini-decision-2", ...cfg }), fetch: stub.fn, clock, random: () => 0.5 });
  return { client, clock, calls: stub.calls };
}
const picking = (pick: (keys: string[], name: string) => string, tokens?: number) => decisions(pick, tokens) as (call: Call) => Response;

describe("Decisions API engine", () => {
  it("asks one choice question over the offered ids, with Google's key header, and counts tokens", async () => {
    const { client, clock, calls } = make(picking((keys) => keys[1]!, 1234));
    const result = await clock.settle(client.chat(ask(["pass", "bleed:m1"])));
    expect(result).toMatchObject({ ok: true, value: { id: "bleed:m1" }, model: "gemini-decision-2", attempts: [{ ok: true, promptTokens: 1234, completionTokens: 0 }] });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`${BASE}/decisions`);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe(FAKE_KEY);
    expect(headers["Authorization"]).toBeUndefined();
    expect(Object.keys(calls[0]!.body).sort()).toEqual(["input", "model", "questions"]);
    expect(calls[0]!.body["input"]).toBe("the table");
    expect(questionsOf(calls[0]!)["id"]).toMatchObject({ type: "choice", criteria: { "pass": "", "bleed:m1": "" } });
    expect(questionsOf(calls[0]!)["id"]!.instructions).toContain("rules");
    expect(JSON.stringify(result)).not.toContain(FAKE_KEY);
  });

  it("uses aliases for ids the API would refuse as keys, and gives the id back", async () => {
    const long = `play:${"x".repeat(200)}`;
    const { client, clock, calls } = make(picking((keys) => keys[1]!));
    expect(await clock.settle(client.chat(ask(["pass", long])))).toMatchObject({ ok: true, value: { id: long } });
    expect(questionsOf(calls[0]!)["id"]!.criteria).toEqual({ opt001: "pass", opt002: long });
  });

  it("splits more than 255 options into groups and runs a final over the winners", async () => {
    const offered = ids(600);
    const { client, clock, calls } = make(picking((keys, name) => (name === "id" ? keys[2]! : keys.at(-1)!)));
    const result = await clock.settle(client.chat(ask(offered)));
    const groups = splitOptions(offered);
    expect(groups.map((g) => g.length)).toEqual([200, 200, 200]);
    expect(groups.flat()).toEqual(offered);
    expect(calls).toHaveLength(2);
    expect(Object.values(questionsOf(calls[0]!)).map((q) => Object.keys(q.criteria))).toEqual(groups);
    expect(Object.keys(questionsOf(calls[1]!)["id"]!.criteria)).toEqual(groups.map((g) => g.at(-1)!));
    // one decision in the counters, both requests' tokens in it
    expect(result).toMatchObject({ ok: true, value: { id: offered.at(-1) }, attempts: [{ ok: true, promptTokens: 2000 }] });
    if (result.ok) expect(result.attempts).toHaveLength(1);
    // no group is ever left with a single option; 255 are not split
    for (const n of [256, 511, 766]) expect(Math.min(...splitOptions(ids(n)).map((g) => g.length))).toBeGreaterThan(1);
    const whole = make(picking((keys) => keys[0]!));
    await whole.clock.settle(whole.client.chat(ask(ids(255))));
    expect(whole.calls).toHaveLength(1);
  });

  it("refuses an answer that names nothing offered", async () => {
    const { client, clock, calls } = make(picking(() => "not-offered"));
    expect(await clock.settle(client.chat(ask(["a", "b"])))).toMatchObject({ ok: false, error: "invalid_answer" });
    expect(calls).toHaveLength(3);
  });

  it("sends nothing for a request that is not a choice among listed values", async () => {
    const { client, clock, calls } = make(picking((keys) => keys[0]!));
    const free = request({ schema: { name: "plan", schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } } });
    expect(await clock.settle(client.chat(free))).toMatchObject({ ok: false, error: "bad_request" });
    expect(calls).toHaveLength(0);
  });

  it("reports a refused request without a second protocol's retry", async () => {
    const { client, clock, calls } = make(() => new Response("{}", { status: 400 }));
    expect(await clock.settle(client.chat(ask(["a", "b"])))).toMatchObject({ ok: false, error: "bad_request" });
    expect(calls).toHaveLength(1);
  });

  it("keeps within the input tokens a minute, however many requests run at once", async () => {
    const { client, clock, calls } = make(picking((keys) => keys[0]!, 20_000), { tpm: 45_000 });
    // The first teaches the client what a request costs.
    await clock.settle(client.chat(ask(["a", "b"])));
    await clock.settle(Promise.all(Array.from({ length: 6 }, () => client.chat(ask(["a", "b"])))));
    expect(calls).toHaveLength(7);
    for (const call of calls) expect(calls.filter((c) => c.at > call.at - 60_000 && c.at <= call.at).length).toBeLessThanOrEqual(2);
    // negative control: without a limit they all go within the minute
    const free = make(picking((keys) => keys[0]!, 20_000));
    await free.clock.settle(Promise.all(Array.from({ length: 6 }, () => free.client.chat(ask(["a", "b"])))));
    expect(free.calls.at(-1)!.at - free.calls[0]!.at).toBeLessThan(1000);
  });

  it("sends the reference before the decision, and nothing extra without one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vtes-ref-"));
    try {
      const referenceFile = join(dir, "rules.md");
      writeFileSync(referenceFile, "A minion may not act while locked.");
      const with_ = make(picking((keys) => keys[0]!), { referenceFile });
      await with_.clock.settle(with_.client.chat(ask(["a", "b"])));
      expect(with_.calls[0]!.body["input"]).toBe("RULES REFERENCE (the official rulebook):\nA minion may not act while locked.\n\nTHE DECISION:\nthe table");
      const without = make(picking((keys) => keys[0]!));
      await without.clock.settle(without.client.chat(ask(["a", "b"])));
      expect(without.calls[0]!.body["input"]).toBe("the table");
      // A missing file must not be passed off as a run with the rules.
      const missing = make(picking((keys) => keys[0]!), { referenceFile: join(dir, "none.md") });
      await expect(missing.clock.settle(missing.client.chat(ask(["a", "b"])))).rejects.toThrow();
      expect(missing.calls).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("leaves a chat engine as it was", async () => {
    const { client, clock, calls } = make(() => answer("a"), { api: "chat", baseUrl: "https://provider.test/v1" });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(calls[0]!.url).toBe("https://provider.test/v1/chat/completions");
    expect(calls[0]!.body["messages"]).toBeDefined();
  });

  it("reads the protocol and the token limit from the environment", () => {
    const env = { VTES_LLM_BASE_URL: BASE, VTES_LLM_MODEL: "gemini-decision-2" };
    expect(resolveLlmConfig({ ...env, VTES_LLM_API: "decisions", VTES_LLM_TPM: "45000" }).config).toMatchObject({ api: "decisions", tpm: 45_000 });
    expect(resolveLlmConfig(env).config).not.toHaveProperty("api");
    const wrong = resolveLlmConfig({ ...env, VTES_LLM_API: "google" });
    expect(wrong.config).toBeNull();
    expect(wrong.problems).toEqual(["VTES_LLM_API must be chat or decisions (or left out)."]);
  });
});
