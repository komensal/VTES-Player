/**
 * The generation runner (openspec siec-wartosci, tasks 7.1, 7.3, 7.6, 7.7).
 *
 * The three heavy steps (self-play, Python training, the bench) are replaced by cheap stand-ins that count
 * their calls and can be told to fail, so what is pinned here is the RUNNER: the order of the steps, the
 * state it keeps, what resuming repeats and does not repeat, the files it writes, the words it says. The
 * real steps are pinned in their own tests; the tiny end-to-end run is in docs/value-network-design.md.
 */

import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { MatchSummary } from "../../../src/ai/bench.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { excludedGamesFile, replayFolders, runGeneration, pathsOf, type GenerationOptions, type GenerationState, type Steps, type TrainArgs } from "../../../scripts/value/generation.ts";
import { benchWords, markFailed, readLive, renderLive, type LiveStatus } from "../../../scripts/value/live.ts";
import type { BenchResult, BenchSettings } from "../../../scripts/value/bench-run.ts";
import type { RunSummary } from "../../../scripts/value/selfplay-run.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { GB } from "../../../scripts/value/disk.ts";

const scratch = mkdtempSync(path.join(os.tmpdir(), "vtes-gen-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const FIXTURE_MODEL = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");

interface Scenario {
  /** Per bench key: the overall result of the candidate (first side) over the other. */
  gap: Record<string, { difference: number; margin?: number; blunders?: [number, number]; kinds?: [Record<string, number>, Record<string, number>]; errors?: number }>;
}

function summaryOf(g: Scenario["gap"][string]): MatchSummary {
  const margin = g.margin ?? 0.08;
  const per = g.blunders ?? [0.1, 0.1];
  return {
    policies: [
      { name: "gen", games: 100, meanVictoryPoints: 2 + g.difference / 2, standardError: 0.1, wins: 0, ousted: 0 },
      { name: "other", games: 100, meanVictoryPoints: 2 - g.difference / 2, standardError: 0.1, wins: 0, ousted: 0 },
    ],
    difference: g.difference,
    margin,
    significant: Math.abs(g.difference) > margin,
    games: 200, draws: 0, errors: g.errors ?? 0, meanVictoryPointsBySeat: [], errorSeeds: g.errors ? { "boom": 77 } : {},
    blunders: { total: [per[0] * 100, per[1] * 100], perGame: per, byKind: g.kinds ?? [{ "wasted-card": 10 }, { "wasted-card": 10 }] },
  } as MatchSummary;
}

class Harness {
  calls = { selfplay: 0, train: 0, parity: 0, bench: [] as string[] };
  failTrainOnce = false;
  failBenchOn: string | null = null;
  scenario: Scenario = { gap: {} };
  seenSelfplay: unknown[] = [];
  seenTrain: TrainArgs[] = [];
  midRunLive: string[] = [];
  livePath = "";
  steps(): Steps {
    return {
      selfplay: async (o) => {
        this.calls.selfplay++;
        this.seenSelfplay.push(o.settings);
        o.onProgress?.({ step: "selfplay", gamesDone: 50, gamesPlanned: 100, shardsDone: 1, shardsPlanned: 2, gamesPerSecond: 1.5, etaSeconds: 33, bytes: 1000, elapsedSeconds: 33, workers: 2 });
        mkdirSync(o.dir, { recursive: true });
        if (existsSync(this.livePath)) this.midRunLive.push(readFileSync(this.livePath, "utf-8"));
        return fakeSummary(o.dir, o.settings.games);
      },
      train: async (a: TrainArgs) => {
        this.calls.train++;
        this.seenTrain.push(a);
        if (this.failTrainOnce) {
          this.failTrainOnce = false;
          throw new Error("training was killed");
        }
        copyFileSync(FIXTURE_MODEL, a.out);
        a.onStatus({ phase: "training", epoch: 1, epochs: 2, loss: 0.31, device: "Fake GPU" });
        return { stopped: false, report: { device: "Fake GPU", torch: "9.9", samplesTrain: 3150, samplesValidation: 350, games: 100, gamesHeldOut: 10, unfinishedShare: 0, epochs: 2, bestEpoch: 2, durationSeconds: 12, validationVpRmse: 1.2, baselineVpRmse: 1.7, beatsBaseline: true, oustAccuracy: 0.82, baselineOustAccuracy: 0.78 } };
      },
      parity: () => {
        this.calls.parity++;
        return { positions: 1000, maxDrift: 2e-7 };
      },
      bench: async (s: BenchSettings) => {
        const key = s.baseline === "random" ? "vs-random" : s.baseline === "balanced" ? (s.challenger.startsWith("value-search") ? "search-vs-balanced" : "vs-balanced") : "vs-champion";
        if (this.failBenchOn === key) {
          this.failBenchOn = null;
          throw new Error(`bench ${key} was killed`);
        }
        this.calls.bench.push(key);
        const g = this.scenario.gap[key] ?? { difference: 0.5 };
        const overall = summaryOf(g);
        return {
          settings: s, names: ["gen", "other"], overall,
          perPrecon: s.precons.map((precon) => ({ precon, deals: Math.ceil(s.deals / s.precons.length), summary: overall })),
          records: [], workers: 2, seconds: 5,
        } as BenchResult;
      },
    };
  }
}

function fakeSummary(dir: string, games: number): RunSummary {
  return {
    dir, games, samples: games * 35, unfinished: 2, unfinishedShare: 0.02, errors: 0, turns: 1000, decisions: 5000, bytes: games * 5600,
    mixes: { generation0: games }, decks: {}, kinds: {}, exploration: { eligible: 100, explored: 5, share: 0.05 }, unknownCards: 0,
    shardsDone: 2, shardsPlanned: 2, stopped: null, warnings: [], workers: 2, seconds: 66, gamesPerSecond: 1.5,
  } as RunSummary;
}

let n = 0;
function setup(extra: Partial<GenerationOptions> = {}): { h: Harness; root: string; run: (more?: Partial<GenerationOptions>) => ReturnType<typeof runGeneration>; paths: (g: number) => ReturnType<typeof pathsOf> } {
  const root = path.join(scratch, `t${n++}`);
  mkdirSync(root, { recursive: true });
  const h = new Harness();
  h.livePath = pathsOf(root, 1).live;
  const base: GenerationOptions = {
    generation: 1, root, games: 100, shardSize: 50, workers: 2, epochs: 2, deals: 100,
    python: { ok: true, command: "python", args: [], torch: "9.9", device: "Fake GPU" },
    steps: h.steps(), freeBytesFn: () => 500 * GB, now: () => new Date("2026-12-20T10:00:00Z"),
    ...extra,
  };
  return { h, root, run: (more = {}) => runGeneration({ ...base, ...more }), paths: (g) => pathsOf(root, g) };
}

const read = (f: string): string => readFileSync(f, "utf-8");

describe("one generation, in order (7.1)", () => {
  it("runs self-play, training, the export check, the benches, the report, and promotes a proven gain; the first generation also benches value search", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6 }, "vs-random": { difference: 1.5 }, "search-vs-balanced": { difference: -0.3 } };
    const r = await run();
    expect(r.status).toBe("done");
    expect(r.decision).toMatchObject({ promote: true, kind: "promoted" });
    expect(h.calls).toEqual({ selfplay: 1, train: 1, parity: 1, bench: ["vs-balanced", "vs-random", "search-vs-balanced"] });
    const p = paths(1);
    // The model became the champion, and is also kept under its number.
    expect(read(p.champion)).toBe(read(FIXTURE_MODEL));
    expect(existsSync(path.join(p.modelsDir, "gen-1.json"))).toBe(true);
    expect(JSON.parse(read(p.championMeta)).generation).toBe(1);
    // The state says it is done, and holds everything the report was made from.
    const state = JSON.parse(read(p.state)) as GenerationState;
    expect(state.step).toBe("done");
    expect(state.benches.map((b) => b.key)).toEqual(["vs-balanced", "vs-random", "search-vs-balanced"]);
    expect(state.parity).toEqual({ positions: 1000, maxDrift: 2e-7 });
  });

  it("the self-play it asks for is generation 0's mix in generation 1 (no planner share)", async () => {
    const { h, run } = setup();
    await run();
    expect(h.seenSelfplay[0]).toMatchObject({ plannerShare: 0, plannerModel: null, games: 100 });
  });
});

