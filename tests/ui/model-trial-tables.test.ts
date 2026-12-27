/** Rotating tables: one table, the seat under test in every place (docs/llm-provider-setup.md, step 5). */
import { describe, expect, it } from "vitest";
import { MODEL, balancedStub, memoryStorage } from "./model-trial-helpers.ts";
import {
  MAX_TRIAL_TABLES, TABLE_DEALS, runTrial, trialDealState, trialDealsVersion, trialPrecons, trialTableDeal, trialTablesVersion,
} from "../../src/ui/model-trial.ts";
import { parseStore } from "../../src/ui/model-trial-store.ts";
import { TRAINING_SEATS } from "../../src/ui/training-games.ts";
import pool from "../../config/trial-tables.json" with { type: "json" };

const SEED = 7;
const key = (p: { set: string; name: string }): string => `${p.set}/${p.name}`;

describe("rotating trial tables", () => {
  it("lists only playable precons, each once", () => {
    const all = [...pool.verified, ...pool.next].map(key);
    expect(new Set(all).size).toBe(all.length);
    const playable = new Set(trialPrecons().map(key));
    for (const p of all) expect(playable).toContain(p);
  });

  it("keeps the table and moves only the seat under test through all five places", () => {
    const deals = Array.from({ length: TABLE_DEALS }, (_, i) => trialTableDeal(SEED, i));
    expect(deals.map((d) => d.seat).sort()).toEqual([...TRAINING_SEATS].sort());
    const first = JSON.stringify(trialDealState(deals[0]!));
    for (const d of deals) expect(JSON.stringify(trialDealState(d))).toBe(first);
  });

  it("deals the next table from other decks, verified ones first", () => {
    const a = trialTableDeal(SEED, 0), b = trialTableDeal(SEED, TABLE_DEALS);
    expect(a.seed).not.toBe(b.seed);
    const verified = new Set(pool.verified.map(key));
    for (const p of a.precons) expect(verified).toContain(key(p));
    expect(new Set([...a.precons, ...b.precons].map(key)).size).toBe(10);
    expect(b.precons.filter((p) => verified.has(key(p)))).toHaveLength(pool.verified.length - 5);
    expect(() => trialTableDeal(SEED, MAX_TRIAL_TABLES * TABLE_DEALS)).toThrow(/tables only/);
    const draws = new Set(Array.from({ length: 10 }, (_, s) => trialTableDeal(s, 0).precons.map(key).join()));
    expect(draws.size).toBeGreaterThan(1);
  });

  it("plays those tables, and a stub that answers as Balanced scores exactly as Balanced in every seat", async () => {
    const storage = memoryStorage();
    const { store } = await runTrial({ models: [MODEL], deals: TABLE_DEALS, seed: SEED, tables: true, parallel: 5 }, { transport: balancedStub().factory, storage });
    for (let d = 0; d < TABLE_DEALS; d++) {
      const g = store.models[MODEL]!.games[d]!, r = store.reference[d]!;
      expect(g.seat).toBe(TRAINING_SEATS[d]);
      expect(g).toMatchObject({ status: "done", vp: (r as { vp: number }).vp });
      // The moves are kept after the end, so a finished game can be replayed and studied.
      expect(g.answers).toHaveLength(g.asked);
      expect(r.answers).toBeUndefined();
    }
    expect(parseStore(storage.text, SEED, trialTablesVersion())).not.toBeNull();
    expect(parseStore(storage.text, SEED, trialDealsVersion())).toBeNull();
  }, 120_000);
});
