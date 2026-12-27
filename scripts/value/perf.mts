/**
 * Self-play speed probe (openspec siec-wartosci-v2, task 2.1 and 2.6).
 *
 *   npx tsx scripts/value/perf.mts --mix g0 --games 40
 *   npx tsx scripts/value/perf.mts --mix planner --games 6 --model models/value/champion.json [--opponents reactive]
 *
 * Plays the self-play tables of a run seed in THIS process (no shards written) and
 * prints games a second, decisions a second, and a checksum of every game's command
 * log, so a speed change can be shown to leave the games themselves identical.
 */

import { createHash } from "node:crypto";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { loadModelFile } from "./model-file.ts";
import { playValueGame } from "../../src/ai/value/selfplay-game.ts";
import { registryVocabulary } from "../../src/ai/value/registry-vocab.ts";
import { buildGame } from "../../src/ui/decks.ts";
import { selfplayPlanner } from "./selfplay-run.ts";
import { DeckPool, agentsOf, loadMixConfig, makeTable, setupOf } from "./tables.ts";

const arg = (name: string, d: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const mix = arg("mix", "g0");
const games = Number(arg("games", "20"));
const first = Number(arg("first", "0"));
const runSeed = Number(arg("seed", "77"));
const registry = buildHandlerRegistry();
const config = loadMixConfig();
const pool = new DeckPool(config.generation0);
const vocab = registryVocabulary();
const plannerShare = mix === "planner" ? 1 : 0;
const model = plannerShare > 0 ? loadModelFile(arg("model", "models/value/champion.json")) : null;
const opponents = arg("opponents", "passive") === "reactive" ? "reactive" : "passive";
const planner = model ? selfplayPlanner(registry, model, opponents) : undefined;

const hash = createHash("sha256");
let decisions = 0;
let errors = 0;
const t0 = performance.now();
for (let i = first; i < first + games; i++) {
  const recipe = makeTable(runSeed, i, config, pool, { plannerShare });
  const played = playValueGame({ index: i, seed: recipe.seed, state: buildGame(setupOf(recipe, pool)), agents: agentsOf(recipe, planner), registry, vocab });
  decisions += played.decisions;
  if (played.error) errors++;
  hash.update(`${i}:${played.error ?? ""}:${played.commands.map((c) => `${c.seat}=${c.option}`).join(",")};`);
  hash.update(played.samples.map((s) => `${s.seat}:${s.turn}:${s.enc.scalars.join(",")}|${s.enc.entities.join(",")}`).join(";"));
}
const s = (performance.now() - t0) / 1000;
console.log(JSON.stringify({ mix, ...(model ? { opponents } : {}), games, first, runSeed, seconds: +s.toFixed(2), gamesPerSecond: +(games / s).toFixed(3), decisionsPerSecond: Math.round(decisions / s), decisions, errors, checksum: hash.digest("hex").slice(0, 16) }));
