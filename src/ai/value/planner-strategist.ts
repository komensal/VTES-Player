/**
 * THE PLANNER AS A STRATEGIST (openspec siec-wartosci, D7 steps 6 and 7, task 6.4;
 * docs/value-network-design.md §9).
 *
 * The same place in a seat's stack as the language-model strategist
 * (`strategist-agent.ts`): it plans a round for one seat and leaves the many
 * decisions of the round to the tactician it wraps. It plans
 *
 *  - at the first decision of each of its own turns;
 *  - again, at its next decision, after a trigger (`PlanWatch`, the one the
 *    language-model strategist uses): a minion burned or sent to torpor, a seat
 *    ousted, a referendum another seat called, pool falling below a threshold;
 *    at most `maxPlansPerRound` plans a round.
 *
 * The plan itself is made by a HOST (`PlannerHost`): in Node a synchronous call
 * of `planTurn`, in the browser a Web Worker, so the page stays responsive. It is
 * adopted only if the game has not moved on (`cancel`/`reset` make a late answer
 * unadoptable, as a rewind must). A plan that fails leaves the tactician playing
 * without one, and a notice says why.
 *
 * `decide` (the synchronous path of bench, self-play and batch) plans through
 * `host.planSync` when the host has one.
 */

import type { Agent, PlayerView } from "../../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../engine/options.ts";
import type { GameState, SeatId } from "../../engine/state.ts";
import type { BotLogEntry } from "../bot-log.ts";
import { turnOfState } from "../intent-tactician.ts";
import type { Intent } from "../intent.ts";
import { LlmUsage } from "../llm-usage.ts";
import { PlanWatch, TRIGGER_TEXT, type PlanTrigger } from "../plan-events.ts";
import { isIntentAware } from "../strategist-agent.ts";
import { hashSeed } from "./rng.ts";
import type { PlanFailure, PlanResult } from "./planner.ts";

/** What a host is asked to plan. `masked` is `redactFor(state, seat)`, a plain structure the host may clone. */
export interface PlanRequest {
  masked: GameState;
  seat: SeatId;
  seed: number;
}

export type PlanResponse = PlanResult | PlanFailure;

export interface PlannerHost {
  /** Plan asynchronously; rejects with an AbortError when `signal` fires. */
  plan(request: PlanRequest, signal: AbortSignal): Promise<PlanResponse>;
  /** Plan on the spot, for hosts that can (Node). */
  planSync?(request: PlanRequest): PlanResponse;
}

export const PLANNER_STRATEGIST_KIND = "planner";
export const DEFAULT_POOL_THRESHOLD = 8;
export const DEFAULT_MAX_PLANS_PER_ROUND = 3;

export interface PlannerStrategistOptions {
  host: PlannerHost;
  /** The agent that plays the decisions. */
  tactician: Agent;
  seed: number;
  poolThreshold?: number;
  maxPlansPerRound?: number;
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

export class PlannerStrategist implements Agent {
  readonly asyncAlways = true;
  tactician: Agent;
  readonly usage = new LlmUsage();
  intent: Intent | null = null;
  /** Plans asked for. */
  requests = 0;
  /** Plans that failed, so the tactician played without one. */
  fallbacks = 0;
  lastError = "";
  maxPromptTokens: number | null = null;
  /** The most recent plan, for the report and the tests. */
  lastPlan: { round: number; triggers: PlanTrigger[]; result: PlanResponse } | null = null;
  /** Plans cut short by the budget or the clock, and simulations that threw (counted across plans). */
  cuts = { budget: 0, clock: 0 };
  simulationFailures = 0;

  private readonly watch = new PlanWatch();
  private epoch = 0;
  private inflight: AbortController | null = null;
  private attemptedRound = 0;
  private plansThisRound = 0;
  private lastPlanPool: number | null = null;
  private outbox: BotLogEntry[] = [];
  private redo: { round: number; triggers: PlanTrigger[] } | null = null;

  constructor(private readonly options: PlannerStrategistOptions) {
    this.tactician = options.tactician;
  }

  get engine(): string {
    return PLANNER_STRATEGIST_KIND;
  }
  setEngine(): void {}
  setLink(): void {}

  setTactician(tactician: Agent): void {
    this.tactician = tactician;
    if (isIntentAware(tactician)) {
      if (this.intent) tactician.adopt(this.intent);
      else tactician.clearIntent();
    }
  }

  drainBotLog(): BotLogEntry[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  cancel(): void {
    this.epoch++;
    this.inflight?.abort();
    this.inflight = null;
  }

  reset(): void {
    this.cancel();
    this.watch.reset();
    this.intent = null;
    this.attemptedRound = 0;
    this.plansThisRound = 0;
    this.lastPlanPool = null;
    this.outbox = [];
    this.requests = 0;
    this.fallbacks = 0;
    this.lastError = "";
    this.lastPlan = null;
    this.redo = null;
    this.cuts = { budget: 0, clock: 0 };
    this.simulationFailures = 0;
    this.tactician.reset?.();
  }

  /** The synchronous path: plans on the spot when the host can, then the tactician decides. */
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    if (masked && this.options.host.planSync) {
      const why = this.whyPlan(view, masked);
      if (why) this.planNow(view, masked, why);
    }
    return this.tactician.decide(dp, options, view, masked);
  }

