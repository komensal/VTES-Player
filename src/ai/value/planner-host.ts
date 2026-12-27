/**
 * THE NODE HOST OF THE PLANNER (openspec siec-wartosci, D7 step 7, task 6.5).
 *
 * Runs `planTurn` on the spot: bench, self-play and batch runs. The browser host is a
 * Web Worker (`planner-worker.ts`, `planner-worker-host.ts`) answering the same questions.
 */

import { IntentSearchTactician } from "./intent-search.ts";
import type { Agent } from "../../engine/agent.ts";
import type { HandlerRegistry } from "../../engine/handlers.ts";
import { IntentTactician } from "../intent-tactician.ts";
import { SafeAgent } from "../safe-agent.ts";
import { planTurn, type PlannerOptions } from "./planner.ts";
import { PlannerStrategist, type PlanRequest, type PlanResponse, type PlannerHost } from "./planner-strategist.ts";

export class SyncPlannerHost implements PlannerHost {
  /** Plans made and the wall time they took, for the measurements. */
  readonly timesMs: number[] = [];

  constructor(private readonly options: Omit<PlannerOptions, "seed">) {}

  planSync(request: PlanRequest): PlanResponse {
    const t0 = performance.now();
    const r = planTurn(request.masked, request.seat, { ...this.options, seed: request.seed });
    this.timesMs.push(performance.now() - t0);
    return r;
  }

  plan(request: PlanRequest, signal: AbortSignal): Promise<PlanResponse> {
    if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
    return Promise.resolve(this.planSync(request));
  }
}

/** A planner seat for runs without a screen: the planner over an intent tactician, behind the safety layer. */
export function makePlannerBot(opts: {
  registry: HandlerRegistry;
  model: PlannerOptions["model"];
  seed: number;
  host?: SyncPlannerHost;
  workBudget?: number;
  orders?: number;
  opponents?: PlannerOptions["opponents"];
  halving?: PlannerOptions["halving"];
  /** Who plays the decisions: the intent tactician (default) or value search over it (docs/value-search-bot-design.md §5). */
  tactician?: "heuristic" | "search";
  /** The model the search evaluates with (default: the planner's `model`). */
  searchModel?: PlannerOptions["model"];
}): SafeAgent & { inner: PlannerStrategist } {
  const host =
    opts.host ??
    new SyncPlannerHost({
      registry: opts.registry,
      model: opts.model,
      ...(opts.workBudget !== undefined ? { workBudget: opts.workBudget } : {}),
      ...(opts.orders !== undefined ? { orders: opts.orders } : {}),
      ...(opts.opponents !== undefined ? { opponents: opts.opponents } : {}),
      ...(opts.halving !== undefined ? { halving: opts.halving } : {}),
    });
  const tactician: Agent =
    opts.tactician === "search"
      ? new IntentSearchTactician({ registry: opts.registry, seed: opts.seed, model: opts.searchModel ?? opts.model })
      : new IntentTactician({ seed: opts.seed, registry: opts.registry, gate: false });
  const strategist = new PlannerStrategist({ host, tactician, seed: opts.seed });
  return new SafeAgent(strategist) as SafeAgent & { inner: PlannerStrategist };
}
