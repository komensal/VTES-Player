/**
 * THE PLANNER CORE (openspec siec-wartosci, D7; docs/value-network-design.md §9).
 *
 * At the start of its turn a seat has a handful of candidate round intents
 * (`candidates.ts`). For each one this plays the coming turn out on copies of
 * what the seat can see, and rates the position at the start of the next turn
 * with the value network. The intent with the highest estimate is adopted; ties
 * keep the earlier candidate, and the empty intent is first, so a plan is
 * adopted only when it is rated above playing without one.
 *
 * What a simulation may know is what the seat knows, and no more:
 *
 *  - it starts from `masked` (= `redactFor(state, seat)`): the seat's own library
 *    is filled in from its own deck list in a seeded order (K orders, averaged);
 *    every other seat's hand and library stay unknown;
 *  - the planning seat is played by its tactician holding the candidate intent,
 *    behind the safety layer;
 *  - every other seat is the OPPONENT MODEL: it votes, attempts to block with
 *    its ready minions and picks a strike, each decided by the heuristic's own
 *    scores from `viewFor(sim, thatSeat)` (which, on a state already redacted for
 *    the planner, shows no hand); it passes everywhere else and NEVER plays a
 *    card. Where there is nothing to pass with, it takes the best option that is
 *    not a card from hand.
 *
 * REACTING OPPONENTS (openspec siec-wartosci-v2, V3; the default, `opponents: "reactive"`). The above is the
 * PASSIVE planner, kept exactly as it was (`opponents: "passive"`). The reactive planner differs in three ways:
 *
 *  - a simulation is played on a WORLD from `belief.ts`: the seat's own library in a seeded order, and the other
 *    seats' face-down hands and libraries guessed from their published deck lists (table rule `openDecklists`)
 *    or from what they have shown, never from anything outside `masked`;
 *  - the opponent model may also play a card from hand in a reaction window (another seat's action is open) or
 *    a combat window, when the heuristic's score for it beats passing;
 *  - every candidate is played on the SAME worlds (common random numbers: the world, tactician and opponent
 *    seeds depend on the world index only), with successive halving: every candidate on worlds 0..K1-1, then
 *    the empty intent and the best M others on worlds K1..K2-1 while the budget lasts; the verdict compares
 *    the survivors on the worlds every one of them completed.
 *
 * The work budget is a count of simulated engine decisions, so "the same state,
 * seed and model give the same plan" holds on any machine. A wall-clock cap is a
 * safety net: when it fires, the plan says so, because it is then no longer
 * guaranteed to reproduce.
 *
 * Pure of the DOM and of the network. Two hosts run it: a synchronous one in Node
 * and a Web Worker in the browser (`planner-host.ts`, `planner-worker.ts`).
 */

import { simCopy } from "../sim-copy.ts";
import { redactFor, viewFor, viewFromMasked, type Agent } from "../../engine/agent.ts";
import { VtesEngine } from "../../engine/engine.ts";
import type { HandlerRegistry } from "../../engine/handlers.ts";
import type { DecisionPoint, LegalOption } from "../../engine/options.ts";
import type { GameState, SeatId } from "../../engine/state.ts";
import { HeuristicAgent } from "../heuristic.ts";
import { IntentTactician, turnOfState } from "../intent-tactician.ts";
import { validateIntent, type Intent } from "../intent.ts";
import { SafeAgent } from "../safe-agent.ts";
import { SearchAgent } from "../search.ts";
import { sampleWorld } from "./belief.ts";
import { candidateClasses, generateCandidates, type Candidate } from "./candidates.ts";
import type { ValueModel } from "./model.ts";
import { hashSeed } from "./rng.ts";

