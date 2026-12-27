/**
 * The games of a self-play run that the planner defect could have damaged (openspec siec-wartosci-v2, V0).
 *
 * Before v0.15.12 a planner seat whose deck had no deck list (a snapshot deck) planned on the LIVE game
 * instead of a copy. Every seat at a planner table plans, so a planner table with any such seat is exposed:
 * its samples may come from a damaged state that stayed legal. Which tables those are follows from the run's
 * own settings (the table recipes are deterministic), so nothing in the run's folder is read but run.json.
 * Games that ended with an error wrote no samples; they are listed too, which costs nothing.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isDeckList } from "../../src/ui/decks.ts";
import type { RunSettings } from "./shard.ts";
import { DeckPool, makeTable } from "./tables.ts";

export interface Exposure {
  /** Game indices of the run that are exposed, ascending. */
  games: number[];
  plannerTables: number;
  /** The deck keys whose seats have no deck list. */
  decksWithoutList: string[];
}

/** The exposed games of a run with these settings, games [0, settings.games). */
export function exposedGames(settings: RunSettings): Exposure {
  const pool = new DeckPool(settings.mixConfig.generation0);
  const hasList = new Map<string, boolean>();
  const games: number[] = [];
  let plannerTables = 0;
  for (let i = 0; i < settings.games; i++) {
    const recipe = makeTable(settings.runSeed, i, settings.mixConfig, pool, { plannerShare: settings.plannerShare });
    if (recipe.mix !== "planner") continue;
    plannerTables++;
    // buildGame deals a seat (and gives it its deck list) exactly when its deck is a deck list; the seats
    // are shuffled, so the deck is asked, not the seat at the same position.
    for (const k of recipe.decks) if (!hasList.has(k)) hasList.set(k, isDeckList(pool.get(k).build("A")));
    if (recipe.decks.some((k) => hasList.get(k) === false)) games.push(i);
  }
  return { games, plannerTables, decksWithoutList: [...hasList].filter(([, v]) => !v).map(([k]) => k).sort() };
}

/** The settings a self-play folder was run with. */
export function runSettings(dir: string): RunSettings {
  const file = path.join(dir, "run.json");
  if (!existsSync(file)) throw new Error(`${file} does not exist`);
  return (JSON.parse(readFileSync(file, "utf-8")) as { settings: RunSettings }).settings;
}