describe("the report names every item the spec lists (7.3)", () => {
  it("settings, data, training device and time, validation error, bench per precon and overall, blunders vs the previous champion, engine errors, the decision", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6, kinds: [{ "wasted-card": 10, "self-oust": 4 }, { "wasted-card": 10, "self-oust": 4 }] }, "vs-random": { difference: 1.5 }, "search-vs-balanced": { difference: -0.3 } };
    const r = await run();
    const text = read(r.reportPath!);
    expect(r.reportPath).toBe(paths(1).report);
    for (const needle of [
      "# Generation 1", "## Settings", "games of self-play", "100", "## Data", "0.5 MB",
      "## Training", "Fake GPU", "12 seconds", "1.200 victory points", "1.700", "beats that guess", "1000 positions",
      "## Bench results", "the planner against the Balanced bot", "the planner against the random bot", "value search against the Balanced bot",
      "| precon | deals | gap (VP) | margin | verdict |", "Malkavian", "Brujah", "Toreador", "| **all** |",
      "## Blunders against the previous champion", "| wasted-card |", "| self-oust |",
      "## Engine errors", "None: no game broke",
      "## Promotion decision", "proven gain", "The new champion is",
      "Does the network beat the heuristic bot?", "BEATS the heuristic", "WORSE than the heuristic",
    ]) expect(text, needle).toContain(needle);
    // The unfinished games are reported, and so are the self-play speed and the exploration share.
    expect(text).toMatch(/turn cap without a winner: 2 \(2\.0%\)/);
    expect(text).toMatch(/1\.50 games a second/);
  });

  it("lists engine errors with their seeds, from self-play and from a bench", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6, errors: 1 } };
    mkdirSync(path.join(paths(1).selfplay, "errors"), { recursive: true });
    writeFileSync(path.join(paths(1).selfplay, "errors", "game-00000007.json"), JSON.stringify({ index: 7, seed: 4242, message: "duplicate option ids offered to E: x | y", recipe: {}, commands: [] }));
    const r = await run();
    const text = read(r.reportPath!);
    expect(text).toContain("self-play game 7, seed 4242: duplicate option ids");
    expect(text).toContain('bench "the planner against the Balanced bot (the heuristic)", seed 77: boom');
    // A bench with engine errors is never trusted for a promotion.
    expect(r.decision).toMatchObject({ promote: false, kind: "bench-errors" });
  });
});