  async decideAsync(dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState): Promise<string> {
    if (masked) {
      let why = this.whyPlan(view, masked);
      if (this.redo) {
        why = { round: this.redo.round, triggers: [...new Set([...this.redo.triggers, ...(why?.triggers ?? [])])] };
        this.redo = null;
      }
      if (why) await this.planAsync(view, masked, signal, why);
    }
    if (this.tactician.decideAsync && options.length > 1) return this.tactician.decideAsync(dp, options, view, signal, masked);
    return this.tactician.decide(dp, options, view, masked);
  }

  private whyPlan(view: PlayerView, masked: GameState): { round: number; triggers: PlanTrigger[] } | null {
    const me = view.you;
    const own = view.seats.find((s) => s.id === me);
    this.watch.advance(masked, me, (own?.minions ?? []).map((m) => m.id));
    const triggers = this.watch.take();
    const round = this.watch.turnsBegun;
    const turn = turnOfState(masked);
    if (turn?.seat === me && round > this.attemptedRound) return { round, triggers: [] };
    if (round < 1 || round !== this.attemptedRound) return null;
    const threshold = this.options.poolThreshold ?? DEFAULT_POOL_THRESHOLD;
    if (own && own.pool < threshold && this.lastPlanPool !== null && this.lastPlanPool >= threshold) triggers.push("pool");
    if (triggers.length === 0) return null;
    if (this.plansThisRound >= (this.options.maxPlansPerRound ?? DEFAULT_MAX_PLANS_PER_ROUND)) return null;
    return { round, triggers };
  }

  private begin(view: PlayerView, why: { round: number }): { request: (masked: GameState) => PlanRequest; before: { attemptedRound: number; plansThisRound: number; lastPlanPool: number | null } } {
    const own = view.seats.find((s) => s.id === view.you);
    const before = { attemptedRound: this.attemptedRound, plansThisRound: this.plansThisRound, lastPlanPool: this.lastPlanPool };
    if (why.round !== this.attemptedRound) this.plansThisRound = 0;
    this.attemptedRound = why.round;
    this.plansThisRound++;
    this.lastPlanPool = own?.pool ?? null;
    this.requests++;
    // The plan of the last round is over, and a plan that fails leaves no intent behind.
    this.dropIntent();
    const seed = hashSeed(this.options.seed, why.round, this.plansThisRound);
    return { request: (masked) => ({ masked, seat: view.you, seed }), before };
  }

  private planNow(view: PlayerView, masked: GameState, why: { round: number; triggers: PlanTrigger[] }): void {
    const { request } = this.begin(view, why);
    let result: PlanResponse;
    try {
      result = this.options.host.planSync!(request(masked));
    } catch (e) {
      result = { ok: false, reason: e instanceof Error ? e.message : String(e), failures: 0, work: 0 };
    }
    this.finish(view, masked, why, result);
  }

  private async planAsync(view: PlayerView, masked: GameState, signal: AbortSignal, why: { round: number; triggers: PlanTrigger[] }): Promise<void> {
    const epoch = this.epoch;
    const { request, before } = this.begin(view, why);
    const controller = new AbortController();
    this.inflight = controller;
    const stop = AbortSignal.any([signal, controller.signal]);
    let result: PlanResponse;
    try {
      result = await this.options.host.plan(request(masked), stop);
    } catch (error) {
      if (this.inflight === controller) this.inflight = null;
      // Cancelled by the table (not by a rewind): plan it afresh at the next ask.
      if (stop.aborted || epoch !== this.epoch) {
        if (epoch === this.epoch) {
          this.attemptedRound = before.attemptedRound;
          this.plansThisRound = before.plansThisRound;
          this.lastPlanPool = before.lastPlanPool;
          this.requests--;
          this.redo = why;
        }
        throw error instanceof Error ? error : abortError();
      }
      result = { ok: false, reason: error instanceof Error ? error.message : "the planner could not be reached", failures: 0, work: 0 };
    }
    if (this.inflight === controller) this.inflight = null;
    // A late answer is never adopted: the game moved on, or was rewound.
    if (stop.aborted || epoch !== this.epoch) throw abortError();
    this.finish(view, masked, why, result);
  }

  private finish(view: PlayerView, masked: GameState, why: { round: number; triggers: PlanTrigger[] }, result: PlanResponse): void {
    this.lastPlan = { round: why.round, triggers: why.triggers, result };
    const me = view.you;
    this.simulationFailures += result.failures;
    if (result.ok) {
      if (result.cutBy === "budget") this.cuts.budget++;
      if (result.cutBy === "clock") this.cuts.clock++;
      const empty = result.chosen === "empty";
      if (empty) this.dropIntent();
      else {
        this.intent = result.intent;
        if (isIntentAware(this.tactician)) this.tactician.adopt(result.intent, masked);
      }
      this.outbox.push({ kind: "say", text: result.say });
      this.outbox.push({ kind: "comment", text: `${result.comment}${why.triggers.length ? ` replan=${why.triggers.join(",")}` : ""} round=${why.round}` });
      return;
    }
    this.fallbacks++;
    this.lastError = result.reason;
    const what = why.triggers.length > 0 ? `to plan again (${why.triggers.map((t) => TRIGGER_TEXT[t]).join("; ")})` : "to plan the round";
    this.outbox.push({ kind: "notice", text: `${me}: the planner could not make a plan ${what}: ${result.reason}. The tactician plays without a plan.` });
  }

  private dropIntent(): void {
    this.intent = null;
    if (isIntentAware(this.tactician)) this.tactician.clearIntent();
  }
}
