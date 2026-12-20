/**
 * THE ENGINE PANEL'S VIEW MODELS (openspec boty-2-liga, tasks 7.12a-c; design D19).
 *
 * Reads what the host's `LocalTransport` says about a model deciding for a bot
 * (status, offer) and the owner's own list of engines, and turns it into the
 * small plain views `engine-panel-view.ts` draws. Host only: a guest's
 * transport has none of this, so a guest never gets a status, an offer or a
 * control, and is never asked.
 */

import { PLAYSTYLE_LABELS, isPlaystyle } from "../ai/playstyles.ts";
import { clockText, stateWords, type EngineLayer } from "../ai/bot-status.ts";
import { HEURISTIC_TACTICIAN, NO_STRATEGIST, describeSeat, isEngineName } from "../ai/seat-engines.ts";
import type { ChooserView, EngineRow, OfferView, PickerView, StatusView } from "./engine-panel-view.ts";
import { engineBaseLabel, engineList } from "./engines.ts";
import { PLANNER_ENGINE, PLANNER_LABEL, plannerUnavailable } from "./planner-engine.ts";
import type { OfferScope } from "./engine-desk.ts";
import type { LocalTransport } from "./transport.ts";

/** name -> the label the owner's list gives it, without the paid mark. */
function baseLabels(): Record<string, string> {
  const list = engineList();
  const out: Record<string, string> = {};
  if (list.state === "ready") for (const e of list.engines) out[e.name] = engineBaseLabel(e);
  out[PLANNER_ENGINE] = PLANNER_LABEL;
  return out;
}

function styleLabelOf(style: string | null | undefined): string {
  return isPlaystyle(style) && style !== "balanced" ? PLAYSTYLE_LABELS[style] : "Balanced";
}

/** The status bar for the bot being waited for, or null when no model is deciding. */
export function statusViewOf(t: LocalTransport, seatLabel: (seat: string) => string, now: number = Date.now()): StatusView | null {
  const s = t.engineStatus();
  if (!s) return null;
  const labels = baseLabels();
  const plays = t.seatEngines()[s.seat];
  const engine = s.engine !== null
    ? (labels[s.engine] ?? s.engine)
    : plays ? describeSeat(plays.engines, styleLabelOf(plays.style), labels) : "";
  return { seat: seatLabel(s.seat), engine, words: stateWords(s), since: s.since, clock: clockText(now - s.since) };
}

function picker(t: LocalTransport, seat: string, layer: EngineLayer, seatLabel: (seat: string) => string, scope: OfferScope | null): PickerView | null {
  const plays = t.seatEngines()[seat];
  if (!plays) return null;
  const labels = baseLabels();
  const engine = plays.engines[layer];
  const list = engineList();
  const failed = new Set(t.failedEngines());
  const rows: EngineRow[] = list.state === "ready"
    ? list.engines.map((e) => ({ name: e.name, label: engineBaseLabel(e), paid: e.paid, failed: failed.has(e.name), current: e.name === engine }))
    : [];
  // The learned planner is a strategist engine of its own, listed whether or not a language-model provider is there.
  if (layer === "strategist") {
    const why = plannerUnavailable();
    rows.push({ name: PLANNER_ENGINE, label: PLANNER_LABEL, paid: false, failed: false, current: engine === PLANNER_ENGINE, ...(why ? { unavailable: why } : {}) });
  }
  const sameEngine = isEngineName(engine) ? t.seatsUsingEngine(layer, engine) : [seat];
  const off = layer === "strategist" ? NO_STRATEGIST : HEURISTIC_TACTICIAN;
  return {
    seat, seatLabel: seatLabel(seat), layer, engine,
    engineLabel: engine === off ? (layer === "strategist" ? "no strategist" : styleLabelOf(plays.style)) : (labels[engine] ?? engine),
    rows, sameEngine,
    balanced: layer === "strategist" ? "No strategist, the tactician plays alone" : styleLabelOf(plays.style),
    // A choice for every seat on the engine is the default whenever more than one uses it.
    scope: scope ?? (sameEngine.length > 1 ? "engine" : "seat"),
  };
}

/** The open offer, or null. */
export function offerViewOf(t: LocalTransport, seatLabel: (seat: string) => string, scope: OfferScope | null): OfferView | null {
  const o = t.engineOffer();
  if (!o) return null;
  const view = picker(t, o.seat, o.layer, seatLabel, scope);
  if (!view) return null;
  const labels = baseLabels();
  return {
    ...view,
    // The engine that failed, even when the table's own list no longer names it.
    engine: o.engine, engineLabel: labels[o.engine] ?? o.engine,
    sameEngine: o.sameEngine,
    scope: scope ?? (o.sameEngine.length > 1 ? "engine" : "seat"),
    reason: o.reason,
  };
}

/** The chooser opened from a bot's mat. */
export function chooserViewOf(t: LocalTransport, seat: string, layer: EngineLayer, seatLabel: (seat: string) => string, scope: OfferScope | null): ChooserView | null {
  const view = picker(t, seat, layer, seatLabel, scope);
  const plays = t.seatEngines()[seat];
  if (!view || !plays) return null;
  const labels = baseLabels();
  const name = (layerName: EngineLayer): string => {
    const e = plays.engines[layerName];
    return isEngineName(e) ? (labels[e] ?? e) : layerName === "strategist" ? "none" : styleLabelOf(plays.style);
  };
  return { ...view, strategistLabel: name("strategist"), tacticianLabel: name("tactician") };
}
