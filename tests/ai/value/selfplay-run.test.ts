/**
 * The self-play runner (openspec siec-wartosci, tasks 2.3, 2.4, 2.5 and 7.7).
 *
 * The properties that matter are about BYTES: the same run on one worker and on
 * four writes the same files, a run stopped and resumed equals one that was not,
 * a game that throws leaves its seed and its replayable log and no samples, and a
 * drive that fills up stops the run after the shard in flight. Each property is
 * paired with a check that the thing compared is not empty.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { Agent } from "../../../src/engine/agent.ts";
import { buildGame } from "../../../src/ui/decks.ts";
import { GB } from "../../../scripts/value/disk.ts";
import { completeShards, effectiveWorkers, formatSummary, listErrors, logicalProcessors, runSelfPlay, writeShard, makeEnv } from "../../../scripts/value/selfplay-run.ts";
import { newSettings, playShard, type RunSettings } from "../../../scripts/value/shard.ts";
import { REPO_ROOT, loadMixConfig, setupOf } from "../../../scripts/value/tables.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { registry } from "./helpers.ts";

const ROOT = path.join(REPO_ROOT, "data", "value");
mkdirSync(ROOT, { recursive: true });
const scratch = mkdtempSync(path.join(ROOT, "_test-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function settings(games: number, extra: { shardSize?: number; maxTurns?: number } = {}): RunSettings {
  return newSettings({
    runSeed: 5,
    games,
    shardSize: extra.shardSize ?? 2,
    mixConfig: loadMixConfig(),
    vocabulary: registryCardList().map((c) => c.id),
    maxTurns: extra.maxTurns ?? 14,
  });
}

/** Every shard file of a run, name to bytes, with the run's own files left out. */
function shardBytes(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir).sort()) {
    if (f.startsWith("shard-")) out[f] = readFileSync(path.join(dir, f)).toString("base64");
  }
  return out;
}

describe("shards are the same whatever the worker count (task 2.3)", () => {
  const s = settings(8);
  const dirs = { inline: path.join(scratch, "inline"), one: path.join(scratch, "one"), four: path.join(scratch, "four") };

  it("writes byte-identical shards in this process, on 1 worker and on 4", async () => {
    await runSelfPlay({ dir: dirs.inline, settings: s, workers: 0 });
    await runSelfPlay({ dir: dirs.one, settings: s, workers: 1 });
    const four = await runSelfPlay({ dir: dirs.four, settings: s, workers: 4 });
    expect(four.workers).toBe(Math.min(4, logicalProcessors()));
    const a = shardBytes(dirs.inline);
    // Eight games in shards of two: four data files and four metadata files, and they hold real samples.
    expect(Object.keys(a)).toHaveLength(8);
    for (const f of Object.keys(a).filter((x) => x.endsWith(".jsonl.gz"))) {
      expect(gunzipSync(Buffer.from(a[f]!, "base64")).length, f).toBeGreaterThan(1000);
    }
    expect(shardBytes(dirs.one)).toEqual(a);
    expect(shardBytes(dirs.four)).toEqual(a);
  }, 240_000);

  it("gives every game the seed hash(runSeed, i): a different run seed is a different run", async () => {
    const other = { ...s, runSeed: 6 };
    const dir = path.join(scratch, "otherseed");
    await runSelfPlay({ dir, settings: other, workers: 0 });
    expect(shardBytes(dir)).not.toEqual(shardBytes(dirs.inline));
  }, 120_000);

  it("lists the mix in its summary and keeps the metadata deterministic", async () => {
    const summary = await runSelfPlay({ dir: dirs.inline, settings: s, workers: 0 });
    expect(summary.games).toBe(8);
    expect(summary.samples).toBeGreaterThan(8 * 20);
    expect(Object.values(summary.kinds).reduce((a, b) => a + b, 0)).toBe(8 * 5);
    expect(Object.values(summary.decks).reduce((a, b) => a + b, 0)).toBe(8 * 5);
    expect(Object.keys(summary.decks).length).toBeGreaterThan(5);
    expect(summary.mixes).toEqual({ generation0: 8 });
    expect(summary.exploration.eligible).toBeGreaterThan(100);
    expect(summary.exploration.share).toBeGreaterThan(0.02);
    expect(summary.exploration.share).toBeLessThan(0.1);
    const text = formatSummary(summary);
    expect(text).toMatch(/bot kinds/);
    expect(text).toMatch(/exploration/);
    // Everything was complete already: nothing is played again.
    expect(summary.gamesPerSecond).toBe(0);
  }, 120_000);
});

