import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LlmClient } from "../../scripts/llm/client.ts";
import { nodeFetch } from "../../scripts/llm/node-fetch.ts";
import { FAKE_KEY, config, request } from "./helpers.ts";
import { FakeProvider, chatAnswer, json } from "./fake-provider.ts";

const provider = new FakeProvider();
const elsewhere = new FakeProvider(); // where a redirect would send the key
beforeAll(async () => { await provider.start(); await elsewhere.start(); });
afterAll(async () => { await provider.stop(); await elsewhere.stop(); });
beforeEach(() => { provider.seen = []; elsewhere.seen = []; });

const url = (path: string): string => `${provider.baseUrl}${path}`;

describe("node-fetch: the client's default transport", () => {
  it("is the default of the client, and the built-in fetch (undici, 300 s) is not", () => {
    const text = readFileSync("scripts/llm/client.ts", "utf8");
    expect(text).toContain("options.fetch ?? nodeFetch");
    expect(text).not.toMatch(/\bfetch\(input, init\)/);
  });

  it("sets no socket, header or request timeout of its own", () => {
    const text = readFileSync("scripts/llm/node-fetch.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(text).not.toMatch(/setTimeout|\.timeout|headersTimeout|bodyTimeout|requestTimeout|keepAliveTimeout|AbortSignal\.timeout/);
    expect(text).not.toMatch(/rejectUnauthorized|NODE_TLS_REJECT_UNAUTHORIZED/);
  });

  it("answers a POST with status, headers and a readable body, sending the body and headers", async () => {
    provider.handler = (_s, res) => json(res, 200, { a: 1 }, { "Retry-After": "7" });
    const r = await nodeFetch(url("/x"), { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${FAKE_KEY}` }, body: '{"q":"é"}' });
    expect(r.status).toBe(200);
    expect(r.ok).toBe(true);
    expect(r.headers.get("retry-after")).toBe("7");
    expect(await r.json()).toEqual({ a: 1 });
    expect(provider.seen[0]).toMatchObject({ method: "POST", path: "/v1/x", body: '{"q":"é"}' });
    expect(provider.seen[0]!.headers["authorization"]).toBe(`Bearer ${FAKE_KEY}`);
    expect(Number(provider.seen[0]!.headers["content-length"])).toBe(Buffer.byteLength('{"q":"é"}'));
  });

  it("returns a 3xx as it is and never asks the second host", async () => {
    provider.handler = (_s, res) => { res.writeHead(302, { Location: `${elsewhere.baseUrl}/steal` }); res.end(); };
    const r = await nodeFetch(url("/x"), { method: "POST", headers: { Authorization: `Bearer ${FAKE_KEY}` }, body: "{}", redirect: "error" });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toContain(elsewhere.baseUrl);
    await new Promise((r2) => setTimeout(r2, 50));
    expect(elsewhere.seen).toHaveLength(0);
    expect(provider.seen).toHaveLength(1);
  });

  it("a redirect is the client's redirect failure, with no request to the other host", async () => {
    provider.handler = (_s, res) => { res.writeHead(307, { Location: `${elsewhere.baseUrl}/steal` }); res.end(); };
    const client = new LlmClient({ config: config({ baseUrl: provider.baseUrl, apiKey: FAKE_KEY }) });
    const result = await client.chat(request());
    expect(result).toMatchObject({ ok: false, error: "redirect" });
    expect(elsewhere.seen).toHaveLength(0);
    expect(JSON.stringify(result)).not.toContain(FAKE_KEY);
  });

  it("closes the socket when the signal fires, while waiting for the headers", async () => {
    let closed = false;
    provider.handler = (_s, res) => { res.on("close", () => { closed = true; }); /* never answers */ };
    const controller = new AbortController();
    const pending = nodeFetch(url("/slow"), { method: "POST", body: "{}", signal: controller.signal });
    for (let i = 0; i < 200 && provider.seen.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    for (let i = 0; i < 200 && !closed; i++) await new Promise((r) => setTimeout(r, 5));
    expect(closed).toBe(true);
  });

  it("closes the socket and ends the body with an error when the signal fires while reading", async () => {
    let closed = false;
    provider.handler = (_s, res) => { res.on("close", () => { closed = true; }); res.writeHead(200, { "Content-Type": "application/json" }); res.write("{"); };
    const controller = new AbortController();
    const r = await nodeFetch(url("/x"), { method: "POST", body: "{}", signal: controller.signal });
    const reading = r.text();
    controller.abort();
    await expect(reading).rejects.toBeDefined();
    for (let i = 0; i < 200 && !closed; i++) await new Promise((r2) => setTimeout(r2, 5));
    expect(closed).toBe(true);
  });

  it("is already aborted: no request is made", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(nodeFetch(url("/x"), { method: "POST", body: "{}", signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(provider.seen).toHaveLength(0);
  });

  it("lets the client's size cap stop an oversized body, and stops reading it", async () => {
    let closed = false;
    provider.handler = (_s, res) => {
      res.on("close", () => { closed = true; });
      res.writeHead(200, { "Content-Type": "application/json" });
      const chunk = "x".repeat(16 * 1024);
      const timer = setInterval(() => { if (res.destroyed) clearInterval(timer); else res.write(chunk); }, 1);
    };
    const client = new LlmClient({ config: config({ baseUrl: provider.baseUrl, apiKey: FAKE_KEY }), maxResponseBytes: 64 * 1024, maxRetries: 0 });
    const result = await client.chat(request());
    expect(result).toMatchObject({ ok: false, error: "too_large" });
    for (let i = 0; i < 200 && !closed; i++) await new Promise((r) => setTimeout(r, 5));
    expect(closed).toBe(true);
  });

  it("makes a dropped connection a plain network failure with no text of its own", async () => {
    provider.handler = (_s, res) => { res.socket?.destroy(); };
    const error = await nodeFetch(url("/x"), { method: "POST", body: "{}" }).then(() => null, (e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toBe("network");
    expect(error!.message).not.toContain("127.0.0.1");

    // dropped half way through the body
    provider.handler = (_s, res) => { res.writeHead(200, { "content-length": "100" }); res.write("{"); setTimeout(() => res.socket?.destroy(), 10); };
    const r = await nodeFetch(url("/x"), { method: "POST", body: "{}" });
    await expect(r.text()).rejects.toMatchObject({ message: "network" });
  });

  it("never lets an echoed key reach the client's result, even when the provider's error carries it", async () => {
    provider.handler = (_s, res) => json(res, 401, { error: { message: `bad key ${FAKE_KEY} for acct-9` } });
    const lines: string[] = [];
    const client = new LlmClient({ config: config({ baseUrl: provider.baseUrl, apiKey: FAKE_KEY }), log: (l) => lines.push(l) });
    const result = await client.chat(request());
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result) + lines.join("\n")).not.toContain(FAKE_KEY);
    expect(JSON.stringify(result) + lines.join("\n")).not.toContain("acct-9");
  });

  it("answers the client end to end, and lists models through it", async () => {
    provider.handler = (s, res) => (s.path.endsWith("/models") ? json(res, 200, { data: [{ id: "main/model" }] }) : json(res, 200, chatAnswer('{"id":"a"}')));
    const client = new LlmClient({ config: config({ baseUrl: provider.baseUrl, apiKey: FAKE_KEY }) });
    expect(await client.chat(request())).toMatchObject({ ok: true, value: { id: "a" } });
    expect(await client.listModels()).toEqual({ ok: true, models: ["main/model"] });
  });

  it("fails plainly for an unreachable https address and a scheme it does not speak", async () => {
    const error = await nodeFetch("https://127.0.0.1:1/x", { method: "GET" }).then(() => null, (e: Error) => e);
    expect(error).toBeInstanceOf(Error); // nothing listens; the point is that no option disables checks
    const bad = await nodeFetch("ftp://127.0.0.1/x").then(() => null, (e: Error) => e);
    expect(bad!.message).toBe("network");
  });

  it("a server that answers late is waited for (no timeout of its own)", async () => {
    const slow: Server = createServer((_req, res) => { setTimeout(() => json(res, 200, { late: true }), 400); });
    await new Promise<void>((r) => slow.listen(0, "127.0.0.1", r));
    try {
      const port = (slow.address() as AddressInfo).port;
      const r = await nodeFetch(`http://127.0.0.1:${port}/x`, { method: "POST", body: "{}" });
      expect(await r.json()).toEqual({ late: true });
    } finally { slow.closeAllConnections(); await new Promise((r) => slow.close(r)); }
  });
});