describe("promotion in the runner (7.2)", () => {
  it("too few deals: informational, no champion is written", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 3 } };
    const r = await run({ deals: 10 });
    expect(r.decision).toMatchObject({ promote: false, kind: "informational" });
    expect(existsSync(paths(1).champion)).toBe(false);
    expect(read(r.reportPath!)).toContain("informational only");
  });

  it("no proven gain keeps the champion", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.02 } };
    const r = await run();
    expect(r.decision).toMatchObject({ promote: false, kind: "no-proven-gain" });
    expect(existsSync(paths(1).champion)).toBe(false);
  });

  it("a later generation plays against the champion with the later mix, keeps the replaced champion as its numbered file, and promotes on a proven gain", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6 } };
    await run();
    const before = read(paths(1).champion);
    // Generation 2: a different candidate model.
    const h2 = new Harness();
    h2.livePath = paths(2).live;
    h2.scenario.gap = { "vs-champion": { difference: 0.4 }, "vs-balanced": { difference: 0.9 }, "vs-random": { difference: 2 } };
    const steps = h2.steps();
    const trained = steps.train;
    steps.train = async (a) => {
      const out = await trained(a);
      const j = JSON.parse(read(a.out));
      j.createdAt = "2026-12-21T00:00:00Z";
      writeFileSync(a.out, JSON.stringify(j));
      return out;
    };
    const r = await run({ generation: 2, steps });
    expect(h2.seenSelfplay[0]).toMatchObject({ plannerShare: 0.7 });
    expect((h2.seenSelfplay[0] as { plannerModel: string }).plannerModel).toMatch(/champion\.json$/);
    expect(h2.calls.bench).toEqual(["vs-champion", "vs-balanced", "vs-random"]);
    expect(r.decision!.promote).toBe(true);
    expect(read(paths(2).champion)).not.toBe(before);
    // The old champion is still there under its own number, byte for byte.
    expect(read(path.join(paths(2).modelsDir, "gen-1.json"))).toBe(before);
    expect(read(path.join(paths(2).modelsDir, "gen-2.json"))).toBe(read(paths(2).champion));
    expect(read(r.reportPath!)).toContain("the previous champion stays as `models/value/gen-1.json`");
  });

  it("stronger but sloppier: not promoted, and the report names the detectors that rose", async () => {
    const { h, run, paths } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6 } };
    await run();
    const h2 = new Harness();
    h2.livePath = paths(2).live;
    h2.scenario.gap = { "vs-champion": { difference: 0.5, blunders: [0.2, 0.1], kinds: [{ "wasted-card": 10, "self-oust": 90 }, { "wasted-card": 10, "self-oust": 30 }] } };
    const keep = read(paths(2).champion);
    const r = await run({ generation: 2, steps: h2.steps() });
    expect(r.decision).toMatchObject({ promote: false, kind: "sloppier", detectorsRisen: ["self-oust"] });
    expect(read(paths(2).champion)).toBe(keep);
    const text = read(r.reportPath!);
    expect(text).toContain("stronger but sloppier");
    expect(text).toMatch(/\| self-oust \| 90 \| 30 \| YES \|/);
    expect(text).toMatch(/\| wasted-card \| 10 \| 10 \| no \|/);
  });
});

