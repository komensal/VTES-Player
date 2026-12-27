/**
 * The games the planner defect could have damaged (openspec siec-wartosci-v2, V0): planner tables with a
 * seat whose deck has no deck list. Checked against the DEALT game (the engine's own seats, after random
 * seating), not against the rule the module uses.
 */

import { describe, expect, it } from "vitest";
import { exposedGames } from "../../../scripts/value/taint.ts";
import { newSettings } from "../../../scripts/value/shard.ts";
import { DeckPool, loadMixConfig, makeTable, setupOf } from "../../../scripts/value/tables.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { buildGame } from "../../../src/ui/decks.ts";

const vocabulary = registryCardList().map((c) => c.id);

describe("the games exposed to the planner defect", () => {
  it("lists exactly the planner tables where a dealt seat has no deck list", () => {
    const settings = newSettings({ runSeed: 2, games: 200, mixConfig: loadMixConfig(), vocabulary, plannerShare: 0.7, plannerModel: "unused.json" });
    const r = exposedGames(settings);
    const pool = new DeckPool(settings.mixConfig.generation0);
    const listed = new Set(r.games);
    let planner = 0;
    let clean = 0;
    for (let i = 0; i < settings.games; i++) {
      const recipe = makeTable(settings.runSeed, i, settings.mixConfig, pool, { plannerShare: settings.plannerShare });
      if (recipe.mix !== "planner") {
        expect(listed.has(i), `generation 0 table ${i}`).toBe(false);
        continue;
      }
      planner++;
      const missing = buildGame(setupOf(recipe, pool)).seats.some((s) => s.deckList === undefined);
      expect(listed.has(i), `planner table ${i}`).toBe(missing);
      if (!missing) clean++;
    }
    expect(r.plannerTables).toBe(planner);
    // Both kinds of planner table occur, or the comparison above proves nothing.
    expect(r.games.length).toBeGreaterThan(0);
    expect(clean).toBeGreaterThan(0);
    expect(r.decksWithoutList.length).toBeGreaterThan(0);
  });

  it("a run without planner tables has nothing exposed", () => {
    const settings = newSettings({ runSeed: 1, games: 200, mixConfig: loadMixConfig(), vocabulary });
    expect(exposedGames(settings)).toMatchObject({ games: [], plannerTables: 0 });
  });
});
