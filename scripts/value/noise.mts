/**
 * Noise floor of the value target (scripts/value/noise.ts says what and why).
 *
 *   npx tsx scripts/value/noise.mts --games 200 --k 16 [--first 0] [--seed 77] [--json out.json]
 *
 * Plays heuristic self-play tables (the generation-0 mix), forks each at one random turn boundary, plays K
 * continuations from there and prints the RMSE a perfect model of the fork position would still have, overall
 * and by fork turn. Single process; run several with different --first to use more cores, then merge the
 * JSON files with --merge a.json,b.json.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { playValueGame } from "../../src/ai/value/selfplay-game.ts";
import { registryVocabulary } from "../../src/ai/value/registry-vocab.ts";
import { Rng, hashSeed } from "../../src/ai/value/rng.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { buildGame } from "../../src/ui/decks.ts";
import { DeckPool, agentsOf, loadMixConfig, makeTable, setupOf } from "./tables.ts";
import { MIN_TURN, forkState, noiseStats, standingSeats, turnOf, type Outcome } from "./noise.ts";

type Fork = { game: number; turn: number; seats: SeatId[]; outcomes: Outcome[] };

const arg = (name: string, d: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};

function report(forks: Fork[], errors: number, seconds: number): void {
  const all = noiseStats(forks);
  console.log(`forks ${forks.length}, seat-forks ${all.seatForks}, errors ${errors}, unfinished ${(100 * all.unfinishedShare).toFixed(1)}%, ${seconds.toFixed(0)} s`);
  console.log(`NOISE FLOOR (lower bound): VP RMSE ${all.floorRmse.toFixed(3)}  (variance ${all.meanVariance.toFixed(3)})`);
  const buckets: Array<[string, (t: number) => boolean]> = [["turns 2-10", (t) => t <= 10], ["turns 11-25", (t) => t >= 11 && t <= 25], ["turns 26-45", (t) => t >= 26 && t <= 45], ["turns 46+", (t) => t >= 46]];
  for (const [name, inB] of buckets) {
    const s = noiseStats(forks.filter((f) => inB(f.turn)));
    if (s.seatForks > 0) console.log(`  ${name.padEnd(11)} floor ${s.floorRmse.toFixed(3)}  (${s.seatForks} seat-forks)`);
  }
}

if (process.argv.includes("--merge")) {
  const files = arg("merge", "").split(",").filter(Boolean);
  const parts = files.map((f) => JSON.parse(readFileSync(f, "utf-8")) as { forks: Fork[]; errors: number; seconds: number });
  report(parts.flatMap((p) => p.forks), parts.reduce((a, p) => a + p.errors, 0), Math.max(...parts.map((p) => p.seconds)));
} else {
  const games = Number(arg("games", "50"));
  const first = Number(arg("first", "0"));
  const k = Number(arg("k", "16"));
  const runSeed = Number(arg("seed", "77"));
  const jsonOut = arg("json", "");

  const registry = buildHandlerRegistry();
  const config = loadMixConfig();
  const pool = new DeckPool(config.generation0);
  const vocab = registryVocabulary();
  const quiet = { turnKeep: 0, quietKeep: 0 };

  const forks: Fork[] = [];
  let errors = 0;
  const t0 = performance.now();
  for (let i = first; i < first + games; i++) {
    const recipe = makeTable(runSeed, i, config, pool, { plannerShare: 0 });
    const snaps = new Map<number, GameState>();
    const played = playValueGame({
      index: i, seed: recipe.seed, state: buildGame(setupOf(recipe, pool)), agents: agentsOf(recipe), registry, vocab, collector: quiet,
      tap: (st) => {
        const t = turnOf(st);
        if (t !== null && t >= MIN_TURN && !snaps.has(t)) snaps.set(t, structuredClone(st));
      },
    });
    if (played.error !== undefined) { errors++; continue; }
    if (snaps.size === 0) continue;
    const turns = [...snaps.keys()].sort((a, b) => a - b);
    const turn = turns[new Rng(hashSeed(recipe.seed, 0xf04c)).int(turns.length)]!;
    const at = snaps.get(turn)!;
    const outcomes: Outcome[] = [];
    for (let j = 0; j < k; j++) {
      const seed = hashSeed(recipe.seed, turn, j, 0x4015e);
      const cont = playValueGame({ index: i, seed, state: forkState(at, seed), agents: agentsOf({ ...recipe, seed }), registry, vocab, collector: quiet });
      if (cont.error !== undefined) { errors++; continue; }
      outcomes.push({ vp: cont.finalVp, unfinished: cont.unfinished });
    }
    forks.push({ game: i, turn, seats: standingSeats(at), outcomes });
    if ((i - first + 1) % 10 === 0) console.error(`${i - first + 1}/${games} games, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  }
  const seconds = (performance.now() - t0) / 1000;
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ runSeed, first, games, k, errors, seconds, forks }));
  report(forks, errors, seconds);
}