describe("resuming (7.1)", () => {
  it("a stop during training does not repeat self-play, and a finished bench is not played again", async () => {
    const { h, run, paths } = setup();
    h.failTrainOnce = true;
    await expect(run()).rejects.toThrow(/training was killed/);
    expect(h.calls).toMatchObject({ selfplay: 1, train: 1, parity: 0 });
    expect((JSON.parse(read(paths(1).state)) as GenerationState).step).toBe("training");
    h.failBenchOn = "vs-random";
    await expect(run()).rejects.toThrow(/vs-random was killed/);
    expect(h.calls).toMatchObject({ selfplay: 1, train: 2, parity: 1, bench: ["vs-balanced"] });
    const r = await run();
    expect(r.status).toBe("done");
    // Self-play once, training twice (the first was killed), the parity once, every bench once.
    expect(h.calls).toEqual({ selfplay: 1, train: 2, parity: 1, bench: ["vs-balanced", "vs-random", "search-vs-balanced"] });
  });

  it("a Ctrl+C during the bench stops cleanly and keeps the finished tests", async () => {
    const { h, run, paths } = setup();
    const signal = { stop: false };
    const steps = h.steps();
    const bench = steps.bench;
    steps.bench = async (s, r) => {
      const out = await bench(s, r);
      signal.stop = true;
      return out;
    };
    const r = await run({ steps, signal });
    expect(r.status).toBe("stopped");
    expect(r.reason).toMatch(/stopped on request/);
    expect((JSON.parse(read(paths(1).state)) as GenerationState).benches).toHaveLength(1);
    signal.stop = false;
    const again = await run({ steps: h.steps(), signal });
    expect(again.status).toBe("done");
  });

  it("asking for other settings on a started generation is refused, not silently mixed", async () => {
    const { h, run } = setup();
    h.failTrainOnce = true;
    await expect(run()).rejects.toThrow();
    await expect(run({ games: 200 })).rejects.toThrow(/games = 100 and is now asked for 200/);
    // --restart is the deliberate way.
    const r = await run({ games: 200, restart: true });
    expect(r.status).toBe("done");
  });

  it("a rerun of a finished generation does not promote twice or compare the champion with itself", async () => {
    const { h, run } = setup();
    h.scenario.gap = { "vs-balanced": { difference: 0.6 } };
    const first = await run();
    const calls = JSON.stringify(h.calls);
    const second = await run();
    expect(JSON.stringify(h.calls)).toBe(calls);
    expect(second.decision).toEqual(first.decision);
  });
});

