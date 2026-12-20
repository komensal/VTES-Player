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
 * The work budget is a count of simulated engine decisions, so "the same state,
 * seed and model give the same plan" holds on any machine. A wall-clock cap is a
 * safety net: when it fires, the plan says so, because it is then no longer
 * guaranteed to reproduce.
 *
 * Pure of the DOM and of the network. Two hosts run it: a synchronous one in Node
 * and a Web Worker in the browser (`planner-host.ts`, `planner-worker.ts`).
 */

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
import { generateCandidates, type Candidate } from "./candidates.ts";
import type { ValueModel } from "./model.ts";
import { hashSeed } from "./rng.ts";

/** Simulated engine decisions a plan may spend, in all. About one second of work on the development machine. */
export const DEFAULT_WORK_BUDGET = 1500;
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

  constructor(seed: number) {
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
    let best: LegalOption | null = pass ?? null;
    let bestScore = pass ? this.policy.score(pass, dp, view) : -Infinity;
    for (const o of options) {
      if (!OPPONENT_KINDS.has(o.kind)) continue;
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
 * Play the rest of the seat's turn out under `intent`, on a copy of `masked` whose own library is
 * filled in from the deck list in the order seeded by `libSeed`, up to the start of the next turn.
 */
export function simulateTurn(
  masked: GameState,
  seat: SeatId,
  intent: Intent,
  opts: Pick<PlannerOptions, "registry" | "makeTactician">,
  libSeed: number,
  seed: number,
  limit = SIM_DECISION_LIMIT,
): Simulation {
  const world = new SearchAgent({ registry: opts.registry, seed: libSeed }).determinize(masked, seat);
  // `determinize` returns a fresh copy; this guard keeps it that way if it ever changes.
  if (world === masked) throw new Error("simulateTurn: the simulation world must be a copy of the masked state");
  const engine = new VtesEngine(world, opts.registry);
  const startTurn = turnOfState(world)?.turn ?? 0;
  const tactician = opts.makeTactician ? opts.makeTactician(seed) : new SafeAgent(new IntentTactician({ seed, registry: opts.registry, gate: false }));
  const own = tactician as IntentTacticianLike;
  const adopter = (own as unknown as { inner?: IntentTacticianLike }).inner ?? own;
  adopter.adopt(intent, world);
  const opponent = new OpponentModel(hashSeed(seed, 0x0bb0));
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
export function planTurn(masked: GameState, seat: SeatId, options: PlannerOptions): PlanResult | PlanFailure {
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
        const sim = simulateTurn(masked, seat, cand.intent, options, hashSeed(options.seed, 0x11b, k), hashSeed(options.seed, 0x7ac, c, k));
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
  const say =
    best === empty
      ? `${seat} (planner): no plan rated above playing the turn as usual (about ${fmt(empty.value)} VP).`
      : `${seat} (planner): chose "${best.label.replace(/\+reserve:\S+/, " with a blocker held back").replace(/\+inf:\S+/, " toward an influence")}" (about ${fmt(best.value)} VP, against ${fmt(empty.value)} playing as usual).`;
  return { ok: true, intent, chosen: best.label, candidates: rated, generated: candidates.length, rated: rated.length, cutBy, work, failures, comment, say };
}
