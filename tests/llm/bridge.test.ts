import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { build, createServer, type ViteDevServer } from "vite";
import { llmBridge } from "../../scripts/llm/bridge.ts";
import { ollamaBridge } from "../../scripts/ollama-bridge.ts";
import { FAKE_KEY, SCHEMA } from "./helpers.ts";
import { FakeProvider, chatAnswer, json } from "./fake-provider.ts";

const provider = new FakeProvider();
const elsewhere = new FakeProvider(); // where a redirect would send the key
let server: ViteDevServer;
let base = "";
let lines: string[] = [];
/** Every byte the browser could have received: bodies and headers of every response. */
let received: string[] = [];

const envFor = (extra: Record<string, string> = {}) => ({
  VTES_LLM_BASE_URL: provider.baseUrl, VTES_LLM_MODEL: "main/model", VTES_LLM_API_KEY: FAKE_KEY, VTES_LLM_TIMEOUT_MS: "20000", VTES_LLM_RPM: "6000", ...extra,
});

async function startServer(env: Record<string, string>, fetchImpl?: typeof fetch): Promise<{ server: ViteDevServer; base: string }> {
  const s = await createServer({ configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 }, plugins: [llmBridge({ env, log: (l) => lines.push(l), ...(fetchImpl ? { fetch: fetchImpl } : {}) })] });
  await s.listen();
  return { server: s, base: `http://127.0.0.1:${(s.httpServer!.address() as AddressInfo).port}` };
}

async function post(path: string, data: unknown, over: { origin?: string | null; type?: string; method?: string; raw?: string } = {}, at = base) {
  const headers: Record<string, string> = { "content-type": over.type ?? "application/json" };
  if (over.origin !== null) headers["origin"] = over.origin ?? at;
  const response = await fetch(`${at}${path}`, { method: over.method ?? "POST", headers, ...(over.method === "GET" ? {} : { body: over.raw ?? JSON.stringify(data) }) });
  const text = await response.text();
  const headerLines: string[] = [];
  response.headers.forEach((value, name) => headerLines.push(`${name}: ${value}`));
  received.push(text, headerLines.join("\n"));
  return { status: response.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() as any };
}

const chatBody = (over: Record<string, unknown> = {}) => ({ role: "strategist", prompt: "pick", schema: SCHEMA, ...over });
const completionsHandler = (content: string) => (_s: unknown, res: import("node:http").ServerResponse) => json(res, 200, chatAnswer(content));

beforeAll(async () => { await provider.start(); await elsewhere.start(); ({ server, base } = await startServer(envFor())); });
afterAll(async () => { await server.close(); await provider.stop(); await elsewhere.stop(); });
beforeEach(() => { provider.seen = []; elsewhere.seen = []; lines = []; received = []; });
afterEach(() => {
  // the one assertion every test shares: the key is nowhere the browser or a log could see it
  expect(received.join("\n")).not.toContain(FAKE_KEY);
  expect(lines.join("\n")).not.toContain(FAKE_KEY);
});

