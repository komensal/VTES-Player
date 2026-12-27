/**
 * THE RANDOM POLICY (openspec siec-wartosci, task 4.5).
 *
 * Answers every decision with a uniform pick among the options the shared
 * safety layer allows (the same set `SafeAgent` leaves in): the floor every
 * learned or tuned bot has to clear, and the bench's check that it can see a
 * clear difference at all. Seeded; it reads only what an agent is given.
 */

import type { Agent, PlayerView } from "../../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../engine/options.ts";
import type { GameState } from "../../engine/state.ts";
import { guardedOptions } from "../safety.ts";
import { Rng, hashSeed } from "./rng.ts";

export class RandomPolicyAgent implements Agent {
  private readonly rng: Rng;

  constructor(seed: number) {
    this.rng = new Rng(hashSeed(seed, 0x5a4d0d));
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, _masked?: GameState): string {
    if (options.length === 1) return options[0]!.id;
    const guarded = guardedOptions(dp, options, view);
    const allowed = options.filter((o) => !guarded.has(o.id));
    return this.rng.pick(allowed.length > 0 ? allowed : options).id;
  }
}