describe("a run stopped and resumed (task 2.3)", () => {
  it("equals an uninterrupted run, and ignores a half-written file", async () => {
    const s = settings(8);
    const whole = path.join(scratch, "whole");
    const cut = path.join(scratch, "cut");
    await runSelfPlay({ dir: whole, settings: s, workers: 0 });
    const first = await runSelfPlay({ dir: cut, settings: s, workers: 0, stopAfterShards: 2 });
    expect(first.shardsDone).toBe(2);
    expect(first.stopped).not.toBeNull();
    expect([...completeShards(cut).keys()]).toEqual([0, 1]);
    // A crash in the middle of a shard leaves a temp file and no metadata.
    writeFileSync(path.join(cut, "shard-000002.jsonl.gz.tmp-1"), "half");
    writeFileSync(path.join(cut, "shard-000003.jsonl.gz"), "a data file whose metadata never arrived");
    const rest = await runSelfPlay({ dir: cut, settings: s, workers: 0 });
    expect(rest.shardsDone).toBe(4);
    expect(rest.stopped).toBeNull();
    const a = shardBytes(whole);
    const b = shardBytes(cut);
    delete b["shard-000002.jsonl.gz.tmp-1"];
    expect(b).toEqual(a);
  }, 240_000);

  it("refuses a directory that holds a different run, and lets the game count grow", async () => {
    const dir = path.join(scratch, "grow");
    await runSelfPlay({ dir, settings: settings(4), workers: 0 });
    await expect(runSelfPlay({ dir, settings: { ...settings(4), runSeed: 99 }, workers: 0 })).rejects.toThrow(/different run/);
    // Another generator is another run too (siec-wartosci-v3, D3): its estimates would mix two models.
    await expect(runSelfPlay({ dir, settings: { ...settings(4), generator: { generation: 3, sha1: "abc", file: "x.json" } }, workers: 0 })).rejects.toThrow(/different run.*generator|generator.*different run/);
    const grown = await runSelfPlay({ dir, settings: settings(6), workers: 0 });
    expect(grown.games).toBe(6);
    expect(grown.shardsDone).toBe(3);
  }, 240_000);
});

describe("a game that throws (task 2.4)", () => {
  const s = settings(4, { shardSize: 4 });
  const boom: Agent = {
    decide() {
      throw new Error("boom on purpose");
    },
  };

  it("saves its seed and a replayable log, leaves it out of the data and counts it", async () => {
    const env = makeEnv(s);
    env.agentsFor = (recipe) => {
      if (recipe.index !== 2) return null;
      return Object.fromEntries(recipe.kinds.map((_, i) => ["ABCDE"[i]!, boom]));
    };
    const result = playShard(s, 0, env);
    const dir = path.join(scratch, "errors");
    writeShard(dir, 0, result);

    expect(result.meta.errors).toBe(1);
    expect(result.meta.games).toBe(4);
    const lines = gunzipSync(result.data).toString("utf-8").trim().split("\n").map((l) => JSON.parse(l) as { g: number });
    // The other three games are there; the broken one is not.
    expect(new Set(lines.map((l) => l.g))).toEqual(new Set([0, 1, 3]));
    expect(lines.length).toBeGreaterThan(60);

    const [err] = listErrors(dir);
    expect(listErrors(dir)).toHaveLength(1);
    expect(err!.index).toBe(2);
    expect(err!.message).toMatch(/boom on purpose/);
    expect(err!.seed).toBe(err!.recipe.seed);
    expect(existsSync(path.join(dir, "errors", "game-00000002.json"))).toBe(true);

    // Replayable: the same deal and the logged commands reach the decision that threw.
    const engine = new VtesEngine(buildGame(setupOf(err!.recipe, env.pool)), registry);
    for (const c of err!.commands) {
      const dp = engine.decision();
      expect(dp?.seat).toBe(c.seat);
      engine.choose(c.option);
    }
    expect(engine.decision()).not.toBeNull();
  }, 120_000);

  it("is counted in the run summary, with a warning", async () => {
    const dir = path.join(scratch, "errsummary");
    const env = makeEnv(s);
    env.agentsFor = (recipe) => (recipe.index === 1 ? Object.fromEntries(recipe.kinds.map((_, i) => ["ABCDE"[i]!, boom])) : null);
    writeShard(dir, 0, playShard(s, 0, env));
    // Resuming over a complete shard reports it as it is.
    const summary = await runSelfPlay({ dir, settings: s, workers: 0 });
    expect(summary.errors).toBe(1);
    expect(summary.warnings.join(" ")).toMatch(/threw or broke an invariant/);
  }, 120_000);
});

describe("workers and progress (task 2.5)", () => {
  it("never uses more workers than the machine has processors, and says so", () => {
    const cap = logicalProcessors();
    expect(effectiveWorkers(cap + 50, 1000).workers).toBe(cap);
    expect(effectiveWorkers(cap + 50, 1000).note).toMatch(/logical processors/);
    expect(effectiveWorkers(2, 1000)).toEqual({ workers: 2, note: null });
    expect(effectiveWorkers(8, 3).workers).toBe(Math.min(3, cap));
  });

  it("reports games done, speed and an estimated finish as shards arrive", async () => {
    const seen: Array<{ done: number; gps: number; eta: number | null }> = [];
    await runSelfPlay({
      dir: path.join(scratch, "progress"),
      settings: settings(6),
      workers: 0,
      onProgress: (p) => seen.push({ done: p.gamesDone, gps: p.gamesPerSecond, eta: p.etaSeconds }),
    });
    expect(seen.map((p) => p.done)).toEqual([2, 4, 6]);
    expect(seen.every((p) => p.gps > 0)).toBe(true);
    expect(seen[0]!.eta).toBeGreaterThan(0);
    expect(seen[2]!.eta).toBe(0);
  }, 120_000);
});