/** Simulated engine decisions a PASSIVE plan may spend, in all (the old planner). */
export const DEFAULT_WORK_BUDGET = 1500;
/** Simulated engine decisions a REACTIVE plan may spend, in all. */
export const REACTIVE_WORK_BUDGET = 2000;
/** How the other seats are played in a simulation: the old passive model, or the reacting one. */
export type OpponentMode = "passive" | "reactive";
export const DEFAULT_OPPONENTS: OpponentMode = "reactive";
/** Successive halving: every candidate on worlds 0..k1-1; the empty intent and the best `keep` others on worlds k1..k2-1. */
export interface Halving {
  k1: number;
  k2: number;
  keep: number;
}
export const DEFAULT_HALVING: Halving = { k1: 2, k2: 6, keep: 3 };
/** The seed of world `k` (its library orders and guessed hands): the same for every candidate. */
export const worldSeed = (seed: number, k: number): number => hashSeed(seed, 0x11b, k);
/** The tactician's seed on world `k` in a reactive plan: the same for every candidate. */
export const worldTacticianSeed = (seed: number, k: number): number => hashSeed(seed, 0x7ac, k);
/** One simulation as it is started, for the tests. */
export interface SimTrace {
  candidate: number;
  world: number;
  worldSeed: number;
  tacticianSeed: number;
}
/** Library orders each candidate is rated over. */
export const DEFAULT_ORDERS = 2;
/** The wall-clock safety net, in milliseconds. */
export const DEFAULT_CLOCK_CAP_MS = 2000;
/** A simulation that has not reached the next turn after this many decisions is cut where it stands. */
export const SIM_DECISION_LIMIT = 500;

/** Option kinds an opponent in a simulation may choose: visible-information decisions only. */
export const OPPONENT_KINDS: ReadonlySet<LegalOption["kind"]> = new Set(["castVote", "declareBlock", "chooseStrike"]);

export interface PlannerOptions {
  registry: HandlerRegistry;
  model: ValueModel;
  /** Seeds the library orders and the simulated tacticians. */
  seed: number;
  workBudget?: number;
  orders?: number;
  clockCapMs?: number;
  /** Time source in ms, for the clock cap; default `performance.now`. Tests inject one. */
  now?: () => number;
  /** How the seat's own tactician is built for a simulation; default: an `IntentTactician`. */
  makeTactician?: (seed: number) => IntentTacticianLike;
  /** Passive (the old planner) or reacting opponents; default `DEFAULT_OPPONENTS`. */
  opponents?: OpponentMode;
  /** The reactive planner's successive halving; default `DEFAULT_HALVING`. */
  halving?: Halving;
  /**
   * The policy head as the prior (docs/policy-head-design.md §3, use 1): with a model that has the head, the
   * reactive planner's first stage rates the empty intent and the `policyTop` other candidates the policy ranks
   * highest, in that order; the rest stay unrated. Absent, or a model without the head: every candidate, in the
   * generator's order, as before.
   */
  policyTop?: number;
  /** Called as each simulation starts (tests). */
  trace?: (e: SimTrace) => void;
}

/** What the planner needs of a tactician: adopt an intent, and decide. */
export type IntentTacticianLike = Agent & { adopt(intent: Intent, masked?: GameState): void };

export interface RatedCandidate {
  label: string;
  intent: Intent;
  /** Mean expected final VP over the orders that ran, or null when no simulation of it finished. */
  value: number | null;
  /** Orders that were simulated successfully. */
  orders: number;
  /** Reactive plans: still in the running after the first stage of successive halving. */
  survivor?: boolean;
}

export type CutBy = "none" | "budget" | "clock";

export interface PlanResult {
  ok: true;
  /** The adopted intent (the empty intent when nothing is rated above it). */
  intent: Intent;
  chosen: string;
  candidates: RatedCandidate[];
  /** Candidates generated, and candidates that were rated before a cut. */
  generated: number;
  rated: number;
  cutBy: CutBy;
  /** Simulated engine decisions spent. */
  work: number;
  /** Simulations that threw. */
  failures: number;
  /** The log comment: every rated candidate with its estimate. */
  comment: string;
  /** The short line for the table. It names no card and no hidden fact. */
  say: string;
  mode: OpponentMode;
  /** Reactive plans: the worlds every survivor completed, on which the verdict was taken. */
  worlds?: number;
  /** Cards the simulated opponents played from hand, over every simulation (always 0 when passive). */
  opponentCards: number;
}

export interface PlanFailure {
  ok: false;
  reason: string;
  failures: number;
  work: number;
}