describe("LLM bridge: chat", () => {
  it("sends the request to the provider with the key, and answers the browser without it", async () => {
    provider.handler = completionsHandler('{"id":"a"}');
    const r = await post("/__vtes_llm/chat", chatBody());
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, value: { id: "a" }, model: "main/model" });
    expect(provider.seen).toHaveLength(1);
    expect(provider.seen[0]!.path).toBe("/v1/chat/completions");
    expect(provider.seen[0]!.headers["authorization"]).toBe(`Bearer ${FAKE_KEY}`); // the provider gets it, the browser does not
    expect(JSON.parse(provider.seen[0]!.body)).toMatchObject({ model: "main/model", response_format: { type: "json_schema" } });
    expect(r.text).not.toContain(FAKE_KEY);
    expect(lines.length).toBeGreaterThan(0); // a log line was written, and the afterEach checks it too
  });

  it("uses each role's model and a per-request override", async () => {
    const own = await startServer(envFor({ VTES_LLM_MODEL_PLAYBOOK: "play/model", VTES_LLM_MODEL_STRATEGIST: "strat/model" }));
    try {
      provider.handler = completionsHandler('{"id":"b"}');
      await post("/__vtes_llm/chat", chatBody({ role: "playbook" }), {}, own.base);
      await post("/__vtes_llm/chat", chatBody({ role: "strategist" }), {}, own.base);
      await post("/__vtes_llm/chat", chatBody({ role: "strategist", model: "trial/model" }), {}, own.base);
      expect(provider.seen.map((s) => JSON.parse(s.body).model)).toEqual(["play/model", "strat/model", "trial/model"]);
    } finally { await own.server.close(); }
  });

  it("carries a trial's own deadline and patience through, and never cuts the request shorter", async () => {
    // the configured deadline is the 1 s minimum; the provider answers after 1.5 s
    const quick = await startServer(envFor({ VTES_LLM_TIMEOUT_MS: "1000" }));
    try {
      provider.handler = (_s, res) => { setTimeout(() => json(res, 200, chatAnswer('{"id":"a"}')), 1500); };
      const cut = await post("/__vtes_llm/chat", chatBody({ noBackup: true }), {}, quick.base);
      expect(cut.json).toMatchObject({ ok: false, error: "timeout" });
      const waited = await post("/__vtes_llm/chat", chatBody({ noBackup: true, timeoutMs: 8000, patient: true }), {}, quick.base);
      expect(waited.json).toMatchObject({ ok: true, value: { id: "a" } });
      // a patient request is patient with an overloaded provider, too: two 503s, then an answer
      let n = 0;
      provider.handler = (_s, res) => (n++ < 2 ? json(res, 503, {}) : json(res, 200, chatAnswer('{"id":"b"}')));
      const patient = await post("/__vtes_llm/chat", chatBody({ noBackup: true, timeoutMs: 60_000, patient: true }), {}, quick.base);
      expect(patient.json).toMatchObject({ ok: true, value: { id: "b" } });
      expect(n).toBe(3);
    } finally { await quick.server.close(); }
  }, 30_000);

  it("refuses a malformed deadline or patience flag", async () => {
    provider.handler = completionsHandler('{"id":"a"}');
    for (const bad of [{ timeoutMs: 10 }, { timeoutMs: 4_000_000 }, { timeoutMs: "600" }, { timeoutMs: 1.5 }, { patient: "yes" }]) {
      expect((await post("/__vtes_llm/chat", chatBody(bad))).status).toBe(400);
    }
    expect(provider.seen).toHaveLength(0);
    expect((await post("/__vtes_llm/chat", chatBody({ timeoutMs: 600_000, patient: true }))).status).toBe(200);
  });

  it("does not echo the key when the provider does", async () => {
    // a rejected key, with the key in the body, a header and the status line's neighbour
    provider.handler = (_s, res) => json(res, 401, { error: `bad key ${FAKE_KEY} for account acct-9` }, { "x-echo": FAKE_KEY });
    let r = await post("/__vtes_llm/chat", chatBody());
    expect(r.json).toMatchObject({ ok: false, error: "key_rejected" });
    expect(r.text).not.toContain("acct-9");
    // a withdrawn model whose error text echoes it (not retried, so no real waiting)
    provider.handler = (_s, res) => json(res, 404, { error: `oops ${FAKE_KEY}` });
    r = await post("/__vtes_llm/chat", chatBody({ noBackup: true }));
    expect(r.json).toMatchObject({ ok: false });
    expect(r.text).not.toContain("oops");
    // a "successful" answer that is the key
    provider.handler = completionsHandler(`{"id":"${FAKE_KEY}"}`);
    r = await post("/__vtes_llm/chat", chatBody());
    expect(r.json).toMatchObject({ ok: false, error: "invalid_answer" });
    // a legal answer whose extra text carries it is still scrubbed from the response
    provider.handler = completionsHandler(JSON.stringify({ id: "a" }));
    r = await post("/__vtes_llm/chat", chatBody({ schema: { name: "free", schema: { type: "object" } }, prompt: FAKE_KEY }));
    expect(r.status).toBe(200);
  });

  it("scrubs the key even from a value the model returns", async () => {
    provider.handler = completionsHandler(JSON.stringify({ note: `the key is ${FAKE_KEY}` }));
    const r = await post("/__vtes_llm/chat", chatBody({ schema: { name: "free", schema: { type: "object" } } }));
    expect(r.json.ok).toBe(true);
    expect(r.json.value.note).toBe("the key is [key]");
  });

  it("never follows a redirect, so the key goes to no other host", async () => {
    provider.handler = (_s, res) => { res.writeHead(302, { Location: `http://127.0.0.1:${elsewhere.port}/steal` }); res.end(); };
    elsewhere.handler = (_s, res) => json(res, 200, chatAnswer('{"id":"a"}'));
    const r = await post("/__vtes_llm/chat", chatBody());
    expect(r.json).toMatchObject({ ok: false, error: "redirect" });
    expect(provider.seen).toHaveLength(1);
    expect(elsewhere.seen).toHaveLength(0);
  });

  it("makes no request at all when no provider is configured", async () => {
    // the client would call this for any request it made; with no provider it must never exist
    const neverCalled = vi.fn(async () => new Response("{}", { status: 200 }));
    const bare = await startServer({}, neverCalled as unknown as typeof fetch);
    try {
      const r = await post("/__vtes_llm/chat", chatBody(), {}, bare.base);
      expect(r.json).toMatchObject({ ok: false, error: "not_configured" });
      expect((await post("/__vtes_llm/status", {}, {}, bare.base)).json).toMatchObject({ configured: false });
      expect((await post("/__vtes_llm/test", {}, {}, bare.base)).json).toMatchObject({ configured: false, reachable: false });
      expect(neverCalled).not.toHaveBeenCalled();
      expect(provider.seen).toHaveLength(0);
    } finally { await bare.server.close(); }
    // positive control: the same stub is called once a provider is configured
    const used = vi.fn(async () => new Response(JSON.stringify(chatAnswer('{"id":"a"}')), { status: 200 }));
    const set = await startServer(envFor(), used as unknown as typeof fetch);
    try {
      expect((await post("/__vtes_llm/chat", chatBody(), {}, set.base)).json).toMatchObject({ ok: true });
      expect(used).toHaveBeenCalledTimes(1);
    } finally { await set.server.close(); }
  });

  it("rejects a malformed request before it reaches the provider", async () => {
    for (const bad of [
      chatBody({ role: "admin" }), chatBody({ prompt: "" }), chatBody({ prompt: 5 }), chatBody({ schema: { name: "has space", schema: {} } }),
      chatBody({ schema: { name: "ok", schema: [] } }), chatBody({ model: "bad model!" }), chatBody({ noBackup: "yes" }), chatBody({ maxTokens: 0 }), chatBody({ maxTokens: 1.5 }), [],
    ]) {
      expect((await post("/__vtes_llm/chat", bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    expect(provider.seen).toHaveLength(0);
  });
});

describe("LLM bridge: status and connection test", () => {
  it("reports who is configured and which model each role uses, without the key", async () => {
    const r = await post("/__vtes_llm/status", { overrides: { playbook: "mine/play" } });
    expect(r.json).toMatchObject({ configured: true, hasKey: true, host: `127.0.0.1:${provider.port}`, roles: { strategist: "main/model", playbook: "mine/play" } });
    expect(provider.seen).toHaveLength(0); // status asks nobody
  });

  it("reports a wrong playbook model as unavailable and the strategist model as available", async () => {
    provider.handler = (_s, res) => json(res, 200, { data: [{ id: "main/model" }, { id: "other/model" }] });
    const r = await post("/__vtes_llm/test", { overrides: { playbook: "no/such-model" } });
    expect(r.json).toMatchObject({ configured: true, reachable: true, message: null, roles: { strategist: { model: "main/model", state: "available" }, playbook: { model: "no/such-model", state: "unavailable" } } });
    expect(provider.seen[0]!.path).toBe("/v1/models");
    expect(provider.seen[0]!.headers["authorization"]).toBe(`Bearer ${FAKE_KEY}`);
    // positive control: a right playbook model is available
    const ok = await post("/__vtes_llm/test", { overrides: { playbook: "other/model" } });
    expect(ok.json.roles.playbook).toMatchObject({ model: "other/model", state: "available" });
  });

  it("says unknown, with a fixed sentence, when the provider will not list models", async () => {
    provider.handler = (_s, res) => json(res, 401, { error: FAKE_KEY });
    const r = await post("/__vtes_llm/test", {});
    expect(r.json).toMatchObject({ reachable: false, message: expect.stringMatching(/rejected the API key/), roles: { strategist: { state: "unknown" } } });
  });
});

describe("LLM bridge: the local-only guard", () => {
  it("refuses a foreign origin, a wrong method, a non-JSON body and an oversized body before the provider hears of it", async () => {
    provider.handler = completionsHandler('{"id":"a"}');
    expect((await post("/__vtes_llm/chat", chatBody(), { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("/__vtes_llm/chat", chatBody(), { origin: null })).status).toBe(403);
    expect((await post("/__vtes_llm/chat", chatBody(), { origin: "http://127.0.0.1:1" })).status).toBe(403); // another local page
    expect((await post("/__vtes_llm/chat", chatBody(), { method: "GET" })).status).toBe(403);
    expect((await post("/__vtes_llm/chat", chatBody(), { type: "text/plain" })).status).toBe(415);
    expect((await post("/__vtes_llm/chat", chatBody({ prompt: "x".repeat(1_100_000) }))).status).toBe(413);
    expect((await post("/__vtes_llm/chat", null, { raw: "{not json" })).status).toBe(400);
    expect(provider.seen).toHaveLength(0);
    // positive control: the same request from the game page goes through
    expect((await post("/__vtes_llm/chat", chatBody())).status).toBe(200);
    expect(provider.seen).toHaveLength(1);
  });

  it("guards the status and test routes too", async () => {
    for (const path of ["/__vtes_llm/status", "/__vtes_llm/test"]) {
      expect((await post(path, {}, { origin: "https://evil.example" })).status, path).toBe(403);
    }
  });

  it("leaves other paths to the rest of the server", async () => {
    const r = await post("/__vtes_llm/nothing", {});
    expect(r.status).not.toBe(200);
    expect(r.text).not.toContain(FAKE_KEY);
  });
});

describe("LLM bridge: dev server only", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "vtes-build-"));
    writeFileSync(join(dir, "index.html"), '<!doctype html><script type="module" src="./main.js"></script>');
    writeFileSync(join(dir, "main.js"), 'console.log("static page");');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("is applied only when serving", () => {
    expect(llmBridge({ env: envFor() }).apply).toBe("serve");
  });

  it("leaves no bridge route, variable name or key in a production build", async () => {
    const result = await build({
      root: dir, configFile: false, logLevel: "silent", plugins: [llmBridge({ env: envFor() }), ollamaBridge()],
      build: { write: false, minify: false },
    });
    const outputs = (Array.isArray(result) ? result : [result as { output: Array<{ type: string; code?: string; source?: string | Uint8Array }> }]).flatMap((r) => ("output" in r ? r.output : []));
    const text = outputs.map((o) => (o.type === "chunk" ? o.code : String(o.source ?? ""))).join("\n");
    expect(text).toContain("static page"); // a real bundle was inspected
    for (const needle of ["__vtes_llm", "VTES_LLM", FAKE_KEY, "vtes-llm-bridge"]) expect(text, needle).not.toContain(needle);
  });
});

describe("the Ollama bridge uses the same guard", () => {
  it("refuses the same five things before it reaches Ollama", async () => {
    const real = globalThis.fetch;
    const upstream = vi.fn(async () => new Response("{}", { status: 200 }));
    const s = await createServer({ configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 }, plugins: [ollamaBridge()] });
    await s.listen();
    const at = `http://127.0.0.1:${(s.httpServer!.address() as AddressInfo).port}`;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (String(input).startsWith(at) ? real(input, init) : upstream())) as typeof fetch;
    try {
      const body = { model: "qwen3:8b" };
      expect((await post("/__vtes_ollama/status", body, { origin: "https://evil.example" }, at)).status).toBe(403);
      expect((await post("/__vtes_ollama/status", body, { method: "GET" }, at)).status).toBe(403);
      expect((await post("/__vtes_ollama/status", body, { type: "text/plain" }, at)).status).toBe(415);
      expect((await post("/__vtes_ollama/decide", { model: "qwen3:8b", prompt: "x".repeat(600_000) }, {}, at)).status).toBe(413);
      expect((await post("/__vtes_ollama/status", null, { raw: "{broken" }, at)).status).toBe(400);
      expect(upstream).not.toHaveBeenCalled();
      // positive control: the game page gets through to Ollama
      expect((await post("/__vtes_ollama/status", body, {}, at)).status).toBeLessThan(500);
      expect(upstream).toHaveBeenCalledTimes(1);
    } finally { globalThis.fetch = real; await s.close(); }
  });
});

describe("the dev server does not hand out the key file", () => {
  it("refuses to serve .env.local to a page", async () => {
    const root = mkdtempSync(join(tmpdir(), "vtes-root-"));
    writeFileSync(join(root, ".env.local"), `VTES_LLM_API_KEY=${FAKE_KEY}\n`);
    writeFileSync(join(root, "index.html"), "<!doctype html><title>x</title>");
    const s = await createServer({ root, configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 } });
    await s.listen();
    const at = `http://127.0.0.1:${(s.httpServer!.address() as AddressInfo).port}`;
    try {
      for (const path of ["/.env.local", "/.env.local?raw", `/@fs/${root.replace(/\\/g, "/")}/.env.local`]) {
        const r = await fetch(`${at}${path}`);
        const text = await r.text();
        expect(text, path).not.toContain(FAKE_KEY);
        expect(r.status, path).not.toBe(200);
      }
      // positive control: an ordinary file in the same root is served
      expect(await (await fetch(`${at}/index.html`)).text()).toContain("<title>x</title>");
    } finally { await s.close(); rmSync(root, { recursive: true, force: true }); }
  });
});
