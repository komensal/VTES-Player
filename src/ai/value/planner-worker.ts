/**
 * THE PLANNER'S WEB WORKER (openspec siec-wartosci, D7 step 7, task 6.6).
 *
 * Holds the card registry and the value model and plans on request, so the table stays responsive
 * while a planner seat thinks. A plan is one synchronous `planTurn`; a `cancel` that arrives while one
 * runs takes effect before the next queued request (and the page ignores a late answer anyway).
 */

// First, so the engine package is whole before the modules that read it are entered (they sit in an import cycle with it).
import "../../engine/index.ts";
import { buildHandlerRegistry } from "../../cards/effects/cards.ts";
import { parseValueModel } from "./load.ts";
import type { ValueModel } from "./model.ts";
import { planTurn } from "./planner.ts";
import type { PlanRequest } from "./planner-strategist.ts";

export type WorkerIn =
  | { type: "load"; model: unknown }
  | { type: "plan"; id: number; request: PlanRequest }
  | { type: "cancel"; id: number };

export type WorkerOut = { type: "loaded" } | { type: "load-failed"; reason: string } | { type: "plan"; id: number; result: ReturnType<typeof planTurn> } | { type: "cancelled"; id: number };

let model: ValueModel | null = null;
const registry = buildHandlerRegistry();
const cancelled = new Set<number>();

const scope = self as unknown as { onmessage: ((e: MessageEvent<WorkerIn>) => void) | null; postMessage(m: WorkerOut): void };

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "load") {
    try {
      model = parseValueModel(m.model);
      scope.postMessage({ type: "loaded" });
    } catch (error) {
      model = null;
      scope.postMessage({ type: "load-failed", reason: error instanceof Error ? error.message : String(error) });
    }
  } else if (m.type === "cancel") {
    cancelled.add(m.id);
  } else if (m.type === "plan") {
    if (cancelled.delete(m.id)) {
      scope.postMessage({ type: "cancelled", id: m.id });
      return;
    }
    if (!model) {
      scope.postMessage({ type: "plan", id: m.id, result: { ok: false, reason: "no trained value model is loaded", failures: 0, work: 0 } });
      return;
    }
    scope.postMessage({ type: "plan", id: m.id, result: planTurn(m.request.masked, m.request.seat, { registry, model, seed: m.request.seed }) });
  }
};