/** The simulated opponent (see the header). */
export class OpponentModel implements Agent {
  private readonly policy: HeuristicAgent;
  /** Decisions it answered, by what it did: for the tests. */
  votes = 0;
  blocks = 0;
  strikes = 0;
  passes = 0;
  /** Cards from hand it played. Must stay zero. */
  cardsPlayed = 0;

  constructor(
    seed: number,
    /** Passive: votes, blocks and strikes only. Reactive: also a card from hand in a reaction or combat window. */
    readonly mode: OpponentMode = "passive",
  ) {
    this.policy = new HeuristicAgent({ seed });
  }

  /** A single-option decision: that option, counted as `decide` counts it. */
  tally(o: LegalOption): string {
    if (o.kind === "pass") this.passes++;
    else if (o.kind === "castVote") this.votes++;
    else if (o.kind === "declareBlock") this.blocks++;
    else if (o.kind === "chooseStrike") this.strikes++;
    else if (o.kind === "playCard") this.cardsPlayed++;
    return o.id;
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: Parameters<Agent["decide"]>[2]): string {
    const pass = options.find((o) => o.kind === "pass");
    // Only the decisions that rest on what is face up are modelled; the model is seeded with passing.
    // A reacting opponent may also answer with a card from its (guessed) hand: while another seat's action
    // is open, or in a combat. Both are read from the seat's own public view.
    const cardWindow = this.mode === "reactive" && (view.combat !== undefined || (view.action !== undefined && view.action.actingSeat !== dp.seat));
    let best: LegalOption | null = pass ?? null;
    let bestScore = pass ? this.policy.score(pass, dp, view) : -Infinity;
    for (const o of options) {
      if (!OPPONENT_KINDS.has(o.kind) && !(cardWindow && o.kind === "playCard")) continue;
      const s = this.policy.score(o, dp, view);
      if (s > bestScore) {
        best = o;
        bestScore = s;
      }
    }
    if (best !== null) {
      if (best.kind === "castVote") this.votes++;
      else if (best.kind === "declareBlock") this.blocks++;
      else if (best.kind === "chooseStrike") this.strikes++;
      else if (best.kind === "pass") this.passes++;
      else if (best.kind === "playCard") this.cardsPlayed++;
      return best.id;
    }
    // Nothing to pass with (a mandatory choice): the best option that is not a card from hand.
    const rest = options.filter((o) => o.kind !== "playCard");
    const pool = rest.length > 0 ? rest : options;
    let pick = pool[0]!;
    let pickScore = -Infinity;
    for (const o of pool) {
      const s = this.policy.score(o, dp, view);
      if (s > pickScore) {
        pick = o;
        pickScore = s;
      }
    }
    if (pick.kind === "playCard") this.cardsPlayed++;
    return pick.id;
  }
}

/** One simulated turn: the state the seat's turn leaves, and the engine decisions it took. `null` when it failed. */
export interface Simulation {
  state: GameState;
  decisions: number;
  /** The opponent model that played it, for the tests. */
  opponent: OpponentModel;
  /** Reached the next turn (rather than the decision limit or the end of the game). */
  reachedNextTurn: boolean;
}

/**
 * Play the rest of the seat's turn out under `intent`, on a copy of `masked` whose face-down cards are filled
 * in as `world seed` `libSeed` says (passive: the seat's own library only; reactive: `belief.ts`), up to the
 * start of the next turn.
 */
export function simulateTurn(
  masked: GameState,
  seat: SeatId,
  intent: Intent,
  opts: Pick<PlannerOptions, "registry" | "makeTactician" | "opponents">,
  libSeed: number,
  seed: number,
  limit = SIM_DECISION_LIMIT,
): Simulation {
  const mode = opts.opponents ?? DEFAULT_OPPONENTS;
  const world =
    mode === "passive"
      ? new SearchAgent({ registry: opts.registry, seed: libSeed }).determinize(masked, seat)
      : sampleWorld(masked, seat, libSeed).state;
  // Both return a fresh copy; this guard keeps it that way if it ever changes.
  if (world === masked) throw new Error("simulateTurn: the simulation world must be a copy of the masked state");
  return playWorld(world, seat, intent, opts, mode, seed, limit);
}

