/**
 * The league mix (docs/value-network-design.md §13): a share of the self-play tables where every seat draws its own
 * bot (value search with the generator, the generator planner, value search with an older model, heuristic styles).
 *
 * Pinned: a run without a league draws exactly the tables it always drew, even with a league in the config; league
 * tables mix kinds within one table; the run plays and is deterministic; a league with no generator or a missing
 * older model is refused before anything is played.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { makeEnv, runSelfPlay } from "../../../scripts/value/selfplay-run.ts";
import { newSettings } from "../../../scripts/value/shard.ts";
import { DeckPool, OLD_SEARCH_KIND, REPO_ROOT, SEARCH_KIND, agentsOf, loadMixConfig, makeTable, type MixConfig } from "../../../scripts/value/tables.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";

const ROOT = path.join(REPO_ROOT, "data", "value");
mkdirSync(ROOT, { recursive: true });
const scratch = mkdtempSync(path.join(ROOT, "_test-league-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const FIXTURE = "tests/fixtures/value/model.json";
const config = loadMixConfig();
const pool = new DeckPool(config.generation0);

describe("the league mix: tables", () => {
  it("is in the config, with the kinds the runner can build", () => {
    expect(config.league).toBeDefined();
    expect(Object.keys(config.league!.bots)).toEqual(expect.arrayContaining([SEARCH_KIND, OLD_SEARCH_KIND, "planner"]));
  });

  it("changes nothing for a run without a league, even with a league in the config", () => {
    const without: MixConfig = structuredClone(config);
    delete without.league;
    for (let i = 0; i < 200; i++) {
      expect(makeTable(7, i, config, pool, { plannerShare: 0.7 })).toEqual(makeTable(7, i, without, pool, { plannerShare: 0.7 }));
      expect(makeTable(7, i, config, pool, { plannerShare: 0.7, leagueShare: 0 })).toEqual(makeTable(7, i, without, pool, { plannerShare: 0.7 }));
    }
  });

  it("draws league tables at about its share, with kinds MIXED inside a table", () => {
    const tables = Array.from({ length: 400 }, (_, i) => makeTable(8, i, config, pool, { plannerShare: 0.7, leagueShare: 0.8 }));
    const league = tables.filter((t) => t.mix === "league");
    expect(league.length / tables.length).toBeGreaterThan(0.72);
    expect(league.length / tables.length).toBeLessThan(0.88);
    // Negative space: the rest are the old kinds of table, never a league kind outside a league table.
    for (const t of tables.filter((x) => x.mix !== "league")) expect(t.kinds.some((k) => k === SEARCH_KIND || k === OLD_SEARCH_KIND)).toBe(false);
    const mixed = league.filter((t) => new Set(t.kinds).size > 1).length;
    expect(mixed / league.length).toBeGreaterThan(0.8);
    const kinds = new Set(league.flatMap((t) => t.kinds));
    for (const k of Object.keys(config.league!.bots)) expect(kinds.has(k)).toBe(true);
  });

  it("refuses a league kind it cannot build", () => {
    const t = Array.from({ length: 50 }, (_, i) => makeTable(9, i, config, pool, { leagueShare: 1 })).find((x) => x.kinds.includes(SEARCH_KIND))!;
    expect(() => agentsOf(t)).toThrow(/unknown bot kind "search/);
  });
});

describe("the league mix: a run", () => {
  const base = {
    games: 6,
    shardSize: 3,
    mixConfig: config,
    vocabulary: registryCardList().map((c) => c.id),
    maxTurns: 4,
    plannerShare: 0.7,
    plannerModel: FIXTURE,
  };

  it("plays league tables with value-search seats, deterministically", async () => {
    const s = newSettings({ ...base, runSeed: 21, league: { share: 1, oldModels: [FIXTURE] } });
    const summary = await runSelfPlay({ dir: path.join(scratch, "a"), settings: s, workers: 0 });
    expect(summary.errors).toBe(0);
    expect(summary.mixes.league).toBe(6);
    expect((summary.kinds[SEARCH_KIND] ?? 0) + (summary.kinds[OLD_SEARCH_KIND] ?? 0)).toBeGreaterThan(0);
    expect(summary.samples).toBeGreaterThan(0);
    const again = await runSelfPlay({ dir: path.join(scratch, "b"), settings: s, workers: 0 });
    expect(again.kinds).toEqual(summary.kinds);
    expect(again.samples).toBe(summary.samples);
  }, 600_000);

  it("refuses a league with no generator or a missing older model", () => {
    expect(() => makeEnv(newSettings({ ...base, runSeed: 1, plannerShare: 0, plannerModel: null, league: { share: 0.8, oldModels: [FIXTURE] } }))).toThrow(/needs the generator/);
    expect(() => makeEnv(newSettings({ ...base, runSeed: 1, league: { share: 0.8, oldModels: ["models/value/nonexistent.json"] } }))).toThrow(/does not exist/);
    expect(() => makeEnv(newSettings({ ...base, runSeed: 1, league: { share: 0.8, oldModels: [] } }))).toThrow(/older model/);
  });
});
