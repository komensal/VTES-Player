/**
 * Every "Requires a …" line a card prints has to be in its spec. 68 cards
 * added in bulk had none, so anybody could play them. openspec change
 * weryfikacja-zasad-i-kart.
 */
import { describe, expect, it } from "vitest";
import raw from "../../data/vtes-raw.json";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { MinionState } from "../../src/engine/index.ts";
import { makeMinion } from "../engine/fixtures.ts";

const spec = (id: number) => cardSpecs.find((s) => s.krcgId === id)!;

/** Not expressible yet; open in docs/verification-report.md. */
const OPEN = new Set([
  100116, 100257, 100343, 100349, 100377, 100423, 100674,
  101064, 101083, 101314, 101979,
]);

const anarch = { sect: "anarch" } as const;

/** [card, a minion who qualifies, one who does not] */
const CASES: Array<[number, Partial<MinionState>, Partial<MinionState>]> = [
  [100060, { title: "prince" }, { title: "baron" }],
  [100078, { capacity: 7 }, { capacity: 6 }],
  [100129, { sect: "laibon", capacity: 4 }, { sect: "laibon", capacity: 4, sterile: true }],
  [100144, anarch, { sect: "camarilla" }],
  [100210, { title: "priscus" }, { title: "bishop" }],
  [100436, { sect: "sabbat", capacity: 8 }, { sect: "camarilla", capacity: 8 }],
  [100790, { sect: "independent" }, { sect: "sabbat" }],
  [100881, { sect: "sabbat", title: "bishop" }, { sect: "sabbat" }],
  [101101, { sect: "camarilla", title: "prince" }, { sect: "anarch", title: "baron" }],
  [101315, { title: "primogen" }, {}],
  [101377, { title: "baron" }, { title: "prince" }],
  [101575, { sect: "camarilla" }, { sect: "camarilla", title: "prince" }],
  [101625, { clan: "Ventrue" }, { clan: "Caitiff" }],
  [101971, { capacity: 2 }, { capacity: 3 }],
  [102042, { title: "prince" }, { title: "prince", redList: true }],
  [102195, { title: "innerCircle" }, { title: "justicar" }],
  [101565, { redList: true }, {}],
  [100670, { sect: "laibon", blood: 0 }, { sect: "laibon", blood: 1 }],
];

describe("printed requirement lines", () => {
  it("no card with a leading Requires sentence lacks a requirement", () => {
    const missing: string[] = [];
    for (const c of raw as unknown as Array<{ id: number; name: string; card_text: string; types: string[] }>) {
      if (c.types.includes("Vampire") || OPEN.has(c.id)) continue;
      if (!/^(?:Unique\.? )?Requires? (?:a|an) [^.]*\./.test(c.card_text)) continue;
      const s = spec(c.id);
      if (s && !Object.keys(s).some((k) => k.startsWith("requires"))) missing.push(`${c.id} ${c.name}`);
    }
    expect(missing).toEqual([]);
  });

  it.each(CASES)("%i admits the printed minion and refuses another", (id, yes, no) => {
    expect(meetsRequirements(makeMinion("A", "Alice", yes), spec(id))).toBe(true);
    expect(meetsRequirements(makeMinion("B", "Alice", no), spec(id))).toBe(false);
  });
});