/** The simulation loop on a world the caller owns (it is played on, so pass a copy). */
function playWorld(
  world: GameState,
  seat: SeatId,
  intent: Intent,
  opts: Pick<PlannerOptions, "registry" | "makeTactician">,
  mode: OpponentMode,
  seed: number,
  limit: number,
): Simulation {
  const engine = new VtesEngine(world, opts.registry);
  const startTurn = turnOfState(world)?.turn ?? 0;
  const tactician = opts.makeTactician ? opts.makeTactician(seed) : new SafeAgent(new IntentTactician({ seed, registry: opts.registry, gate: false }));
  const own = tactician as IntentTacticianLike;
  const adopter = (own as unknown as { inner?: IntentTacticianLike }).inner ?? own;
  adopter.adopt(intent, world);
  const opponent = new OpponentModel(hashSeed(seed, 0x0bb0), mode);
  let decisions = 0;
  let reached = false;
  while (decisions < limit) {
    const dp = engine.decision();
    if (!dp) break;
    const turn = turnOfState(engine.state)?.turn ?? startTurn;
    if (turn > startTurn) {
      reached = true;
      break;
    }
    let id: string;
    if (dp.seat === seat) {
      const m = redactFor(engine.state, seat);
      id = tactician.decide(dp, dp.options, viewFromMasked(engine.state, m, seat), m);
    } else if (dp.options.length === 1) {
      // A forced answer: no view needed, the same tally as `decide` would keep.
      id = opponent.tally(dp.options[0]!);
    } else {
      id = opponent.decide(dp, dp.options, viewFor(engine.state, dp.seat));
    }
    engine.choose(dp.options.some((o) => o.id === id) ? id : dp.options[0]!.id);
    decisions++;
  }
  return { state: engine.state, decisions, opponent, reachedNextTurn: reached };
}

const fmt = (v: number | null): string => (v === null ? "n/a" : v.toFixed(2));

/**
 * Plan the turn for `seat`. `masked` is the seat's own redacted state at the first decision of its turn.
 * Deterministic for a given (masked, seat, model, seed, budget) unless the clock cap fires.
 */
/**
 * The order stage 1 runs the candidates in (indices into `candidates`): the generator's order, or with
 * `policyTop` and a policy model, the empty intent then the `policyTop` others by policy logit (ties: the
 * earlier candidate). docs/policy-head-design.md §3.
 */
export function priorOrder(masked: GameState, seat: SeatId, candidates: readonly Candidate[], options: Pick<PlannerOptions, "model" | "policyTop">): number[] {
  const all = candidates.map((_, i) => i);
  if (options.policyTop === undefined || options.model.policyClasses === 0) return all;
  const logits = options.model.evaluate(masked, seat).policy!;
  const classes = candidateClasses(candidates.map((c) => c.label));
  const others = all.slice(1).sort((a, b) => logits[classes[b]!]! - logits[classes[a]!]! || a - b);
  return [0, ...others.slice(0, Math.max(0, options.policyTop))];
}

export function planTurn(masked: GameState, seat: SeatId, options: PlannerOptions): PlanResult | PlanFailure {
  return (options.opponents ?? DEFAULT_OPPONENTS) === "passive" ? planPassive(masked, seat, options) : planReactive(masked, seat, options);
}

/** Why the table line names the plan as it does (both planners). */
function sayOf(seat: SeatId, best: RatedCandidate, empty: RatedCandidate): string {
  return best === empty
    ? `${seat} (planner): no plan rated above playing the turn as usual (about ${fmt(empty.value)} VP).`
    : `${seat} (planner): chose "${best.label.replace(/\+reserve:\S+/, " with a blocker held back").replace(/\+inf:\S+/, " toward an influence")}" (about ${fmt(best.value)} VP, against ${fmt(empty.value)} playing as usual).`;
}

