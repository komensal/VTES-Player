/**
 * λ = 1 trains exactly what the trainer trained before siec-wartosci-v3 (D4, task 4.6): the same self-play data
 * and seed give the same weights from the trainer of the commit before v3 (read from git) and from today's,
 * with --lambda left out and with --lambda 1, within the trainer's own CPU run-to-run difference (measured:
 * 1.2e-7 per weight). The positive control: λ = 0.7 on data with generator estimates does change the weights.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runSelfPlay } from "../../../scripts/value/selfplay-run.ts";
import { newSettings } from "../../../scripts/value/shard.ts";
import { REPO_ROOT, loadMixConfig } from "../../../scripts/value/tables.ts";
import { loadModelFile } from "../../../scripts/value/model-file.ts";
import { createHash } from "node:crypto";

/** The last commit whose trainer had no --lambda (the v3 plan, before any v3 code). */
const BEFORE_V3 = "4bb5b4c";
const FIXTURE_MODEL = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const python = process.env["VTES_PYTHON"];
const oldTrainer = spawnSync("git", ["show", `${BEFORE_V3}:scripts/train_value.py`], { cwd: REPO_ROOT, encoding: "utf-8" });

describe.skipIf(!python || oldTrainer.status !== 0)("λ = 1 against the trainer before v3 (needs VTES_PYTHON and git)", () => {
  const root = path.join(REPO_ROOT, "data", "value");
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(path.join(root, "_lambda-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const old = path.join(dir, "old_train.py");
  writeFileSync(old, oldTrainer.stdout);

  // The fixture model is the generator, so the run indexes cards by its vocabulary.
  const vocabulary = [...loadModelFile(FIXTURE_MODEL).vocab.ids];
  const sha1 = createHash("sha1").update(readFileSync(FIXTURE_MODEL)).digest("hex");

  function train(script: string, data: string, name: string, extra: string[] = []): Record<string, string | number[]> {
    const out = path.join(dir, `${name}.json`);
    const r = spawnSync(python!, [script, "train", "--data", data, "--out", out, "--cache", path.join(dir, `cache-${name}`), "--device", "cpu", "--epochs", "3",
      "--batch", "32", "--embed", "8", "--pool", "8", "--hidden", "16", "8", "--report", path.join(dir, `${name}.training.json`), "--status", path.join(dir, `${name}.status.json`), "--include-unfinished", ...extra], { encoding: "utf-8" });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    return (JSON.parse(readFileSync(out, "utf-8")) as { weights: Record<string, string | number[]> }).weights;
  }
  const floats = (w: string | number[]): Float32Array | number[] => (typeof w === "string" ? new Float32Array(new Uint8Array(Buffer.from(w, "base64")).buffer) : w.flat(Infinity as 1) as number[]);
  function maxDiff(a: Record<string, string | number[]>, b: Record<string, string | number[]>): number {
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    let m = 0;
    for (const k of Object.keys(a)) {
      const x = floats(a[k]!), y = floats(b[k]!);
      expect(y.length).toBe(x.length);
      for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]! - y[i]!));
    }
    return m;
  }

  it("old trainer, new trainer without --lambda and with --lambda 1 give the same weights; λ = 0.7 does not", async () => {
    // Self-play WITH generator estimates, so λ = 1 has every field it could misuse, and λ = 0.7 has chains.
    const data = path.join(dir, "run");
    const settings = newSettings({ runSeed: 9, games: 8, shardSize: 8, mixConfig: loadMixConfig(), vocabulary, maxTurns: 14, generator: { generation: 1, sha1, file: FIXTURE_MODEL } });
    await runSelfPlay({ dir: data, settings, workers: 0 });
    const script = path.join(REPO_ROOT, "scripts", "train_value.py");
    const before = train(old, data, "old");
    const absent = train(script, data, "absent");
    const one = train(script, data, "one", ["--lambda", "1"]);
    const td = train(script, data, "td", ["--lambda", "0.7"]);
    expect(maxDiff(before, absent)).toBeLessThan(1e-5);
    expect(maxDiff(before, one)).toBeLessThan(1e-5);
    expect(maxDiff(before, td)).toBeGreaterThan(1e-4);
    const tdReport = JSON.parse(readFileSync(path.join(dir, "td.training.json"), "utf-8")) as { lambda: number; tdSamples: number; generators: Array<{ sha1: string }> };
    expect(tdReport).toMatchObject({ lambda: 0.7, generators: [{ sha1 }] });
    expect(tdReport.tdSamples).toBeGreaterThan(0);
  }, 600_000);
});
