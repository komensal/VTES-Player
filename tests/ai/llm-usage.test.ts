import { describe, expect, it } from "vitest";
import { readChatResult } from "../../src/ai/llm-browser-transport.ts";
import { LlmUsage, mergeUsage, usageLines } from "../../src/ai/llm-usage.ts";
import { llmFailure, type LlmChatResult } from "../../src/ai/llm-types.ts";
import { llmUsageTable } from "../../src/ui/llm-usage-view.ts";

const answered = (model: string, ms: number, retries = 0, tokens: [number, number] | null = [100, 40]): LlmChatResult => ({
  ok: true, value: {}, model, latencyMs: ms,
  attempts: [{ model, ok: true, retries, latencyMs: ms, ...(tokens ? { promptTokens: tokens[0], completionTokens: tokens[1] } : {}) }],
});

describe("LLM usage counters", () => {
  it("counts requests, failures, retries, fallbacks, latency and tokens per kind, role and model", () => {
    const usage = new LlmUsage();
    usage.record("direct", "strategist", answered("m1", 10_000, 1));
    usage.record("direct", "strategist", answered("m1", 20_000, 0, null));
    usage.record("direct", "strategist", llmFailure("timeout", "m1", [{ model: "m1", ok: false, error: "timeout", retries: 2, latencyMs: 90_000 }]));
    // a backup answers after m1 failed: m1 is fallen back FROM, m2 answered
    usage.record("direct", "strategist", {
      ok: true, value: {}, model: "m2", latencyMs: 30_000,
      attempts: [{ model: "m1", ok: false, error: "overloaded", retries: 3, latencyMs: 20_000 }, { model: "m2", ok: true, retries: 0, latencyMs: 10_000, promptTokens: 7, completionTokens: 3 }],
    });
    usage.record("playbook", "playbook", answered("m1", 5000));
    const rows = Object.fromEntries(usage.snapshot().map((r) => [`${r.kind}/${r.model}`, r]));
    expect(rows["direct/m1"]).toMatchObject({ requests: 4, failures: 2, retries: 6, fallbacks: 1, answered: 2, latencyMs: 30_000, tokenReports: 1, promptTokens: 100, completionTokens: 40 });
    expect(rows["direct/m2"]).toMatchObject({ requests: 1, failures: 0, fallbacks: 0, answered: 1, tokenReports: 1, promptTokens: 7 });
    expect(rows["playbook/m1"]).toMatchObject({ role: "playbook", requests: 1 });
    expect(usage.snapshot()).toHaveLength(3);
  });

  it("does not count a cancelled request, or a model skipped for its cooldown", () => {
    const usage = new LlmUsage();
    usage.record("direct", "strategist", llmFailure("aborted", "m1", [{ model: "m1", ok: false, error: "aborted", retries: 0, latencyMs: 3 }]));
    usage.record("direct", "strategist", {
      ok: true, value: {}, model: "m2", latencyMs: 1,
      attempts: [{ model: "m1", ok: false, retries: 0, latencyMs: 0, skipped: true }, { model: "m2", ok: true, retries: 0, latencyMs: 1 }],
    });
    expect(usage.snapshot().map((r) => r.model)).toEqual(["m2"]);
  });

  it("counts a bot's own fall back to Balanced", () => {
    const usage = new LlmUsage();
    usage.recordFallback("direct", "strategist", "m1");
    expect(usage.snapshot()[0]).toMatchObject({ model: "m1", requests: 0, fallbacks: 1 });
  });

  it("merges snapshots without changing either, and survives a structured clone (a worker message)", () => {
    const a = new LlmUsage(); a.record("direct", "strategist", answered("m1", 1000));
    const b = new LlmUsage(); b.record("direct", "strategist", answered("m1", 3000)); b.record("direct", "strategist", answered("m2", 1000));
    const sa = a.snapshot(), sb = b.snapshot();
    const merged = mergeUsage(structuredClone(sa), structuredClone(sb));
    expect(merged.find((r) => r.model === "m1")).toMatchObject({ requests: 2, answered: 2, latencyMs: 4000 });
    expect(merged).toHaveLength(2);
    expect(sa[0]!.requests).toBe(1);
    expect(mergeUsage([], null)).toEqual([]);
  });

  it("counts answers that were cut off and asked again, through the bridge and a merge", () => {
    const read = readChatResult({ ok: true, value: {}, model: "m1", latencyMs: 5, attempts: [{ model: "m1", ok: true, retries: 3, cut: 2, latencyMs: 5 }] })!;
    const a = new LlmUsage(); a.record("direct", "strategist", read); a.record("direct", "strategist", answered("m1", 1000));
    const merged = mergeUsage(a.snapshot(), a.snapshot());
    expect(merged[0]).toMatchObject({ retries: 6, cut: 4 });
    expect(usageLines(merged)[0]).toContain("6 retries (4 cut-off answers), 0 fallbacks");
    const none = new LlmUsage(); none.record("direct", "strategist", answered("m1", 1000));
    expect(none.snapshot()[0]).not.toHaveProperty("cut");
  });

  it("prints a line and a table with the same figures", () => {
    const usage = new LlmUsage();
    usage.record("direct", "strategist", answered("m1", 12_000, 1));
    usage.record("direct", "strategist", llmFailure("timeout", "m1", [{ model: "m1", ok: false, error: "timeout", retries: 0, latencyMs: 9 }]));
    const snap = usage.snapshot();
    expect(usageLines(snap)[0]).toBe("direct / strategist / m1: 2 requests, 1 failed, 1 retries, 0 fallbacks, mean 12.0 s, tokens 100+40");
    const html = llmUsageTable(snap);
    expect(html).toContain("<td>direct</td><td>strategist</td><td>m1</td><td>2</td><td>1</td><td>1</td><td>0</td><td>12.0 s</td><td>100 + 40</td>");
    expect(llmUsageTable([])).toBe("");
    // a provider that reports no tokens says so rather than showing zero
    const none = new LlmUsage(); none.record("direct", "strategist", answered("m1", 1000, 0, null));
    expect(llmUsageTable(none.snapshot())).toContain("not reported");
    // model names are escaped
    const odd = new LlmUsage(); odd.record("direct", "strategist", answered("<b>x</b>", 1000));
    expect(llmUsageTable(odd.snapshot())).not.toContain("<b>x</b>");
  });
});
