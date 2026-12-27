import { afterEach, describe, expect, it, vi } from "vitest";
import { browserLlmTransport, llmBridgeAvailable, llmBridgeStatus, llmBridgeTest, readChatResult } from "../../src/ai/llm-browser-transport.ts";
import type { LlmChatRequest } from "../../src/ai/llm-types.ts";

const request: LlmChatRequest = { role: "strategist", prompt: "p", schema: { name: "choice", schema: { type: "object" } }, model: "m1" };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("browser transport to the LLM bridge", () => {
  it("posts the request to the bridge and rebuilds the result from its known fields", async () => {
    const fetchMock = vi.fn(async () => reply({
      ok: false, error: "timeout", message: "provider text with acct-123 and sk-LEAK", model: "m1", latencyMs: 5, injected: "x",
      attempts: [{ model: "m1", ok: false, error: "timeout", retries: 1, latencyMs: 5, body: "acct-123" }],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await browserLlmTransport()(request);
    expect(fetchMock).toHaveBeenCalledWith("/__vtes_llm/chat", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toMatchObject({ model: "m1", role: "strategist" });
    expect(result).toMatchObject({ ok: false, error: "timeout", message: "The provider did not answer in time." });
    expect(JSON.stringify(result)).not.toMatch(/acct-123|sk-LEAK|injected/);
  });

  it("sends a trial's own deadline and patience on, and puts no deadline of its own on the fetch", async () => {
    const fetchMock = vi.fn(async () => reply({ ok: true, value: { id: "a" }, model: "m1", latencyMs: 3, attempts: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await browserLlmTransport()({ ...request, timeoutMs: 600_000, patient: true });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ timeoutMs: 600_000, patient: true });
    // nothing here may cut a ten-minute request short: only the caller's own signal can end it
    expect(init.signal).toBeUndefined();
    const controller = new AbortController();
    await browserLlmTransport()(request, controller.signal);
    expect((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].signal).toBe(controller.signal);
  });

  it("accepts a good answer and refuses a malformed or unsuccessful one", async () => {
    vi.stubGlobal("fetch", async () => reply({ ok: true, value: { id: "a" }, model: "m1", latencyMs: 3, attempts: [{ model: "m1", ok: true, retries: 0, latencyMs: 3, promptTokens: 9 }] }));
    expect(await browserLlmTransport()(request)).toMatchObject({ ok: true, value: { id: "a" }, model: "m1" });
    expect(readChatResult({ ok: false, error: "made-up-code", model: "m", attempts: [] })).toBeNull();
    expect(readChatResult(null)).toBeNull();
    vi.stubGlobal("fetch", async () => reply({ error: "no" }, 403));
    expect(await browserLlmTransport()(request)).toMatchObject({ ok: false, error: "unavailable_here" });
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502 }));
    expect(await browserLlmTransport()(request)).toMatchObject({ ok: false, error: "bad_request" });
  });

  it("reports a network failure and a cancel without throwing", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    expect(await browserLlmTransport()(request)).toMatchObject({ ok: false, error: "network" });
    const controller = new AbortController();
    controller.abort();
    expect(await browserLlmTransport()(request, controller.signal)).toMatchObject({ ok: false, error: "aborted" });
  });

  it("reads provider status and the connection test, showing only our own sentences", async () => {
    vi.stubGlobal("fetch", async (url: string) => url.endsWith("/status")
      ? reply({ configured: true, host: "api.example", hasKey: true, roles: { strategist: "s", tactician: "t", playbook: "p" }, engines: [{ name: "default", label: "default", model: "s", paid: false, hasKey: true, rpm: 30, baseUrl: "https://leak.example", apiKey: "sk-LEAK" }], fallbackModels: ["b"], problems: [], apiKey: "sk-LEAK" })
      : reply({ configured: true, reachable: false, message: "acct-123 says no", roles: { strategist: { model: "s", state: "unknown" }, playbook: null }, engines: [{ name: "default", label: "default", model: "s", reachable: false, message: "acct-123 says no", state: "unknown" }] }));
    const status = await llmBridgeStatus({ playbook: "mine" });
    expect(status).toEqual({ configured: true, host: "api.example", hasKey: true, roles: { strategist: "s", tactician: "t", playbook: "p" }, engines: [{ name: "default", label: "default", model: "s", paid: false, hasKey: true, rpm: 30 }], fallbackModels: ["b"], problems: [] });
    expect(JSON.stringify(status)).not.toMatch(/leak|sk-LEAK/);
    const test = await llmBridgeTest();
    expect(test).toEqual({ configured: true, reachable: false, message: null, roles: { strategist: { model: "s", state: "unknown" }, tactician: null, playbook: null }, engines: [{ name: "default", label: "default", model: "s", reachable: false, message: null, state: "unknown" }] });
  });

  it("sends the per-role overrides, and only the ones that are set", async () => {
    const fetchMock = vi.fn(async () => reply({ configured: false, host: null, hasKey: false, roles: { strategist: null, tactician: null, playbook: null }, engines: [], fallbackModels: [], problems: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await llmBridgeStatus({ strategist: "s1", playbook: "" });
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ overrides: { strategist: "s1" } });
  });

  it("is unavailable, and sends nothing, in a build without the dev server", async () => {
    expect(llmBridgeAvailable()).toBe(true); // vitest runs as the dev build
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DEV", false);
    expect(llmBridgeAvailable()).toBe(false);
    expect(await browserLlmTransport()(request)).toMatchObject({ ok: false, error: "unavailable_here" });
    expect(await llmBridgeStatus()).toBeNull();
    expect(await llmBridgeTest()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
