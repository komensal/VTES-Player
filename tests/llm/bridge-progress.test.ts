/**
 * The bridge's progress lines (boty-2-liga 7.12a; D19): a request that asks for progress gets one JSON
 * line per state change and the result as the last line; a request that does not ask gets the old body,
 * one JSON document, so an old reader still works.
 */
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { llmBridge } from "../../scripts/llm/bridge.ts";
import { FAKE_KEY, SCHEMA } from "./helpers.ts";
import { FakeProvider, chatAnswer, json } from "./fake-provider.ts";

const provider = new FakeProvider();
let server: ViteDevServer;
let base = "";

beforeAll(async () => {
  await provider.start();
  server = await createServer({
    configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 },
    plugins: [llmBridge({ env: { VTES_LLM_BASE_URL: provider.baseUrl, VTES_LLM_MODEL: "main/model", VTES_LLM_API_KEY: FAKE_KEY, VTES_LLM_RPM: "6000", VTES_LLM_TIMEOUT_MS: "20000" }, log: () => undefined })],
  });
  await server.listen();
  base = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
});
afterAll(async () => { await server.close(); await provider.stop(); });
afterEach(() => { provider.seen = []; });

const body = (over: Record<string, unknown> = {}) => JSON.stringify({ role: "strategist", prompt: "pick", schema: SCHEMA, ...over });

function post(data: string): Promise<{ status: number; type: string; text: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(`${base}/__vtes_llm/chat`, { method: "POST", headers: { "content-type": "application/json", origin: base } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => { text += c; });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), text }));
    });
    req.on("error", reject);
    req.end(data);
  });
}

/** The first try is cut off at the token limit; the second is good. */
function cutThenGood(): void {
  provider.handler = (_s, res) => json(res, 200, provider.seen.length === 1
    ? { choices: [{ message: { content: '{"id"' }, finish_reason: "length" }] }
    : chatAnswer('{"id":"a"}'));
}

describe("LLM bridge: progress lines", () => {
  it("sends a line per state change and the result last, when progress is asked for", async () => {
    cutThenGood();
    const r = await post(body({ progress: true, maxTries: 3 }));
    expect(r.status).toBe(200);
    expect(r.type).toContain("ndjson");
    const lines = r.text.split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lines.slice(0, -1)).toEqual([
      { progress: { state: "sent", attempt: 1 } },
      { progress: { state: "failed", attempt: 1, code: "truncated" } },
      { progress: { state: "sent", attempt: 2 } },
    ]);
    expect(lines.at(-1)).toMatchObject({ ok: true, value: { id: "a" } });
    // The result is what it always was: no wrapper.
    expect(lines.at(-1)).not.toHaveProperty("progress");
  });

  it("an old-style reader gets one JSON document and no progress line (the control)", async () => {
    cutThenGood();
    const r = await post(body({ maxTries: 3 }));
    expect(r.type).toContain("application/json");
    expect(r.text).not.toContain("progress");
    expect(JSON.parse(r.text)).toMatchObject({ ok: true, value: { id: "a" } });
  });

  it("puts nothing of the provider or the key in a progress line, whatever the provider wrote", async () => {
    provider.handler = (_s, res) => json(res, 500, { error: `ACCOUNT-9931 and ${FAKE_KEY}` });
    const r = await post(body({ progress: true, maxTries: 1 }));
    expect(r.text).not.toContain("ACCOUNT");
    expect(r.text).not.toContain(FAKE_KEY);
    const last = JSON.parse(r.text.trim().split("\n").at(-1)!) as Record<string, unknown>;
    expect(last).toMatchObject({ ok: false, error: "provider_error" });
  });

  it("refuses a try count that is not a small whole number", async () => {
    for (const bad of [0, 11, 2.5, "3"]) {
      const r = await post(body({ maxTries: bad }));
      expect(r.status).toBe(400);
    }
    expect(provider.seen).toHaveLength(0);
  });
});