describe("the disk budget (task 7.7)", () => {
  it("stops cleanly after the current shard when free space falls below the floor", async () => {
    const s = settings(8);
    const dir = path.join(scratch, "lowdisk");
    let calls = 0;
    // The plan check and the first shard's check see 100 GB; the second shard's sees 1 GB.
    const free = (): number => (++calls <= 2 ? 100 * GB : 1 * GB);
    const stopped = await runSelfPlay({ dir, settings: s, workers: 0, freeBytesFn: free, disk: { floorBytes: 3 * GB, budgetBytes: 4 * GB } });
    expect(stopped.shardsDone).toBe(1);
    expect(stopped.stopped).not.toBeNull();
    expect(stopped.stopped!.reason).toMatch(/free/);
    expect(stopped.stopped!.reason).toMatch(/3\.00 GB/);
    expect(stopped.stopped!.needBytes).toBeGreaterThan(0);
    expect(formatSummary(stopped)).toMatch(/STOPPED/);
    // What was written is whole and usable.
    expect([...completeShards(dir).keys()]).toEqual([0]);
    expect(gunzipSync(readFileSync(path.join(dir, "shard-000000.jsonl.gz"))).length).toBeGreaterThan(1000);
    // With room again it carries on and ends where an uninterrupted run would.
    const done = await runSelfPlay({ dir, settings: s, workers: 0, freeBytesFn: () => 100 * GB });
    expect(done.shardsDone).toBe(4);
    const whole = path.join(scratch, "lowdisk-whole");
    await runSelfPlay({ dir: whole, settings: s, workers: 0 });
    expect(shardBytes(dir)).toEqual(shardBytes(whole));
  }, 240_000);

  it("refuses to start when the estimate does not fit, naming the estimate", async () => {
    const s = settings(8);
    const dir = path.join(scratch, "toobig");
    const budget = await runSelfPlay({ dir, settings: s, workers: 0, disk: { floorBytes: 3 * GB, budgetBytes: 1000 } });
    expect(budget.shardsDone).toBe(0);
    expect(budget.stopped!.reason).toMatch(/budget/);
    const drive = await runSelfPlay({ dir: path.join(scratch, "toobig2"), settings: s, workers: 0, freeBytesFn: () => 3 * GB + 10, disk: { floorBytes: 3 * GB, budgetBytes: 4 * GB } });
    expect(drive.shardsDone).toBe(0);
    expect(drive.stopped!.reason).toMatch(/free/);
    expect(drive.stopped!.needBytes).toBeGreaterThan(10);
  });
});

describe("the later-generation mix (task 7.5)", () => {
  it("plays champion-planner tables with the reduced budget next to generation 0 tables, and the summary shows the split", async () => {
    const s = newSettings({
      runSeed: 11,
      games: 8,
      shardSize: 4,
      mixConfig: loadMixConfig(),
      vocabulary: registryCardList().map((c) => c.id),
      maxTurns: 5,
      plannerShare: 0.5,
      plannerModel: "tests/fixtures/value/model.json",
    });
    const dir = path.join(scratch, "later");
    const summary = await runSelfPlay({ dir, settings: s, workers: 0 });
    expect(summary.errors).toBe(0);
    // Both kinds of table exist (the share is a probability, so a run this small pins the split it drew, not the share).
    expect(summary.mixes.planner ?? 0).toBeGreaterThan(0);
    expect(summary.mixes.generation0 ?? 0).toBeGreaterThan(0);
    expect((summary.mixes.planner ?? 0) + (summary.mixes.generation0 ?? 0)).toBe(8);
    // A planner table seats five planners; the others none.
    expect(summary.kinds.planner).toBe(5 * (summary.mixes.planner ?? 0));
    expect(summary.samples).toBeGreaterThan(0);
    expect(formatSummary(summary)).toMatch(new RegExp(`tables: .*${summary.mixes.planner} planner`));
    // The split is a function of the run, not of the machine: the same settings draw the same tables.
    const again = await runSelfPlay({ dir: path.join(scratch, "later2"), settings: s, workers: 0 });
    expect(again.mixes).toEqual(summary.mixes);
  }, 300_000);

  it("refuses a planner share with no model, and a model that is not there", () => {
    const base = { runSeed: 1, games: 1, mixConfig: loadMixConfig(), vocabulary: [], plannerShare: 0.7 };
    expect(() => makeEnv(newSettings(base))).toThrow(/no planner model/);
    expect(() => makeEnv(newSettings({ ...base, plannerModel: "models/value/nonexistent.json" }))).toThrow(/does not exist/);
  });
});