/** The old planner: passive opponents, K library orders per candidate, every candidate alike. */
function planPassive(masked: GameState, seat: SeatId, options: PlannerOptions): PlanResult | PlanFailure {
  const budget = options.workBudget ?? DEFAULT_WORK_BUDGET;
  const orders = options.orders ?? DEFAULT_ORDERS;
  const cap = options.clockCapMs ?? DEFAULT_CLOCK_CAP_MS;
  const now = options.now ?? ((): number => performance.now());
  const started = now();
  const candidates: Candidate[] = generateCandidates(viewFor(masked, seat));
  const rated: RatedCandidate[] = [];
  let work = 0;
  let failures = 0;
  let cutBy: CutBy = "none";

  outer: for (let c = 0; c < candidates.length; c++) {
    const cand = candidates[c]!;
    // The empty intent always completes: it is what every other candidate is measured against.
    if (c > 0) {
      if (work >= budget) {
        cutBy = "budget";
        break;
      }
      if (now() - started >= cap) {
        cutBy = "clock";
        break;
      }
    }
    let sum = 0;
    let ok = 0;
    for (let k = 0; k < orders; k++) {
      if (c > 0 && k > 0 && now() - started >= cap) {
        cutBy = "clock";
        rated.push({ label: cand.label, intent: cand.intent, value: ok > 0 ? sum / ok : null, orders: ok });
        break outer;
      }
      try {
        options.trace?.({ candidate: c, world: k, worldSeed: hashSeed(options.seed, 0x11b, k), tacticianSeed: hashSeed(options.seed, 0x7ac, c, k) });
        const sim = simulateTurn(masked, seat, cand.intent, { ...options, opponents: "passive" }, hashSeed(options.seed, 0x11b, k), hashSeed(options.seed, 0x7ac, c, k));
        work += sim.decisions;
        sum += options.model.evaluate(redactFor(sim.state, seat), seat).vp;
        ok++;
      } catch {
        failures++;
        work += 1;
      }
    }
    rated.push({ label: cand.label, intent: cand.intent, value: ok > 0 ? sum / ok : null, orders: ok });
  }

  const usable = rated.filter((r) => r.value !== null);
  if (usable.length === 0) return { ok: false, reason: "every simulation of the turn failed", failures, work };

  // Ties keep the earlier candidate: only a strictly higher estimate replaces the best so far.
  let best = usable[0]!;
  for (const r of usable) if (r.value! > best.value!) best = r;
  const empty = rated[0]!;
  const intent = validateIntent(best.intent).intent ?? { reason: "the tactician on its own" };
  const list = rated.map((r) => `${r.label}=${fmt(r.value)}`).join(" ");
  const comment =
    `planner ${seat} K=${orders} rated ${rated.length}/${candidates.length}${cutBy === "none" ? "" : ` (cut by ${cutBy})`} work=${work}${failures ? ` failures=${failures}` : ""} chose=${best.label} :: ${list}`;
  const say = sayOf(seat, best, empty);
  return { ok: true, intent, chosen: best.label, candidates: rated, generated: candidates.length, rated: rated.length, cutBy, work, failures, comment, say, mode: "passive", opponentCards: 0 };
}

