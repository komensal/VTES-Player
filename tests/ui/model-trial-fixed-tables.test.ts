/** Fixed trial tables (agent-trial --table-pool): the decks named, in the order named, the seat under test in every place. */
import { describe, expect, it } from "vitest";
import {
  MAX_TRIAL_TABLES, TABLE_DEALS, setTrialTablePool, trialDealState, trialTableDeal, trialTablesVersion,
} from "../../src/ui/model-trial.ts";
import { preconDeck } from "../../src/ui/deckimport.ts";
import { TRAINING_SEATS } from "../../src/ui/training-games.ts";
import archetypes from "../../config/trial-tables-archetypes.json" with { type: "json" };

describe("fixed trial tables", () => {
  const before = { version: trialTablesVersion(), max: MAX_TRIAL_TABLES };
  setTrialTablePool(archetypes.tables);

  it("every deck of the archetype tables is in the registry, whole (no card dropped)", () => {
    for (const t of archetypes.tables) {
      for (const d of t) {
        const deck = preconDeck(d.set, d.name, "S1");
        expect(deck, d.name).not.toBeNull();
        expect(deck!.crypt.length, d.name).toBeGreaterThanOrEqual(12);
        expect(deck!.library.length, d.name).toBeGreaterThanOrEqual(60);
      }
    }
  });

  it("deals exactly the named decks per table, and the seat moves through all five places", () => {
    expect(MAX_TRIAL_TABLES).toBe(archetypes.tables.length);
    for (let t = 0; t < archetypes.tables.length; t++) {
      const deals = Array.from({ length: TABLE_DEALS }, (_, i) => trialTableDeal(7, t * TABLE_DEALS + i));
      for (const d of deals) expect(d.precons).toEqual(archetypes.tables[t]);
      expect(deals.map((d) => d.seat).sort()).toEqual([...TRAINING_SEATS].sort());
      const first = JSON.stringify(trialDealState(deals[0]!));
      for (const d of deals) expect(JSON.stringify(trialDealState(d))).toBe(first);
    }
    expect(() => trialTableDeal(7, archetypes.tables.length * TABLE_DEALS)).toThrow();
  });

  it("its results are a store of their own: the version differs from the precon tables'", () => {
    expect(trialTablesVersion()).not.toBe(before.version);
    expect(before.max).toBeGreaterThan(0);
  });

  it("refuses a table that is not five decks", () => {
    expect(() => setTrialTablePool([archetypes.tables[0]!.slice(0, 4)])).toThrow();
  });
});
