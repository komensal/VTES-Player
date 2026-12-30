/**
 * One generation of the value network (openspec siec-wartosci, tasks 7.1 to 7.7).
 *
 *   npm run generation                       the next generation, 100,000 games (the owner's run)
 *   npm run generation -- --games 100 --epochs 2 --deals 10 --generation 9      a tiny trial
 *
 * Self-play, training, export check, bench, report, promotion, in order. Stop it any time (Ctrl+C or
 * close the window); the same command carries on from where it stopped. Progress is in the console and in
 * reports/value/live.html (open it in a browser; it reloads itself).
 *
 *   --generation N     which generation (default: carry on the unfinished one, else the next number)
 *   --games N          games of self-play (default 100000)
 *   --epochs N         training rounds (default 12)
 *   --deals N          deals of each bench (default 100, the promotion minimum)
 *   --workers N        worker processes (default: logical processors minus 2)
 *   --seed N           self-play run seed (default: the generation number)
 *   --max-turns N      turn cap of a self-play game (default from config/value-mix.json)
 *   --shard N          games per self-play shard (default 250)
 *   --search / --no-search   also bench value search against Balanced (default: generation 1 only)
 *   --also-train-on D  another self-play run folder to train on too (repeatable)
 *   --replay-window N  train on the previous N generations' self-play too (default: all of them)
 *   --no-replay        train on this generation's own self-play only
 *   --no-traits        train without the fixed card traits
 *   --mix <file>       table mix file (config/value-mix-v2.json: TWDA, owner, log and generated decks)
 *   --record-plans     self-play also writes every planner decision (docs/policy-head-design.md, stage 1)
 *   --dual-encoding    self-play records every position in encodings 1 and 2 (docs/value-encoding-v2-design.md §2.1)
 *   --encoding 2       train the new model on encoding 2 (records both; trains only on runs that recorded 2)
 *   --traits-v2        add the engine-effect and card-text blocks to the traits (docs/value-encoding-v2-design.md)
 *   --look-deals N     the promotion bench is sequential: looks of N deals (default 200)
 *   --max-deals N      ... up to N deals (default 1000; a whole multiple of --look-deals, at most 5 looks)
 *   --lambda L         TD(λ) training targets, 0..1 (default 0.7; 1 = the final result)
 *   --floor-gb N       free space that is never used (default 3)    --budget-gb N   data budget (default 4)
 *   --league           self-play with the league mix (config/value-mix.json; docs/value-network-design.md §13)
 *   --restart          forget this generation's saved progress and start it again
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_DISK, GB } from "./value/disk.ts";
import { runGeneration, pathsOf, type GenerationState } from "./value/generation.ts";
import { markFailed } from "./value/live.ts";
import { logicalProcessors } from "./value/selfplay-run.ts";
import { REPO_ROOT } from "./value/tables.ts";

const argv = process.argv.slice(2);
function flag(name: string): string | null {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? null : (argv[i + 1] ?? null);
}
function num(name: string, fallback: number): number {
  const v = flag(name);
  if (v === null) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} needs a number, got "${v}"`);
  return n;
}
function all(name: string): string[] {
  return argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? [argv[i + 1]!] : []));
}

/** The unfinished generation if there is one, otherwise the number after the highest. */
function defaultGeneration(): number {
  const dir = path.join(REPO_ROOT, "data", "value");
  const numbers = existsSync(dir) ? readdirSync(dir).map((n) => /^gen-(\d+)$/.exec(n)?.[1]).filter((n): n is string => n !== undefined).map(Number).sort((a, b) => a - b) : [];
  if (numbers.length === 0) return 1;
  const last = numbers[numbers.length - 1]!;
  const stateFile = pathsOf(REPO_ROOT, last).state;
  if (!existsSync(stateFile)) return last;
  return (JSON.parse(readFileSync(stateFile, "utf-8")) as GenerationState).step === "done" ? last + 1 : last;
}

async function main(): Promise<number> {
  const generation = num("generation", defaultGeneration());
  const signal = { stop: false };
  process.on("SIGINT", () => {
    if (signal.stop) process.exit(130);
    signal.stop = true;
    console.log("\nstopping at the next safe point (press Ctrl+C again to quit now); run the same command to carry on...");
  });
  const workers = num("workers", Math.max(1, logicalProcessors() - 2));
  console.log(`Generation ${generation}. Progress page: ${pathsOf(REPO_ROOT, generation).live}`);
  const result = await runGeneration({
    generation,
    games: num("games", 100_000),
    epochs: num("epochs", 12),
    deals: num("deals", 100),
    workers,
    seed: num("seed", generation),
    shardSize: num("shard", 250),
    ...(flag("max-turns") !== null ? { maxTurns: num("max-turns", 120) } : {}),
    ...(argv.includes("--league") ? { league: true } : {}),
    ...(argv.includes("--search") ? { searchBench: true } : argv.includes("--no-search") ? { searchBench: false } : {}),
    alsoTrainOn: all("also-train-on"),
    ...(flag("replay-window") !== null ? { replayWindow: num("replay-window", 0) } : {}),
    ...(argv.includes("--no-replay") ? { noReplay: true } : {}),
    ...(argv.includes("--no-traits") ? { traits: false } : {}),
    ...(argv.includes("--traits-v2") ? { traitsV2: true } : {}),
    ...(argv.includes("--dual-encoding") ? { dualEncoding: true } : {}),
    ...(argv.includes("--record-plans") ? { recordPlans: true } : {}),
    ...(flag("encoding") !== null ? { encoding: num("encoding", 1) === 2 ? 2 as const : 1 as const } : {}),
    ...(argv.includes("--mix") ? { mixFile: argv[argv.indexOf("--mix") + 1]! } : {}),
    ...(flag("look-deals") !== null ? { lookDeals: num("look-deals", 200) } : {}),
    ...(flag("max-deals") !== null ? { maxDeals: num("max-deals", 1000) } : {}),
    ...(flag("lambda") !== null ? { lambda: num("lambda", 1) } : {}),
    disk: { floorBytes: num("floor-gb", DEFAULT_DISK.floorBytes / GB) * GB, budgetBytes: num("budget-gb", DEFAULT_DISK.budgetBytes / GB) * GB },
    restart: argv.includes("--restart"),
    signal,
    log: (l) => console.log(l),
  });
  console.log();
  if (result.status === "done") {
    console.log(`Finished. The report is at: ${result.reportPath}`);
    console.log(result.decision!.promote ? "The new model is the champion." : "The champion is unchanged.");
    return 0;
  }
  console.log(`Stopped: ${result.reason}`);
  console.log("Nothing was lost. Fix the problem if there is one and run the same command again to carry on.");
  return 2;
}

main().then((code) => process.exit(code), (e) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(message);
  try {
    markFailed(pathsOf(REPO_ROOT, num("generation", defaultGeneration())).live, message);
  } catch {
    /* the page is a courtesy */
  }
  process.exit(1);
});