/** The reactive planner (see the header): worlds shared by every candidate, successive halving. */
function planReactive(masked: GameState, seat: SeatId, options: PlannerOptions): PlanResult | PlanFailure {
  const budget = options.workBudget ?? REACTIVE_WORK_BUDGET;
  const { k1, k2, keep } = options.halving ?? DEFAULT_HALVING;
  const cap = options.clockCapMs ?? DEFAULT_CLOCK_CAP_MS;
  const now = options.now ?? ((): number => performance.now());
  const started = now();
  const candidates: Candidate[] = generateCandidates(viewFor(masked, seat));
  /** results[c][k]: the estimate of candidate c on world k; null when that simulation failed; absent when not run. */
  const results: Array<Array<number | null>> = candidates.map(() => []);
  const worlds = new Map<number, GameState>();
  let work = 0;
  let failures = 0;
  let opponentCards = 0;
  let cutBy: CutBy = "none";

  const run = (c: number, k: number): void => {
    const ws = worldSeed(options.seed, k);
    const ts = worldTacticianSeed(options.seed, k);
    options.trace?.({ candidate: c, world: k, worldSeed: ws, tacticianSeed: ts });
    try {
      let w = worlds.get(k);
      if (!w) {
        w = sampleWorld(masked, seat, ws).state;
        worlds.set(k, w);
      }
      const sim = playWorld(simCopy(w), seat, candidates[c]!.intent, options, "reactive", ts, SIM_DECISION_LIMIT);
      work += sim.decisions;
      opponentCards += sim.opponent.cardsPlayed;
      results[c]![k] = options.model.evaluate(redactFor(sim.state, seat), seat).vp;
    } catch {
      failures++;
      work += 1;
      results[c]![k] = null;
    }
  };
  const mean = (c: number, ks: readonly number[]): number | null => {
    let sum = 0;
    let n = 0;
    for (const k of ks) {
      const v = results[c]![k];
      if (typeof v === "number") {
        sum += v;
        n++;
      }
    }
    return n > 0 ? sum / n : null;
  };
  const tried = (c: number): number[] => results[c]!.flatMap((v, k) => (v === undefined ? [] : [k]));

  // Stage 1: every candidate, in prior order, on worlds 0..k1-1. The empty intent always completes.
  const rated: number[] = [];
  const order = priorOrder(masked, seat, candidates, options);
  stage1: for (const c of order) {
    if (c > 0) {
      if (work >= budget) {
        cutBy = "budget";
        break;
      }
      if (now() - started >= cap) {
        cutBy = "clock";
        break;
      }
    }
    for (let k = 0; k < k1; k++) {
      if (c > 0 && k > 0 && now() - started >= cap) {
        cutBy = "clock";
        rated.push(c);
        break stage1;
      }
      run(c, k);
    }
    rated.push(c);
  }

  // Ratings are reported, and ties broken, in the generator's order whatever order they were run in.
  rated.sort((a, b) => a - b);

  // Stage 2: the empty intent and the best `keep` others, world by world, while the budget lasts.
  const stage1Value = (c: number): number | null => mean(c, Array.from({ length: k1 }, (_, k) => k));
  let pool = rated;
  let full = k1;
  if (cutBy === "none" && k2 > k1) {
    const others = rated.filter((c) => c > 0 && stage1Value(c) !== null).sort((a, b) => stage1Value(b)! - stage1Value(a)! || a - b);
    pool = [0, ...others.slice(0, keep)].sort((a, b) => a - b);
    stage2: for (let k = k1; k < k2; k++) {
      for (const c of pool) {
        if (work >= budget) break stage2;
        if (now() - started >= cap) {
          cutBy = "clock";
          break stage2;
        }
        run(c, k);
      }
      full = k + 1;
    }
  }

  // The verdict: the pool compared on the worlds every member of it completed.
  const common: number[] = [];
  for (let k = 0; k < full; k++) if (pool.every((c) => typeof results[c]![k] === "number")) common.push(k);
  const inPool = new Set(pool);
  const ratings: RatedCandidate[] = rated.map((c) => {
    const cand = candidates[c]!;
    const value = inPool.has(c) && common.length > 0 ? mean(c, common) : mean(c, tried(c));
    const orders = results[c]!.filter((v) => typeof v === "number").length;
    return { label: cand.label, intent: cand.intent, value, orders, survivor: inPool.has(c) };
  });
  const contenders = ratings.filter((r) => r.survivor && r.value !== null);
  if (contenders.length === 0) return { ok: false, reason: "every simulation of the turn failed", failures, work };

  // Ties keep the earlier candidate: only a strictly higher estimate replaces the best so far.
  let best = contenders[0]!;
  for (const r of contenders) if (r.value! > best.value!) best = r;
  const empty = ratings[0]!;
  const intent = validateIntent(best.intent).intent ?? { reason: "the tactician on its own" };
  // `label=value`, with `*` after the value of a candidate that went on to the second stage.
  const list = ratings.map((r) => `${r.label}=${fmt(r.value)}${r.survivor && pool !== rated ? "*" : ""}`).join(" ");
  const comment =
    `planner ${seat} reactive K1=${k1} K2=${k2} M=${keep} worlds=${common.length} rated ${rated.length}/${candidates.length}${cutBy === "none" ? "" : ` (cut by ${cutBy})`} work=${work}${failures ? ` failures=${failures}` : ""}${opponentCards ? ` opponent-cards=${opponentCards}` : ""} chose=${best.label} :: ${list}`;
  return {
    ok: true, intent, chosen: best.label, candidates: ratings, generated: candidates.length, rated: rated.length, cutBy, work, failures, comment,
    say: sayOf(seat, best, empty), mode: "reactive", worlds: common.length, opponentCards,
  };
}
