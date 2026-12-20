/**
 * Fixed card traits (openspec siec-wartosci-v2, V4).
 *
 * A card the self-play data never shows must still get a representation, from what it prints. The table is
 * pinned here on cards whose printing is known; the Python check (it runs when VTES_PYTHON names a Python
 * with PyTorch) trains a tiny network, and the exported model must answer in TypeScript as it did in Python.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TRAITS_VERSION, traitTable, traitsForVocabulary } from "../../../src/ai/value/card-traits.ts";
import { ValueModel, type ModelFile } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import type { EncodedPosition } from "../../../src/ai/value/encode.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";

const cards = registryCardList();
const byName = (name: string): number => {
  const c = cards.find((x) => x.name === name);
  if (!c) throw new Error(`no card ${name}`);
  return c.id;
};
const trait = (name: string, feature: string): number => {
  const t = traitTable();
  const i = t.features.indexOf(feature);
  expect(i, `feature ${feature}`).toBeGreaterThanOrEqual(0);
  return t.byId.get(byName(name))![i]!;
};

describe("the trait table", () => {
  it("is derived from the printed card: kind, cost, disciplines, clan", () => {
    expect(TRAITS_VERSION).toBe(1);
    expect(trait("Deflection", "kind:reaction")).toBe(1);
    expect(trait("Deflection", "kind:combat")).toBe(0);
    expect(trait("Deflection", "req:aus")).toBe(0);
    expect(trait("Deflection", "req:dom")).toBe(1);
    // A requirement is not a vampire's discipline.
    expect(trait("Deflection", "disc:dom")).toBe(0);
    expect(trait("Deflection", "bloodCost")).toBe(0.25);
    expect(trait("Govern the Unaligned", "kind:action")).toBe(1);
    expect(trait("Govern the Unaligned", "kind:reaction")).toBe(0);
    expect(trait("Blood Doll", "kind:master")).toBe(1);
    expect(trait("Blood Doll", "poolCost")).toBe(0);
    expect(trait("Blood Doll", "bloodCost")).toBe(0);
  });

  it("reads a vampire's capacity, group, clan and superior disciplines", () => {
    // Alexandra (G2): Toreador, capacity 11, group 2, dom inferior, ani aus cel pre superior.
    const v = "Alexandra (G2)";
    expect(trait(v, "kind:crypt")).toBe(1);
    expect(trait(v, "kind:action")).toBe(0);
    expect(trait(v, "clan:Toreador")).toBe(1);
    expect(trait(v, "clan:Ventrue")).toBe(0);
    expect(trait(v, "reqclan:Toreador")).toBe(0);
    expect(trait(v, "capacity")).toBe(1);
    expect(trait(v, "group")).toBeCloseTo(2 / 7);
    expect(trait(v, "disc:dom")).toBe(0.5);
    expect(trait(v, "disc:ani")).toBe(1);
    expect(trait(v, "disc:pre")).toBe(1);
    expect(trait(v, "disc:obf")).toBe(0);
    expect(trait(v, "req:ani")).toBe(0);
  });

  it("gives every registry card a non-zero vector, and the specials zero rows", () => {
    const t = traitTable();
    const empty = cards.filter((c) => !t.byId.get(c.id)!.some((v) => v !== 0)).map((c) => c.name);
    expect(empty).toEqual([]);
    const rows = traitsForVocabulary(cards.map((c) => c.id)).rows;
    expect(rows.length).toBe(3 + cards.length);
    for (let i = 0; i < 3; i++) expect(rows[i]!.every((v) => v === 0)).toBe(true);
    // An id the registry does not know is a zero row, not an error.
    expect(traitsForVocabulary([-5]).rows[3]!.every((v) => v === 0)).toBe(true);
  });

  it("is the same table on every call (deterministic layout)", () => {
    const a = traitsForVocabulary(cards.slice(0, 50).map((c) => c.id));
    const b = traitsForVocabulary(cards.slice(0, 50).map((c) => c.id));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe.skipIf(!process.env["VTES_PYTHON"])("training with traits, through the export (Python with PyTorch)", () => {
  const FIX = path.join(REPO_ROOT, "tests", "fixtures", "value");
  const spec = JSON.parse(readFileSync(path.join(FIX, "positions.json"), "utf-8")) as { vocabulary: number[]; positions: EncodedPosition[] };
  // The fixture's 139 cards, then every other registry card: the positions keep their indices, and the rest
  // of the registry is cards those positions never show.
  const inFixture = new Set(spec.vocabulary);
  const vocabulary = [...spec.vocabulary, ...cards.map((c) => c.id).filter((id) => !inFixture.has(id))];

  function selftest(extra: string[]): { result: Record<string, number | boolean>; model: ModelFile; expected: Array<{ vp: number; oust: number }> } {
    const dir = mkdtempSync(path.join(REPO_ROOT, "data", "value", "_traits-"));
    try {
      const traits = path.join(dir, "traits.json");
      writeFileSync(traits, JSON.stringify(traitsForVocabulary(vocabulary)));
      writeFileSync(path.join(dir, "positions.json"), JSON.stringify({ vocabulary, positions: spec.positions }));
      const r = spawnSync(process.env["VTES_PYTHON"]!, [path.join(REPO_ROOT, "scripts", "train_value.py"), "selftest-traits", "--positions", path.join(dir, "positions.json"),
        "--traits", traits, "--out", path.join(dir, "m.json"), "--expected", path.join(dir, "e.json"), ...extra], { encoding: "utf-8" });
      expect(r.status, r.stderr).toBe(0);
      const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith("{"))!;
      return {
        result: JSON.parse(line) as Record<string, number | boolean>,
        model: JSON.parse(readFileSync(path.join(dir, "m.json"), "utf-8")) as ModelFile,
        expected: JSON.parse(readFileSync(path.join(dir, "e.json"), "utf-8")) as Array<{ vp: number; oust: number }>,
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("an unseen card gets a non-zero embedding that depends only on its traits, and TypeScript answers as Python (<= 1e-4)", () => {
    const { result, model, expected } = selftest([]);
    expect(result["unseen"]).toBeGreaterThan(1000);
    expect(result["unseenOwnRowsZero"]).toBe(true);
    expect(result["unseenFoldedNonZero"]).toBe(true);
    expect(result["sameTraitsSameRow"]).toBe(true);
    expect(result["differentTraitsDifferentRow"]).toBe(true);
    expect(result["padRowZero"]).toBe(true);
    expect(result["roundTripDrift"] as number).toBeLessThan(1e-4);
    const vm = ValueModel.parse(model, cards);
    spec.positions.forEach((p, i) => {
      const out = vm.evaluateEncoded(p);
      expect(Math.abs(out.vp - expected[i]!.vp)).toBeLessThan(1e-4);
      expect(Math.abs(out.ousted - expected[i]!.oust)).toBeLessThan(1e-4);
    });
  }, 120_000);

  it("negative control: without traits an unseen card is its random start, unrelated to what it prints", () => {
    const { result } = selftest(["--no-traits"]);
    expect(result["traits"]).toBe(false);
    expect(result["unseenOwnRowsZero"]).toBe(false);
  }, 120_000);
});
