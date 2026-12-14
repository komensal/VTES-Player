import { describe, expect, it } from "vitest";
import { emptyStore, modelStore, type TrialPartial, type TrialPlayed, type TrialStore } from "../../src/ui/model-trial-store.ts";
import { formatTrialReport, reliabilityProblems, trialReport } from "../../src/ui/model-trial-report.ts";
import { aside, played } from "./model-trial-helpers.ts";

const A = "stub/a", B = "stub/b";
const refVp = (d: number): number => d % 5; // 0..4, so the reference has spread

/** A store of `deals` reference games and one model whose games differ from them by `diff(d)`. */
function build(deals: number, models: Record<string, { vp?: (d: number) => number; blunders?: (d: number) => number; games?: (d: number) => TrialPlayed | ReturnType<typeof aside> | null; failed?: number[]; stopped?: string }>): TrialStore {
  const store = emptyStore(1, "v");
  for (let d = 0; d < deals; d++) store.reference[d] = played(d, { vp: refVp(d), blunders: 1 });
  for (const [name, spec] of Object.entries(models)) {
    const ms = modelStore(store, name);
    for (let d = 0; d < deals; d++) {
      const game = spec.games ? spec.games(d) : played(d, { vp: spec.vp ? spec.vp(d) : refVp(d), blunders: spec.blunders ? spec.blunders(d) : 1 });
      if (game) ms.games[d] = game;
    }
    for (const d of spec.failed ?? []) { delete ms.games[d]; ms.partial[d] = { state: "failed", reason: "x", answers: [], usage: [] } satisfies TrialPartial; }
    if (spec.stopped) ms.stopped = { reason: spec.stopped };
  }
  return store;
}

/** Zero-mean noise of a given size: alternating +s / -s. */
const noise = (d: number, s: number): number => (d % 2 === 0 ? s : -s);

