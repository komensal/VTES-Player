/**
 * Self-play for the value network (openspec siec-wartosci).
 *
 *   npm run selfplay -- --games 1000 --workers 8 --run test1
 *
 * Plays seeded five-seat bot games in worker processes and writes labelled
 * position samples as resumable shards under data/value/<run>/ (git-ignored).
 * Stop it any time (Ctrl+C); the same command resumes where it left off.
 *
 *   --games N        games to play in all (default 1000)
 *   --workers N      worker processes (default: logical processors minus 2; at most all of them)
 *   --run NAME       the run folder name (default "selfplay")
 *   --seed N         the run seed (default 1)
 *   --shard N        games per shard (default 250)
 *   --max-turns N    the turn cap of a game (default 120, from config/value-mix.json)
 *   --floor-gb N     free space on the drive that is never used (default 3)
 *   --budget-gb N    data budget of the run (default 4)
 *   --planner-model F  champion model file: a later-generation run (default share from config/value-mix.json)
 *   --planner-share X  share of champion-planner tables (default 0.7 with --planner-model)
 *   --record-plans   also write every planner decision to plans-NNNNNN.jsonl.gz (docs/policy-head-design.md)
 *   --dual-encoding  also record every position in encoding version 2 (docs/value-encoding-v2-design.md §2.1)
 *   --mix FILE       table mix file (default config/value-mix.json; config/value-mix-v2.json adds TWDA, owner, log and generated decks)
 */

import path from "node:path";
import { registryCardList } from "../src/ai/value/registry-vocab.ts";
import { DEFAULT_DISK, GB } from "./value/disk.ts";
import { formatSummary, logicalProcessors, runSelfPlay } from "./value/selfplay-run.ts";
import { newSettings } from "./value/shard.ts";
import { REPO_ROOT, loadMixConfig } from "./value/tables.ts";

function num(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : fallback;
}
function str(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : (process.argv[i + 1] ?? fallback);
}

async function main(): Promise<void> {
  const mixConfig = loadMixConfig(process.argv.includes("--mix") ? path.resolve(REPO_ROOT, str("mix", "config/value-mix.json")) : undefined);
  const settings = newSettings({
    runSeed: num("seed", 1),
    games: num("games", 1000),
    shardSize: num("shard", 250),
    mixConfig,
    ...(process.argv.includes("--planner-model")
      ? { plannerModel: str("planner-model", ""), plannerShare: num("planner-share", mixConfig.later.championPlanner) }
      : {}),
    vocabulary: registryCardList().map((c) => c.id),
    ...(process.argv.includes("--max-turns") ? { maxTurns: num("max-turns", 120) } : {}),
    ...(process.argv.includes("--dual-encoding") ? { alsoEncoding2: true } : {}),
    ...(process.argv.includes("--record-plans") ? { recordPlans: true } : {}),
  });
  const dir = path.join(REPO_ROOT, "data", "value", str("run", "selfplay"));
  const signal = { stop: false };
  process.on("SIGINT", () => {
    if (signal.stop) process.exit(130);
    signal.stop = true;
    console.log("\nstopping after the shards in flight (press Ctrl+C again to quit now)...");
  });
  const summary = await runSelfPlay({
    dir,
    settings,
    workers: num("workers", Math.max(1, logicalProcessors() - 2)),
    disk: { floorBytes: num("floor-gb", DEFAULT_DISK.floorBytes / GB) * GB, budgetBytes: num("budget-gb", DEFAULT_DISK.budgetBytes / GB) * GB },
    signal,
    log: (l) => console.log(l),
    onProgress: (p) =>
      console.log(
        `  ${p.gamesDone}/${p.gamesPlanned} games   ${p.gamesPerSecond.toFixed(2)} games/s   ` +
          `ETA ${p.etaSeconds === null ? "?" : `${Math.round(p.etaSeconds / 60)} min`}   ${(p.bytes / GB).toFixed(2)} GB`,
      ),
  });
  console.log();
  console.log(formatSummary(summary));
  if (summary.stopped && summary.stopped.needBytes > 0) process.exit(2);
  if (summary.errors > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