describe("Python missing (7.4)", () => {
  it("stops before anything starts, names what is missing and what to install, and plays no game", async () => {
    const { h, run } = setup({ python: { ok: false, problem: "Python was not found (python: not found). Training needs Python 3.10 or newer with PyTorch. Install Python from https://www.python.org/downloads/ ..." } });
    const r = await run();
    expect(r.status).toBe("stopped");
    expect(r.reason).toMatch(/Python was not found/);
    expect(r.reason).toMatch(/PyTorch/);
    expect(h.calls.selfplay).toBe(0);
    expect(readLive(r.livePath)).toMatchObject({ step: "stopped" });
  });

  it("with the self-play data already there, a missing Python keeps it and does not repeat it later", async () => {
    const { h, run, paths } = setup();
    h.failTrainOnce = true;
    await expect(run()).rejects.toThrow();
    const missing = await run({ python: { ok: false, problem: "Python with PyTorch is missing." } });
    expect(missing.status).toBe("stopped");
    expect(existsSync(paths(1).selfplay)).toBe(true);
    const ok = await run();
    expect(ok.status).toBe("done");
    expect(h.calls.selfplay).toBe(1);
  });
});

describe("the disk budget in the runner (7.7)", () => {
  it("refuses to start when the estimate does not fit the free space, saying how much is needed", async () => {
    const { h, run } = setup({ games: 100_000, freeBytesFn: () => 4 * GB });
    const r = await run();
    expect(r.status).toBe("stopped");
    expect(r.reason).toMatch(/4\.00 GB are free/);
    expect(r.reason).toMatch(/must stay free/);
    expect(h.calls.selfplay).toBe(0);
  });

  it("refuses an estimate over the data budget", async () => {
    const { run } = setup({ games: 100_000, disk: { floorBytes: 3 * GB, budgetBytes: GB / 2 } });
    const r = await run();
    expect(r.reason).toMatch(/over the data budget/);
  });

  it("a self-play that stops for space stops the generation with its reason on the progress page", async () => {
    const { h, run, paths } = setup();
    const steps = h.steps();
    steps.selfplay = async (o) => ({ ...fakeSummary(o.dir, 50), shardsDone: 1, stopped: { reason: "only 2.50 GB are free and 3.00 GB must stay free", needBytes: 600_000_000 } });
    const r = await run({ steps });
    expect(r.status).toBe("stopped");
    expect(r.reason).toMatch(/2\.50 GB are free/);
    const live = read(paths(1).live);
    expect(live).toContain("Why it stopped");
    expect(live).toContain("2.50 GB are free");
    expect(h.calls.train).toBe(0);
  });

  it("removes the training cache and checkpoint after the export", async () => {
    const { h, run, paths } = setup();
    const steps = h.steps();
    const train = steps.train;
    steps.train = async (a) => {
      mkdirSync(a.cache, { recursive: true });
      writeFileSync(path.join(a.cache, "x.npy"), "x");
      mkdirSync(a.checkpoint, { recursive: true });
      return train(a);
    };
    await run({ steps });
    expect(existsSync(paths(1).cache)).toBe(false);
    expect(existsSync(paths(1).ckpt)).toBe(false);
    expect(existsSync(paths(1).model)).toBe(true);
  });
});

