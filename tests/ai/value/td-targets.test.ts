/**
 * TD(λ) targets in the trainer (openspec siec-wartosci-v3, D4; task 4.6), on hand-built chains computed by
 * `scripts/train_value.py selftest-td` and checked against the λ-return worked out by hand.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";

describe.skipIf(!process.env["VTES_PYTHON"])("TD(λ) targets (needs VTES_PYTHON)", () => {
  const r = spawnSync(process.env["VTES_PYTHON"] ?? "python", [path.join(REPO_ROOT, "scripts", "train_value.py"), "selftest-td"], { encoding: "utf-8" });
  const out = r.status === 0 ? (JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)!) as { targets: number[]; expected: number[]; inChains: number; lambdaOne: number[]; z: number[] }) : null;

  it("runs", () => {
    expect(r.status, r.stderr).toBe(0);
  });

  it("a chain is the λ-return over the next samples' estimates, ending in the final result", () => {
    // Rows: A, B (no estimate), C, D (quiet, same counter as E), E, F (same game number, other folder), G (other seat), H (old line).
    out!.targets.forEach((t, i) => expect(t, `row ${i}`).toBeCloseTo(out!.expected[i]!, 5));
  });

  it("a sample without an estimate is left out and keeps the final result; A bootstraps from C", () => {
    expect(out!.targets[1]).toBe(out!.z[1]);
    expect(out!.targets[0]).not.toBe(out!.z[0]);
  });

  it("the last sample of each chain, another folder's game and an old line keep the final result", () => {
    expect(out!.targets[3]).toBe(out!.z[3]); // D: last of its chain (after E, which shares its counter)
    expect(out!.targets[5]).toBe(out!.z[5]); // F: game 17 of folder 1 is its own one-sample chain
    expect(out!.targets[6]).toBe(out!.z[6]); // G: another seat
    expect(out!.targets[7]).toBe(out!.z[7]); // H: no counter
    expect(out!.inChains).toBe(8);
  });

  it("an infinite estimate is left out like a missing one, and never reaches a target", () => {
    expect(out!.targets[9]).toBe(out!.z[9]);
    expect(out!.targets[8]).toBeCloseTo(0.3 * 0.5 + 0.7 * 1.0, 5);
    expect(out!.targets.every((t) => Number.isFinite(t) && t !== -999)).toBe(true);
  });

  it("λ = 1 gives the final result everywhere", () => {
    expect(out!.lambdaOne).toEqual(out!.z);
  });
});