describe("model trial report: verdicts", () => {
  it("keeps a close result and says there are too few games to call it better", () => {
    // +0.2 VP on average with swings of 4.5: the margin is about 0.9
    const row = trialReport(build(100, { [A]: { vp: (d) => refVp(d) + 0.2 + noise(d, 4.5) } }), { deals: 100 }).models[0]!;
    expect(row.vp!.mean).toBeCloseTo(0.2, 5);
    expect(row.vp!.margin).toBeGreaterThan(0.8);
    expect(row.vp!.margin).toBeLessThan(1);
    expect(row.verdict).toBe("kept");
    expect(row.better).toBe(false);
    expect(row.note).toMatch(/too few games to call it better/);
    expect(formatTrialReport(trialReport(build(100, { [A]: { vp: (d) => refVp(d) + 0.2 + noise(d, 4.5) } }), { deals: 100 }))).toMatch(/KEPT\. Not shown better than Balanced: \+0\.20 VP with a margin of ±0\.89\. There are too few games to call it better/);
  });

  it("calls a kept model better only when the whole margin lies above zero", () => {
    const better = trialReport(build(100, { [A]: { vp: (d) => refVp(d) + 1 + noise(d, 0.5) } }), { deals: 100 }).models[0]!;
    expect(better).toMatchObject({ verdict: "kept", better: true });
    expect(better.note).toMatch(/^Better than Balanced: \+1\.00 VP/);
    // positive and negative controls around the line: the same mean with a wide margin is not better
    const wide = trialReport(build(100, { [A]: { vp: (d) => refVp(d) + 1 + noise(d, 8) } }), { deals: 100 }).models[0]!;
    expect(wide).toMatchObject({ verdict: "kept", better: false });
  });

  it("eliminates a model whose whole VP margin lies below zero, with that reason", () => {
    const row = trialReport(build(100, { [A]: { vp: (d) => refVp(d) - 1 + noise(d, 0.5) } }), { deals: 100 }).models[0]!;
    expect(row.verdict).toBe("eliminated");
    expect(row.reasons).toHaveLength(1);
    expect(row.reasons[0]).toMatch(/fewer victory points than Balanced: -1\.00 VP, the whole 95% margin/);
    // negative control: a margin that crosses zero is kept
    expect(trialReport(build(100, { [A]: { vp: (d) => refVp(d) - 0.3 + noise(d, 4) } }), { deals: 100 }).models[0]!.verdict).toBe("kept");
  });

  it("eliminates a model with clearly more blunder hits than Balanced", () => {
    const row = trialReport(build(100, { [A]: { blunders: (d) => 3 + (d % 2) } }), { deals: 100 }).models[0]!;
    expect(row.verdict).toBe("eliminated");
    expect(row.reasons[0]).toMatch(/more blunder hits than Balanced/);
    expect(row.blunderPer100).toBeCloseTo(350, 5);
    // negative controls: not clearly more (margin crosses zero), and fewer
    expect(trialReport(build(100, { [A]: { blunders: (d) => 1 + noise(d, 3) + 0.1 } }), { deals: 100 }).models[0]!.verdict).toBe("kept");
    expect(trialReport(build(100, { [A]: { blunders: () => 0 } }), { deals: 100 }).models[0]!.verdict).toBe("kept");
  });

  it("eliminates a model that cannot finish its games, and one above the failure-rate limit", () => {
    const loops = trialReport(build(20, { [A]: { games: (d) => (d % 2 === 0 ? aside(d, "over-cap") : played(d, { vp: refVp(d) })) } }), { deals: 20 }).models[0]!;
    expect(loops.verdict).toBe("eliminated");
    expect(loops.reasons[0]).toMatch(/cannot finish its games: 10 of 20 went over 400 choices/);
    expect(loops.overCap).toBe(10);
    const failing = trialReport(build(20, { [A]: { failed: [0, 1, 2, 3, 4, 5, 6] } }), { deals: 20 }).models[0]!;
    expect(failing.verdict).toBe("eliminated");
    expect(failing.reasons[0]).toMatch(/failure rate is above the limit: a request failed in 7 of 20 games/);
    expect(failing.failedGames).toBe(7);
    // negative controls: exactly at the limit (6 of 20) is kept, and so is a model with failures but under it
    expect(trialReport(build(20, { [A]: { failed: [0, 1, 2, 3, 4, 5] } }), { deals: 20 }).models[0]!.verdict).toBe("kept");
    expect(trialReport(build(20, { [A]: { games: (d) => (d === 0 ? aside(d, "over-cap") : played(d, { vp: refVp(d) })) } }), { deals: 20 }).models[0]!.verdict).toBe("kept");
  });

  it("keeps the early-stop reason, and eliminates a stopped model whatever its other numbers", () => {
    const row = trialReport(build(12, { [A]: { stopped: "Its failure rate is above the limit." } }), { deals: 12 }).models[0]!;
    expect(row).toMatchObject({ verdict: "eliminated" });
    expect(row.reasons).toEqual(["Its failure rate is above the limit."]);
  });

  it("makes no verdict from a handful of games", () => {
    // one failed game of one is 100%, and a first game of -4 VP is one game: neither eliminates
    const one = trialReport(build(1, { [A]: { failed: [0] } }), { deals: 1 }).models[0]!;
    expect(one).toMatchObject({ verdict: "pending", played: 0, failedGames: 1 });
    const low = trialReport(build(5, { [A]: { vp: (d) => refVp(d) - 4 } }), { deals: 5 }).models[0]!;
    expect(low.verdict).toBe("kept");
    expect(low.note).toMatch(/Too few finished games/);
    expect(reliabilityProblems({ played: 1, failed: 2, overCap: 0 })).toEqual([]);
    expect(reliabilityProblems({ played: 2, failed: 8, overCap: 0 })).toHaveLength(1);
  });

  it("counts a model's retries and failures beside its play, and never holds retries against it", () => {
    const store = build(12, { [A]: {} });
    const g = store.models[A]!.games[0] as TrialPlayed;
    g.usage = [{ kind: "direct", role: "strategist", model: A, requests: 80, failures: 2, retries: 40, fallbacks: 0, answered: 78, latencyMs: 78 * 30_000, tokenReports: 80, promptTokens: 240_000, completionTokens: 24_000 }];
    const row = trialReport(store, { deals: 12 }).models[0]!;
    expect(row).toMatchObject({ requests: 80, failedRequests: 2, retries: 40, meanAnswerMs: 30_000, promptTokens: 240_000, completionTokens: 24_000, tokensReported: true });
    expect(row.verdict).toBe("kept");
    expect(formatTrialReport(trialReport(store, { deals: 12 }))).not.toContain("cut off");
    g.usage[0]!.cut = 5;
    expect(trialReport(store, { deals: 12 }).models[0]).toMatchObject({ cut: 5, verdict: "kept" });
    expect(formatTrialReport(trialReport(store, { deals: 12 }))).toContain("40, of them 5 answers cut off and asked again");
  });

  it("compares kept models with one another only when the margin separates them", () => {
    const store = build(100, { [A]: { vp: (d) => refVp(d) + 1 + noise(d, 0.2) }, [B]: { vp: (d) => refVp(d) + noise(d, 0.2) } });
    const report = trialReport(store, { deals: 100 });
    expect(report.pairings).toHaveLength(1);
    expect(report.pairings[0]).toMatchObject({ a: A, b: B, better: A });
    const same = trialReport(build(100, { [A]: { vp: (d) => refVp(d) + noise(d, 4) }, [B]: { vp: (d) => refVp(d) - noise(d, 4) } }), { deals: 100 });
    expect(same.pairings[0]!.better).toBeNull();
    expect(formatTrialReport(same)).toMatch(/The margin does not separate them/);
  });

  it("counts only the first `deals` deals, so a report never reaches past what was asked", () => {
    const store = build(20, { [A]: { vp: (d) => (d < 10 ? refVp(d) : 100) } });
    expect(trialReport(store, { deals: 10 }).models[0]!.vp).toMatchObject({ n: 10, mean: 0 });
    expect(trialReport(store, { deals: 20 }).models[0]!.vp!.mean).toBeGreaterThan(40);
  });
});