describe("the live progress page (7.6)", () => {
  it("reloads itself while running, shows step, games, speed and ETA, and carries its status inside the file", async () => {
    const { h, run, paths } = setup();
    await run();
    const mid = h.midRunLive.at(-1)!;
    expect(mid).toContain('<meta http-equiv="refresh" content="20">');
    expect(mid).toContain("Step 1 of 4");
    const status = readLive(paths(1).live)!;
    expect(status.step).toBe("done");
    // The end state has no reload (nothing more will change) and says the decision and the report.
    expect(read(paths(1).live)).not.toContain("http-equiv");
    expect(read(paths(1).live)).toContain(paths(1).report.replace(/&/g, "&amp;"));
  });

  it("while self-play runs it shows games done of planned, games a second and the time to go", () => {
    const s: LiveStatus = { generation: 3, step: "selfplay", message: "x", startedAt: "a", updatedAt: "b", benches: [], selfplay: { gamesDone: 12_345, gamesPlanned: 100_000, gamesPerSecond: 3.5, etaSeconds: 7.5 * 3600, bytes: 0.4 * 1024 ** 3 } };
    const html = renderLive(s);
    expect(html).toContain("12,345");
    expect(html).toContain("100,000");
    expect(html).toContain("3.50 games a second");
    expect(html).toContain("7.5 hours");
    expect(html).toContain("0.40 GB written");
  });

  it("shows training loss so far, and the newest model's bench against random and against Balanced in plain words", () => {
    const bench = (title: string, difference: number, significant: boolean) => ({ title, deals: 100, difference, margin: 0.07, significant, modelVp: 2.4, otherVp: 1.6, otherName: "the Balanced bot" });
    const s: LiveStatus = {
      generation: 1, step: "bench", message: "m", startedAt: "a", updatedAt: "b",
      training: { phase: "done", epoch: 12, epochs: 12, loss: 0.2249, valRmse: 1.408, baselineRmse: 1.631, device: "NVIDIA GeForce RTX 3070" },
      benches: [bench("the planner against the random bot", 1.4, true), bench("the planner against the Balanced bot", 0.02, false)],
    };
    const html = renderLive(s);
    expect(html).toContain("0.2249");
    expect(html).toContain("1.408");
    expect(html).toContain("The model is better: ahead by 1.40 victory points a game (margin 0.07)");
    expect(html).toContain("No difference proven yet");
    expect(benchWords(bench("x", -0.5, true))).toMatch(/^The model is worse: behind by 0\.50/);
  });

  it("a failed run is marked on the page", async () => {
    const { h, run, paths } = setup();
    h.failTrainOnce = true;
    await expect(run()).rejects.toThrow();
    markFailed(paths(1).live, "training was killed");
    const text = read(paths(1).live);
    expect(text).toContain("The run failed: training was killed");
    expect(text).not.toContain("http-equiv");
  });

  it("escapes what it shows (a reason is never markup)", () => {
    const html = renderLive({ generation: 1, step: "stopped", message: "m", startedAt: "a", updatedAt: "b", benches: [], stoppedReason: "<b>x</b> & y" });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt; &amp; y");
    expect(html).not.toContain("<b>x</b>");
  });
});

