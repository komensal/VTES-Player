/**
 * THE NOISE FLOOR OF THE VALUE TARGET (siec-wartosci-v3, follow-up to D5; docs/value-network-design.md §12).
 *
 * The value network predicts a seat's final VP from what the seat can see. Part of its error is the game's
 * own luck: from one position, the same bots can end on different results. This measures that part.
 *
 * A self-play game is played to the end; one turn boundary (turn >= MIN_TURN) is taken as the fork point.
 * From it, K continuations are played to the end. Each continuation re-shuffles every seat's library and
 * uncontrolled crypt (nobody at the table knows their order), reseeds the engine's RNG and reseeds every bot.
 * Hands, the board and the pools are kept. The spread of a seat's final VP across the K continuations is
 * luck no model of that position can explain.
 *
 * It is a LOWER BOUND on the noise: the network does not see the opponents' hands either, and those are kept
 * here. So if the floor is already close to the network's error, more training cannot help much; if it is far
 * below, there is still something to learn.
 */

import type { Agent } from "../../src/engine/agent.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { Rng, hashSeed } from "../../src/ai/value/rng.ts";

export const MIN_TURN = 2;

/** A copy of `state` with every library and uncontrolled crypt re-shuffled and the engine's RNG reseeded. */
export function forkState(state: GameState, seed: number): GameState {
  const out = structuredClone(state);
  const rng = new Rng(seed);
  const shuffle = <T>(xs: T[]): void => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
  };
  for (const s of out.seats) {
    shuffle(s.library);
    shuffle(s.crypt);
  }
  out.rngState = hashSeed(seed, 0x5eed) >>> 0;
  return out;
}

/** The turn number of the open turn frame, or null. */
export function turnOf(state: GameState): number | null {
  for (const f of state.frames) if (f.kind === "turn") return f.turnNumber;
  return null;
}

/** One continuation's result: final VP by seat, and whether it ended without a winner. */
export interface Outcome {
  vp: Record<SeatId, number>;
  unfinished: boolean;
}

/** The seats standing at the fork: only they have a VP still in play. */
export function standingSeats(state: GameState): SeatId[] {
  return state.seats.filter((s) => !s.ousted).map((s) => s.id);
}

export interface ForkStats {
  /** Seat-forks measured (a standing seat at one fork). */
  seatForks: number;
  /** Mean over seat-forks of the unbiased variance of final VP across continuations. */
  meanVariance: number;
  /** sqrt(meanVariance): the RMSE a PERFECT model of the fork position would still have. */
  floorRmse: number;
  /** Share of continuations that ended without a winner. */
  unfinishedShare: number;
}

/**
 * The noise floor from forks: `forks[i]` is the standing seats at fork i and its K outcomes. A model that
 * predicts each seat's MEAN outcome at the fork has an expected squared error of the variance; averaged and
 * rooted, that is the floor to set beside the network's validation RMSE.
 */
export function noiseStats(forks: Array<{ seats: SeatId[]; outcomes: Outcome[] }>): ForkStats {
  let sum = 0;
  let n = 0;
  let unfinished = 0;
  let runs = 0;
  for (const f of forks) {
    runs += f.outcomes.length;
    unfinished += f.outcomes.filter((o) => o.unfinished).length;
    if (f.outcomes.length < 2) continue;
    for (const seat of f.seats) {
      const xs = f.outcomes.map((o) => o.vp[seat] ?? 0);
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      const v = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length - 1);
      sum += v;
      n++;
    }
  }
  const meanVariance = n === 0 ? 0 : sum / n;
  return { seatForks: n, meanVariance, floorRmse: Math.sqrt(meanVariance), unfinishedShare: runs === 0 ? 0 : unfinished / runs };
}

/** The bots of a continuation: the table's kinds, reseeded. */
export type AgentsFor = (seed: number) => Record<SeatId, Agent>;
