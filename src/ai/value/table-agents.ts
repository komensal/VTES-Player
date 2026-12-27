/**
 * THE BOTS OF A SELF-PLAY TABLE (openspec siec-wartosci, D6, tasks 2.2 and 7.5;
 * docs/value-network-design.md §3).
 *
 * Generation 0 seats the six playstyles and an intent tactician that draws a
 * random round intent from the planner's own candidate generator at the start
 * of each of its turns: that last kind is what makes the data cover the
 * positions different intents lead to. Every bot sits behind the shared safety
 * layer, and a share of its decisions (5% by default) is replaced by a uniform
 * pick among the options that layer allows.
 *
 * Seeded streams only. Nothing here reads a hidden card: the agents get the
 * same `view` and `masked` every agent gets.
 */

import type { Agent, PlayerView } from "../../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../engine/options.ts";
import type { GameState } from "../../engine/state.ts";
import { HeuristicAgent } from "../heuristic.ts";
import { IntentTactician, turnOfState, type TacticianOptions } from "../intent-tactician.ts";
import { PLAYSTYLES, isPlaystyle, type Playstyle } from "../playstyles.ts";
import { SafeAgent } from "../safe-agent.ts";
import { guardedOptions } from "../safety.ts";
import { generateCandidates } from "./candidates.ts";
import { Rng, hashSeed } from "./rng.ts";

/** The kinds a table may seat besides the playstyles. */
export const INTENT_KIND = "intent";
/** The champion planner, from the second generation on (`makeBot` takes it from the caller). */
export const PLANNER_KIND = "planner";

/**
 * An intent tactician that, at the first decision of each of its own turns,
 * adopts one of the planner's candidate intents at random.
 */
export class RandomIntentTactician extends IntentTactician {
  /** The label of every intent drawn, in order (the tests and the run summary read it). */
  readonly drawn: string[] = [];
  private readonly picks: Rng;
  private lastTurn = 0;

  constructor(opts: TacticianOptions & { seed?: number } = {}) {
    super(opts);
    this.picks = new Rng(hashSeed(opts.seed ?? 1, 0x1a7e47));
  }

  override decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    const turn = masked ? turnOfState(masked) : null;
    if (turn && turn.seat === view.you && turn.turn > this.lastTurn) {
      this.lastTurn = turn.turn;
      const c = this.picks.pick(generateCandidates(view));
      this.drawn.push(c.label);
      this.adopt(c.intent, masked);
    }
    return super.decide(dp, options, view, masked);
  }

  override reset(): void {
    super.reset();
    this.lastTurn = 0;
  }
}

/**
 * Exploration: with probability `rate`, a decision with two or more options is
 * answered by a uniform pick among the options the safety layer allows. The
 * wrapped agent is asked every time all the same, so its own streams (and the
 * intent it adopts) do not depend on whether this decision was explored.
 * When the safety layer allows nothing, the wrapped agent's answer stands.
 */
export class ExploringAgent implements Agent {
  /** Decisions with two or more options. */
  eligible = 0;
  /** Of those, answered by exploration. */
  explored = 0;
  private readonly rng: Rng;

  constructor(
    readonly inner: Agent,
    private readonly rate: number,
    seed: number,
  ) {
    this.rng = new Rng(hashSeed(seed, 0xe8910e));
  }

  /** A single option is never explored and draws nothing from the stream: as pure as the bot inside. */
  get singleOptionPure(): boolean {
    return this.inner.singleOptionPure === true;
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    const answer = this.inner.decide(dp, options, view, masked);
    if (options.length < 2) return answer;
    this.eligible++;
    if (!(this.rng.next() < this.rate)) return answer;
    const guarded = guardedOptions(dp, options, view);
    const allowed = options.filter((o) => !guarded.has(o.id));
    if (allowed.length === 0) return answer;
    this.explored++;
    return this.rng.pick(allowed).id;
  }

  reset(): void {
    this.inner.reset?.();
  }
}

export interface BotSpec {
  /** A playstyle name, `intent`, or (when `planner` is given) `planner`. */
  kind: string;
  seed: number;
  /** Probability that a decision is replaced by an exploration pick. Default 0. */
  exploration?: number;
  /** Builds the champion planner for the later-generation mix. */
  planner?: (seed: number) => Agent;
  /** Builders of further kinds by name (the league mix, docs/value-network-design.md §13): each returns a bot
   *  already behind the safety layer. */
  factories?: Record<string, (seed: number) => Agent>;
}

/** The kind is one `makeBot` can build. */
export function isTableKind(kind: string, withPlanner = false): boolean {
  return kind === INTENT_KIND || (withPlanner && kind === PLANNER_KIND) || (isPlaystyle(kind) && kind !== "trained" && kind !== "neural" && kind !== "ollama");
}

/** A bot behind the safety layer, with exploration on top when asked. */
export function makeBot(spec: BotSpec): Agent {
  let inner: Agent;
  const factory = spec.factories?.[spec.kind];
  if (factory) inner = factory(spec.seed);
  else if (spec.kind === INTENT_KIND) inner = new SafeAgent(new RandomIntentTactician({ seed: spec.seed }));
  else if (spec.kind === PLANNER_KIND) {
    if (!spec.planner) throw new Error("the planner kind needs a planner factory");
    inner = spec.planner(spec.seed);
  } else {
    if (!isTableKind(spec.kind)) throw new Error(`unknown table bot kind "${spec.kind}"`);
    inner = new SafeAgent(new HeuristicAgent({ seed: spec.seed, weights: PLAYSTYLES[spec.kind as Playstyle] }));
  }
  return spec.exploration ? new ExploringAgent(inner, spec.exploration, spec.seed) : inner;
}
