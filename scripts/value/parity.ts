/**
 * The export check of a trained model (openspec siec-wartosci, task 7.1): the model file, evaluated by
 * Python and by the TypeScript engine on the same 1,000 recorded positions, must agree to 1e-4.
 * (tests/ai/value/model.test.ts proves the same on a fixture; this runs on every generation's real model.)
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { EncodingVersion } from "../../src/ai/value/encode.ts";
import { completeShards, shardName } from "./selfplay-run.ts";
import { loadModelFile } from "./model-file.ts";
import type { PythonFound } from "./python.ts";
import { REPO_ROOT } from "./tables.ts";

export const PARITY_TOLERANCE = 1e-4;

/** Up to `n` recorded positions of a self-play run, spread evenly over its shards, in encoding `version`
 *  (a shard records v1 as `s`/`e` and, with --dual-encoding / --encoding 2, v2 as `s2`/`e2`). */
export function recordedPositions(runDir: string, n: number, version: EncodingVersion = 1): Array<{ scalars: number[]; entities: number[] }> {
  const shards = [...completeShards(runDir).keys()].sort((a, b) => a - b);
  const all: Array<{ scalars: number[]; entities: number[] }> = [];
  const perShard = Math.ceil(n / Math.max(1, shards.length));
  for (const s of shards) {
    const file = path.join(runDir, `${shardName(s)}.jsonl.gz`);
    if (!existsSync(file)) continue;
    const lines = gunzipSync(readFileSync(file)).toString("utf-8").split("\n").filter((l) => l.length > 0);
    const step = Math.max(1, Math.floor(lines.length / perShard));
    for (let k = 0; k < perShard && k * step < lines.length && all.length < n; k++) {
      const j = JSON.parse(lines[k * step]!) as { s: number[]; e: number[]; s2?: number[]; e2?: number[] };
      if (version === 2) {
        if (!j.s2 || !j.e2) throw new Error(`${file} recorded no encoding 2 positions to check a version 2 model against`);
        all.push({ scalars: j.s2, entities: j.e2 });
      } else all.push({ scalars: j.s, entities: j.e });
    }
  }
  return all.slice(0, n);
}

export interface ParityResult {
  positions: number;
  maxDrift: number;
}

/** Throws when the two disagree beyond the tolerance, or when there is nothing to compare. */
export function checkParity(py: PythonFound, modelFile: string, runDir: string, workDir: string, n = 1000): ParityResult {
  // The positions must be in the encoding the model was trained for (a v2 model given v1 rows cannot even be read).
  const model = loadModelFile(modelFile);
  const version = model.layout.version as EncodingVersion;
  const positions = recordedPositions(runDir, n, version);
  if (positions.length === 0) throw new Error(`no recorded positions in ${runDir} to check the exported model against`);
  mkdirSync(workDir, { recursive: true });
  const posFile = path.join(workDir, "parity-positions.json");
  const outFile = path.join(workDir, "parity-expected.json");
  writeFileSync(posFile, JSON.stringify(positions));
  const r = spawnSync(py.command, [...py.args, path.join(REPO_ROOT, "scripts", "train_value.py"), "predict", "--model", modelFile, "--positions", posFile, "--out", outFile], { encoding: "utf-8" });
  if (r.status !== 0) throw new Error(`Python could not evaluate the exported model: ${(r.stderr || r.stdout || String(r.error)).trim().split(/\r?\n/).slice(-3).join(" | ")}`);
  const expected = JSON.parse(readFileSync(outFile, "utf-8")) as Array<{ vp: number; oust: number }>;
  let maxDrift = 0;
  positions.forEach((p, i) => {
    const out = model.evaluateEncoded({ version, scalars: p.scalars, entities: p.entities });
    maxDrift = Math.max(maxDrift, Math.abs(out.vp - expected[i]!.vp), Math.abs(out.ousted - expected[i]!.oust));
  });
  rmSync(posFile, { force: true });
  rmSync(outFile, { force: true });
  if (maxDrift > PARITY_TOLERANCE) throw new Error(`the exported model disagrees between Python and TypeScript by ${maxDrift} (limit ${PARITY_TOLERANCE}) on ${positions.length} positions`);
  return { positions: positions.length, maxDrift };
}
