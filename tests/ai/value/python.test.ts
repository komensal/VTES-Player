/** The Python check before training (openspec siec-wartosci, task 7.4). */
import { describe, expect, it } from "vitest";
import { candidates, findPython, SETUP_HELP } from "../../../scripts/value/python.ts";

describe("finding Python with PyTorch", () => {
  it("names what is missing and what to install when no candidate exists", () => {
    const r = findPython([{ command: "definitely-not-a-python-xyz", args: [] }, { command: "also-not-here-xyz", args: ["-3"] }]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problem).toMatch(/^Python was not found/);
    expect(r.problem).toContain("definitely-not-a-python-xyz: not found");
    expect(r.problem).toContain(SETUP_HELP);
    expect(r.problem).toMatch(/python\.org/);
    expect(r.problem).toMatch(/pytorch\.org/);
    expect(r.problem).toMatch(/VTES_PYTHON/);
  });

  it("looks at VTES_PYTHON first, then the usual names", () => {
    expect(candidates({ VTES_PYTHON: "C:\\x\\python.exe" })[0]).toEqual({ command: "C:\\x\\python.exe", args: [] });
    expect(candidates({}).map((c) => [c.command, ...c.args].join(" "))).toEqual(["python", "py -3", "python3"]);
  });

  it.skipIf(!process.env.VTES_PYTHON)("finds the real Python and says which device training will use (positive control)", () => {
    const r = findPython();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.torch).toMatch(/^\d+\.\d+/);
    expect(r.device.length).toBeGreaterThan(0);
  });
});