describe("the replay buffer (openspec siec-wartosci-v2, V2)", () => {
  const vocabulary = registryCardList().map((c) => c.id);
  /** A finished self-play folder of generation `g`: its settings and one complete shard. */
  function fakeRun(root: string, g: number, over: { encoding?: number; vocabulary?: number[]; shard?: boolean } = {}): string {
    const dir = path.join(root, "data", "value", `gen-${g}`, "selfplay");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "run.json"), JSON.stringify({ settings: { encoding: over.encoding ?? 1, vocabulary: over.vocabulary ?? vocabulary } }));
    if (over.shard !== false) writeFileSync(path.join(dir, "shard-0000.meta.json"), "{}");
    return dir;
  }
  /** Generation 1 finished and promoted, so generation 2 has a champion to play. */
  async function afterGen1(): Promise<ReturnType<typeof setup>> {
    const t = setup();
    t.h.scenario.gap = { "vs-balanced": { difference: 0.6 } };
    await t.run();
    return t;
  }
  const gen2 = (t: ReturnType<typeof setup>): Harness => {
    const h2 = new Harness();
    h2.livePath = t.paths(2).live;
    h2.scenario.gap = { "vs-champion": { difference: 0 }, "vs-balanced": { difference: 0.9 }, "vs-random": { difference: 2 } };
    return h2;
  };

  it("lists the earlier generations newest first, within the window, and names every folder it leaves out", () => {
    const root = path.join(scratch, `replay${n++}`);
    fakeRun(root, 0);
    fakeRun(root, 1);
    fakeRun(root, 2, { encoding: 2 });
    fakeRun(root, 3, { vocabulary: vocabulary.slice(1) });
    fakeRun(root, 4, { shard: false });
    const all = replayFolders(root, 5, null, vocabulary);
    expect(all.folders).toEqual(["data/value/gen-1/selfplay", "data/value/gen-0/selfplay"]);
    expect(all.skipped).toEqual([
      "data/value/gen-4/selfplay: no complete shard",
      "data/value/gen-3/selfplay: a different card vocabulary",
      "data/value/gen-2/selfplay: encoding 2, this code reads 1",
    ]);
    expect(replayFolders(root, 5, 1, vocabulary).folders).toEqual(["data/value/gen-1/selfplay"]);
    // Positive control: nothing earlier, nothing listed.
    expect(replayFolders(root, 0, null, vocabulary)).toEqual({ folders: [], skipped: [] });
  });

  it("generation 2 trains on generation 1's self-play too, freezes the list in its state, and names it in the report", async () => {
    const t = await afterGen1();
    fakeRun(t.root, 1);
    const h2 = gen2(t);
    const r = await t.run({ generation: 2, steps: h2.steps() });
    const state = JSON.parse(read(t.paths(2).state)) as GenerationState;
    expect(state.trainData).toEqual(["data/value/gen-1/selfplay"]);
    expect(h2.seenTrain[0]!.data.map((d) => path.relative(t.root, d).replace(/\\/g, "/"))).toEqual(["data/value/gen-2/selfplay", "data/value/gen-1/selfplay"]);
    expect(read(r.reportPath!)).toContain("data/value/gen-2/selfplay, data/value/gen-1/selfplay");
  });

  it("generation 1 has no earlier generation to replay", async () => {
    const t = setup();
    fakeRun(t.root, 0);
    await t.run();
    expect((JSON.parse(read(t.paths(1).state)) as GenerationState).trainData).toEqual([]);
    expect(t.h.seenTrain[0]!.data).toEqual([t.paths(1).selfplay]);
  });

  it("--no-replay trains on the generation's own self-play only", async () => {
    const t = await afterGen1();
    fakeRun(t.root, 1);
    const h2 = gen2(t);
    await t.run({ generation: 2, steps: h2.steps(), noReplay: true });
    expect((JSON.parse(read(t.paths(2).state)) as GenerationState).trainData).toEqual([]);
    expect(h2.seenTrain[0]!.data).toEqual([t.paths(2).selfplay]);
  });

  it("a resumed generation trains on the list frozen at its start, not on folders that appeared since", async () => {
    const t = await afterGen1();
    const h2 = gen2(t);
    h2.failTrainOnce = true;
    // Generation 1's folder is not finished yet when generation 2 starts: it is left out.
    await expect(t.run({ generation: 2, steps: h2.steps() })).rejects.toThrow("training was killed");
    expect((JSON.parse(read(t.paths(2).state)) as GenerationState).trainData).toEqual([]);
    fakeRun(t.root, 1);
    await t.run({ generation: 2, steps: h2.steps() });
    expect(h2.seenTrain.at(-1)!.data).toEqual([t.paths(2).selfplay]);
  });

  it("hands the trainer the excluded-games file when there is one, and the card traits for the run's vocabulary", async () => {
    const t = setup();
    const ex = excludedGamesFile(t.root);
    mkdirSync(path.dirname(ex), { recursive: true });
    writeFileSync(ex, JSON.stringify({ "gen-1/selfplay": { games: [3] } }));
    // The run's own settings: written by the self-play step, read back for the traits.
    const steps = t.h.steps();
    const play = steps.selfplay;
    steps.selfplay = async (o) => {
      const out = await play(o);
      fakeRun(t.root, 1);
      return out;
    };
    await t.run({ steps });
    const a = t.h.seenTrain[0]!;
    expect(a.exclude).toBe(ex);
    const traits = JSON.parse(read(a.traits!)) as { rows: number[][]; features: string[] };
    expect(traits.rows.length).toBe(3 + vocabulary.length);
    expect(traits.rows[0]!.every((v) => v === 0)).toBe(true);
    // --no-traits: no traits file is handed over.
    const t2 = setup();
    await t2.run({ traits: false });
    expect(t2.h.seenTrain[0]!.traits).toBeUndefined();
    expect(t2.h.seenTrain[0]!.exclude).toBeUndefined();
  });
});