describe("model trial report: the text", () => {
  const store = build(30, { [A]: { vp: (d) => refVp(d) + noise(d, 0.4) }, [B]: { failed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] } });
  store.models[A]!.games[0] = played(0, { vp: refVp(0), usage: [{ kind: "direct", role: "strategist", model: A, requests: 70, failures: 1, retries: 9, fallbacks: 0, answered: 69, latencyMs: 69 * 41_200, tokenReports: 70, promptTokens: 210_000, completionTokens: 21_000 }] });
  const text = formatTrialReport(trialReport(store, { deals: 30 }));

  it("lists Balanced, then each model, with the figures the owner needs, in plain words", () => {
    expect(text).toMatch(/^MODEL TRIAL: seed 1, 30 deals/);
    expect(text).toMatch(/Balanced +30\/30 .*reference/);
    expect(text).toMatch(/stub\/a +30\/30 .*kept/);
    expect(text).toMatch(/stub\/b +18\/30 .*eliminated/);
    for (const needle of ["victory points beyond Balanced", "blunder hits:", "suspicious hits:", "choices replaced by the safety layer", "requests:", "failed:", "retries (the provider's unreliability, not the model's play)", "mean answer time 41.2 s", "tokens: 210,000 prompt + 21,000 answer", "set aside after a failed request", "verdict: ELIMINATED. Its failure rate is above the limit"]) {
      expect(text).toContain(needle);
    }
    expect(text).toContain("The owner makes the final choice.");
  });

  it("prints the same report for the same store", () => {
    expect(formatTrialReport(trialReport(store, { deals: 30 }))).toBe(text);
  });
});
