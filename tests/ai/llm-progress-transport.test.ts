/** The browser transport reads the bridge's progress lines (boty-2-liga 7.12a; D19). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserLlmTransport, readProgress } from "../../src/ai/llm-browser-transport.ts";
import type { LlmChatRequest, LlmProgress } from "../../src/ai/llm-types.ts";

const request: LlmChatRequest = { role: "tactician", prompt: "p", schema: { name: "choice", schema: { type: "object" } }, engine: "muse" };
const result = { ok: true, value: { id: "a" }, model: "m1", latencyMs: 5, attempts: [] };
afterEach(() => vi.unstubAllGlobals());

/** A response whose body arrives in the given pieces, one read each. */
function streamed(pieces: string[], status = 200): Response {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) { for (const p of pieces) controller.enqueue(encoder.encode(p)); controller.close(); },
  }), { status });
}

describe("browser transport: progress lines", () => {
  it("asks the bridge for progress only when it has someone to tell", async () => {
    const fetchMock = vi.fn(async () => streamed([JSON.stringify(result)]));
    vi.stubGlobal("fetch", fetchMock);
    await browserLlmTransport()(request);
    await browserLlmTransport()(request, undefined, () => undefined);
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string) as Record<string, unknown>);
    expect(bodies[0]).not.toHaveProperty("progress");
    expect(bodies[1]).toMatchObject({ progress: true, engine: "muse" });
  });

  it("hands each progress line over as it arrives, even when a line is split across reads, and returns the result", async () => {
    const lines = [
      JSON.stringify({ progress: { state: "sent", attempt: 1 } }),
      JSON.stringify({ progress: { state: "failed", attempt: 1, code: "truncated" } }),
      JSON.stringify({ progress: { state: "sent", attempt: 2 } }),
      JSON.stringify(result),
    ].join("\n");
    vi.stubGlobal("fetch", async () => streamed([lines.slice(0, 20), lines.slice(20, 75), lines.slice(75)]));
    const seen: LlmProgress[] = [];
    const got = await browserLlmTransport()(request, undefined, (p) => seen.push(p));
    expect(seen).toEqual([{ state: "sent", attempt: 1 }, { state: "failed", attempt: 1, code: "truncated" }, { state: "sent", attempt: 2 }]);
    expect(got).toMatchObject({ ok: true, value: { id: "a" } });
  });

  it("reads an old-style body, spaces and one JSON document, as the result alone", async () => {
    vi.stubGlobal("fetch", async () => streamed(["  ", "  ", JSON.stringify(result)]));
    const seen: LlmProgress[] = [];
    expect(await browserLlmTransport()(request, undefined, (p) => seen.push(p))).toMatchObject({ ok: true });
    expect(seen).toEqual([]);
  });

  it("rebuilds a progress line from its known fields and drops one that is not", () => {
    expect(readProgress({ state: "failed", attempt: 2, code: "truncated", extra: "provider text" })).toEqual({ state: "failed", attempt: 2, code: "truncated" });
    expect(readProgress({ state: "slot" })).toEqual({ state: "slot" });
    // Negative controls: a made-up state, a made-up code, a missing or absurd number.
    expect(readProgress({ state: "pondering", attempt: 1 })).toBeNull();
    expect(readProgress({ state: "failed", attempt: 1, code: "my card is Deflection" })).toBeNull();
    expect(readProgress({ state: "sent" })).toBeNull();
    expect(readProgress({ state: "sent", attempt: 5000 })).toBeNull();
    expect(readProgress(null)).toBeNull();
  });

  it("ignores a progress line that is not JSON, and a refusal still reads as one", async () => {
    vi.stubGlobal("fetch", async () => streamed(["garbage\n", JSON.stringify({ error: "no" })], 403));
    const seen: LlmProgress[] = [];
    expect(await browserLlmTransport()(request, undefined, (p) => seen.push(p))).toMatchObject({ ok: false, error: "unavailable_here" });
    expect(seen).toEqual([]);
  });

  it("a connection that breaks mid-answer is a network failure, and a cancel is a cancel", async () => {
    const broken = (): Response => new Response(new ReadableStream({ pull() { throw new TypeError("terminated"); } }), { status: 200 });
    vi.stubGlobal("fetch", async () => broken());
    expect(await browserLlmTransport()(request, undefined, () => undefined)).toMatchObject({ ok: false, error: "network" });
    const controller = new AbortController();
    controller.abort();
    expect(await browserLlmTransport()(request, controller.signal, () => undefined)).toMatchObject({ ok: false, error: "aborted" });
  });
});
