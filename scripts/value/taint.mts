/**
 * Writes the games the planner defect could have damaged into data/value/excluded-games.json (openspec
 * siec-wartosci-v2, V0), keyed by the run folder's path below data/value, which `train_value.py --exclude`
 * matches against the end of each training folder. Other keys in the file are kept. The run folder is only read.
 *
 *   npx tsx scripts/value/taint.mts --run data/value/gen-2/selfplay
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { exposedGames, runSettings } from "./taint.ts";
import { REPO_ROOT } from "./tables.ts";

const argv = process.argv.slice(2);
const at = argv.indexOf("--run");
const run = at >= 0 ? argv[at + 1] : undefined;
if (!run) {
  console.error("usage: npx tsx scripts/value/taint.mts --run <self-play folder> [--out <file>]");
  process.exit(2);
}
const outAt = argv.indexOf("--out");
const out = outAt >= 0 ? argv[outAt + 1]! : path.join(REPO_ROOT, "data", "value", "excluded-games.json");
const settings = runSettings(run);
const r = exposedGames(settings);
// The key: the folder's last two parts, e.g. "gen-2/selfplay".
const key = path.resolve(run).split(path.sep).slice(-2).join("/");
const file: Record<string, unknown> = existsSync(out) ? (JSON.parse(readFileSync(out, "utf-8")) as Record<string, unknown>) : {};
file[key] = {
  reason: "planner tables with a seat whose deck has no deck list: before v0.15.12 such a seat planned on the live game (openspec siec-wartosci-v2, V0)",
  runSeed: settings.runSeed,
  gamesInRun: settings.games,
  plannerTables: r.plannerTables,
  decksWithoutList: r.decksWithoutList,
  games: r.games,
};
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(file, null, 1));
console.log(`${key}: ${r.games.length} of ${settings.games} games exposed (${r.plannerTables} planner tables; decks without a list: ${r.decksWithoutList.join(", ") || "none"})`);
console.log(`written to ${out}`);
