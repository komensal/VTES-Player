/**
 * Table targets in the trainer (docs/deep-search-design.md, stage C): which seat sits in each other slot of a
 * sample, rebuilt from the seat index, the present slots and who ends ousted — checked by
 * `scripts/train_value.py selftest-table` on a hand-built five-seat game with two ousts.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";

describe.skipIf(!process.env["VTES_PYTHON"])("table targets (needs VTES_PYTHON)", () => {
  it("maps every slot to the right seat before and after each oust", () => {
    const r = spawnSync(process.env["VTES_PYTHON"] ?? "python", [path.join(REPO_ROOT, "scripts", "train_value.py"), "selftest-table"], { encoding: "utf-8" });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/table selftest ok/);
    expect(r.stdout).toMatch(/'presenceMismatches': 0/);
  });
});
