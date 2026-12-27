import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { HEARTBEAT_MS, llmBridge } from "../../scripts/llm/bridge.ts";
import type { Clock } from "../../scripts/llm/client.ts";
import { FAKE_KEY, SCHEMA } from "./helpers.ts";
import { FakeProvider, chatAnswer, json } from "./fake-provider.ts";

/** The heartbeat's own clock: a timer fires only when a test says so. */
class Manual implements Clock {
  timers: Array<{ ms: number; fn: () => void }> = [];
  now(): number { return 0; }
  setTimer(ms: number, fn: () => void): () => void {
    const entry = { ms, fn };
    this.timers.push(entry);
    return () => { this.timers = this.timers.filter((t) => t !== entry); };
  }
  fire(): void { const t = this.timers.shift(); t?.fn(); }
}

const provider = new FakeProvider();
let server: ViteDevServer;
let base = "";
let clock: Manual;

beforeAll(async () => {
  await provider.start();
  clock = new Manual();
  server = await createServer({
    configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 },
    plugins: [llmBridge({ env: { VTES_LLM_BASE_URL: provider.baseUrl, VTES_LLM_MODEL: "main/model", VTES_LLM_API_KEY: FAKE_KEY, VTES_LLM_RPM: "6000", VTES_LLM_TIMEOUT_MS: "20000" }, heartbeatClock: clock, log: () => undefined })],
  });
  await server.listen();
  base = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
});
afterAll(async () => { await server.close(); await provider.stop(); });
afterEach(() => { provider.seen = []; clock.timers = []; });

const body = (over: Record<string, unknown> = {}) => JSON.stringify({ role: "strategist", prompt: "pick", schema: SCHEMA, ...over });

/** POST and keep every chunk as it arrives, with the status and the time of the head. */
function open(path: string, data: string, headers: Record<string, string> = {}) {
  const chunks: string[] = [];
  let status = 0;
  let headersSeen = false;
  let closedEarly = false;
  const done = new Promise<void>((resolve) => {
    const req = httpRequest(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", origin: base, ...headers } }, (res) => {
      status = res.statusCode ?? 0; headersSeen = true;
      res.setEncoding("utf8");
      res.on("data", (c: string) => chunks.push(c));
      res.on("end", resolve);
      res.on("close", resolve);
    });
    req.on("error", () => { closedEarly = true; resolve(); });
    req.end(data);
    (open as unknown as { last?: typeof req }).last = req;
  });
  return { chunks, done, get status() { return status; }, get headersSeen() { return headersSeen; }, get closedEarly() { return closedEarly; }, req: (open as unknown as { last: ReturnType<typeof httpRequest> }).last };
}
const until = async (check: () => boolean): Promise<void> => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); expect(check()).toBe(true); };

describe("LLM bridge: keep-alive on the chat route", () => {
  it("sends no byte before the first beat, then the headers and a space at each beat, then the whole answer", async () => {
    let answer: (() => void) | null = null;
    provider.handler = (_s, res) => { answer = () => json(res, 200, chatAnswer('{"id":"a"}')); };
    const r = open("/__vtes_llm/chat", body());
    await until(() => provider.seen.length === 1);
    expect(clock.timers.map((t) => t.ms)).toEqual([HEARTBEAT_MS]);
    await new Promise((x) => setTimeout(x, 30));
    expect(r.headersSeen).toBe(false); // nothing has gone out yet

    clock.fire();
    await until(() => r.headersSeen && r.chunks.length === 1);
    expect(r.status).toBe(200);
    expect(r.chunks.join("")).toBe(" ");
    expect(clock.timers.map((t) => t.ms)).toEqual([HEARTBEAT_MS]); // the next beat is set

    clock.fire();
    await until(() => r.chunks.join("") === "  ");

    answer!();
    await r.done;
    const text = r.chunks.join("");
    expect(text.startsWith("  ")).toBe(true);
    expect(JSON.parse(text)).toMatchObject({ ok: true, value: { id: "a" } }); // leading spaces are legal JSON
    expect(clock.timers).toHaveLength(0); // the beat stopped with the answer
  });

  it("an answer before the first beat is an ordinary JSON reply with no spaces", async () => {
    provider.handler = (_s, res) => json(res, 200, chatAnswer('{"id":"a"}'));
    const r = open("/__vtes_llm/chat", body());
    await r.done;
    expect(r.status).toBe(200);
    expect(r.chunks.join("")).toMatch(/^\{/);
    expect(clock.timers).toHaveLength(0);
  });

  it("scrubs the key from an answer that comes after beats", async () => {
    let answer: (() => void) | null = null;
    provider.handler = (_s, res) => { answer = () => json(res, 200, chatAnswer(JSON.stringify({ note: `key ${FAKE_KEY}` }))); };
    const r = open("/__vtes_llm/chat", body({ schema: { name: "free", schema: { type: "object" } } }));
    await until(() => provider.seen.length === 1);
    clock.fire();
    await until(() => r.chunks.length === 1);
    answer!();
    await r.done;
    expect(r.chunks.join("")).not.toContain(FAKE_KEY);
    expect(JSON.parse(r.chunks.join("")).value.note).toBe("key [key]");
  });

  it("a client that leaves still aborts the provider request, and the beat stops", async () => {
    let providerClosed = false;
    provider.handler = (_s, res) => { res.on("close", () => { providerClosed = true; }); };
    const r = open("/__vtes_llm/chat", body());
    await until(() => provider.seen.length === 1);
    clock.fire();
    await until(() => r.headersSeen);
    r.req.destroy();
    await until(() => providerClosed);
    await until(() => clock.timers.length === 0);
  });

  it("refuses before any beat: a malformed request, a foreign origin and a wrong type", async () => {
    const malformed = open("/__vtes_llm/chat", body({ timeoutMs: 5 }));
    await malformed.done;
    expect(malformed.status).toBe(400);
    expect(JSON.parse(malformed.chunks.join(""))).toHaveProperty("error");

    const foreign = open("/__vtes_llm/chat", body(), { origin: "http://evil.example" });
    await foreign.done;
    expect(foreign.status).toBe(403);

    const wrongType = open("/__vtes_llm/chat", body(), { "content-type": "text/plain" });
    await wrongType.done;
    expect(wrongType.status).toBe(415);

    expect(clock.timers).toHaveLength(0); // no beat was ever armed
    expect(provider.seen).toHaveLength(0);
  });

  it("status answers at once and arms no beat", async () => {
    const r = open("/__vtes_llm/status", "{}");
    await r.done;
    expect(r.status).toBe(200);
    expect(clock.timers).toHaveLength(0);
  });
});
