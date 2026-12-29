/**
 * Card traits v2 (docs/value-encoding-v2-design.md §1): the engine-effect block and the offline text block,
 * appended after the v1 traits. The v1 layout must be untouched: v2 rows START with the v1 row.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { traitsForVocabulary } from "../../../src/ai/value/card-traits.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { engineTraitBlock, textTraitBlock } from "../../../scripts/value/extra-traits.ts";

const cards = registryCardList();
const id = (name: string): number => cards.find((c) => c.name === name)!.id;

describe("card traits v2", () => {
  const ids = ["Aid from Bats", "Deflection", "The Platinum Protocol", "Villein"].map(id);
  const eng = engineTraitBlock();
  const v1 = traitsForVocabulary(ids);
  const v2 = traitsForVocabulary(ids, [eng]);

  it("keeps the v1 row as the prefix and appends the engine block; PAD/HIDDEN/UNKNOWN stay zero", () => {
    expect(v2.version).toBe(2);
    expect(v1.version).toBe(1);
    expect(v2.features.slice(0, v1.features.length)).toEqual(v1.features);
    expect(v2.features.length).toBe(v1.features.length + eng.features.length);
    for (let r = 0; r < v1.rows.length; r++) expect(v2.rows[r]!.slice(0, v1.features.length)).toEqual(v1.rows[r]);
    for (let r = 0; r < 3; r++) expect(v2.rows[r]!.every((x) => x === 0)).toBe(true);
  });

  it("reads what a spec card does: Aid from Bats strikes, Deflection redirects; a bespoke card is flagged", () => {
    const row = (name: string) => eng.byId.get(id(name))!;
    const col = (f: string) => eng.features.indexOf(f);
    expect(col("eng:strikeDamage")).toBeGreaterThanOrEqual(0);
    expect(row("Aid from Bats")[col("eng:strikeDamage")]).toBe(1);
    expect(row("Deflection")[col("eng:strikeDamage")]).toBe(0);
    expect(row("Deflection")[col("eng:redirectBleed")]).toBe(1);
    // The Platinum Protocol is a bespoke handler: no spec, so only the flag (the text block describes it).
    expect(row("The Platinum Protocol")[col("eng:bespoke")]).toBe(1);
    expect(row("Aid from Bats")[col("eng:bespoke")]).toBe(0);
  });

  it("the text block is read by card name and is absent, not invented, when its file is missing", () => {
    expect(textTraitBlock(path.join(os.tmpdir(), "no-such-card-text-file.json"))).toBeNull();
    const dir = mkdtempSync(path.join(os.tmpdir(), "txt-"));
    try {
      const f = path.join(dir, "t.json");
      writeFileSync(f, JSON.stringify({ dims: 2, vectors: { "Aid from Bats": [0.5, -1] } }));
      const t = textTraitBlock(f)!;
      expect(t.features).toEqual(["txt:0", "txt:1"]);
      const rows = traitsForVocabulary([id("Aid from Bats"), id("Villein")], [t]).rows;
      expect(rows[3]!.slice(-2)).toEqual([0.5, -1]);
      expect(rows[4]!.slice(-2)).toEqual([0, 0]); // no vector: zero, the v1 traits still describe it
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
