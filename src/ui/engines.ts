/**
 * WHICH ENGINES THIS TABLE CAN USE (openspec boty-2-liga, tasks 7.12, 7.12c).
 *
 * The local bridge says which engines are configured (`llmBridgeStatus`). The
 * answer is asked for ONCE, without blocking anything, and remembered here, so
 * the new-game screen, a load and the lobby's start all read the same list.
 * Bots run on the host (the guest's browser never builds an agent), so only the
 * host's list matters.
 *
 * Nothing here holds a key or an address: the bridge never sends either.
 */

import { botAgentFor, type BotAgentOptions } from "./botagent.ts";
import { llmBridgeAvailable, llmBridgeStatus } from "../ai/llm-browser-transport.ts";
import type { LlmEngineInfo } from "../ai/llm-types.ts";
import { cleanSeatEngines, isEngineName, NO_ENGINES, type SeatEngines } from "../ai/seat-engines.ts";
import type { EngineDirectory } from "./engine-desk.ts";
import { botSeats, type TableConfig } from "./newgame.ts";
import { botEnginesFor, type UiSettings } from "./settings.ts";
import { PLANNER_ENGINE, PLANNER_LABEL, refreshPlanner, refreshSearchModel } from "./planner-engine.ts";
import type { LocalTransport } from "./transport.ts";

export type EngineList =
  | { state: "loading" }
  | { state: "ready"; engines: LlmEngineInfo[] }
  /** `why` is one sentence of ours for the screen. */
  | { state: "none"; why: string };

let list: EngineList = { state: "loading" };
let asked: Promise<EngineList> | null = null;

export const NO_BRIDGE_TEXT = "Language-model bots need the local game server (Play VTES.bat), which this build does not have.";
export const NOT_CONFIGURED_TEXT = "No language-model provider is configured. Set one up in .env.local on the computer that hosts the game.";
export const NOT_ANSWERING_TEXT = "The local game server did not answer, so no language-model engine can be offered.";

/** The engines as last read; `loading` until the first answer. */
export function engineList(): EngineList {
  return list;
}

/** Ask the bridge once (again with `force`). Never throws; never blocks the caller beyond its own await. */
export function refreshEngines(force = false): Promise<EngineList> {
  // The local planner's model is looked for with the same question, and awaited with it.
  const planner = Promise.all([refreshPlanner(force), refreshSearchModel(force)]);
  return askBridge(force).then(async (l) => {
    await planner;
    return l;
  });
}

function askBridge(force: boolean): Promise<EngineList> {
  if (asked && !force) return asked;
  if (!llmBridgeAvailable()) {
    list = { state: "none", why: NO_BRIDGE_TEXT };
    asked = Promise.resolve(list);
    return asked;
  }
  asked = llmBridgeStatus().then((status): EngineList => {
    if (!status) return { state: "none", why: NOT_ANSWERING_TEXT };
    const engines = status.engines.filter((e) => e.name === "default" || isEngineName(e.name));
    return engines.length > 0 && status.configured ? { state: "ready", engines } : { state: "none", why: NOT_CONFIGURED_TEXT };
  }).then((result) => (list = result));
  return asked;
}

/** For tests: set the list directly. */
export function setEngineList(next: EngineList): void {
  list = next;
  asked = Promise.resolve(next);
}

/** A model's name without its vendor prefix: `nvidia/nemotron-3-ultra` is `nemotron-3-ultra`. */
export function shortModel(model: string): string {
  const last = model.split("/").pop() ?? model;
  return last === "" ? model : last;
}

/** How an engine is called on screen: its label, or for `default` with only "default" for a label, its model's short name. */
export function engineLabel(e: LlmEngineInfo): string {
  const base = engineBaseLabel(e);
  return e.paid ? `${base} (paid)` : base;
}

/** The same without the paid mark, for the status line and the offer, which show the mark on its own. */
export function engineBaseLabel(e: LlmEngineInfo): string {
  return e.name === "default" && (e.label === "default" || e.label === "") ? shortModel(e.model) : e.label || e.name;
}

/** name -> on-screen label, for what is known now. */
export function engineLabels(): Record<string, string> {
  const out: Record<string, string> = {};
  if (list.state === "ready") for (const e of list.engines) out[e.name] = engineLabel(e);
  out[PLANNER_ENGINE] = PLANNER_LABEL;
  return out;
}

/** The engine names a bot may be built with right now, or null while there is no list. */
export function availableEngineNames(): string[] | null {
  return list.state === "ready" ? list.engines.map((e) => e.name) : null;
}

/**
 * What the table knows of this machine's engines, for the offer: is one configured here
 * (null while the list is still being read), and what do the screens call it.
 */
export function engineDirectory(): EngineDirectory {
  return {
    // The planner is local: it is never "missing"; a seat that wants it without a model plays as its tactician and says so.
    available: (name) => name === PLANNER_ENGINE ? true : (list.state === "ready" ? list.engines.some((e) => e.name === name) : list.state === "none" ? false : null),
    label: (name) => name === PLANNER_ENGINE ? PLANNER_LABEL : (engineLabels()[name] ?? name),
  };
}

/**
 * What the bot at `seat` of a new table plays with: the choice made on the
 * new-game screen, else what Settings remembers for that bot (by its place
 * among the bots, like the names), else the plain bot.
 */
export function seatEnginesOf(table: TableConfig, seat: string, settings: UiSettings): SeatEngines {
  const config = table.seats.find((s) => s.name.trim() === seat);
  if (config?.engines) return cleanSeatEngines(config.engines);
  const ordinal = botSeats(table).indexOf(seat) + 1;
  return ordinal > 0 ? botEnginesFor(settings, ordinal) : { ...NO_ENGINES };
}

/**
 * Seat a bot with the engines it wants. An engine this machine does not have
 * is NOT dropped: the bot keeps it, and the table offers another engine before
 * that bot's first decision (`EngineDesk.holdForMissingEngine`), so the player
 * chooses and the game never quietly plays something else.
 */
export function seatBot(transport: LocalTransport, seat: string, opts: BotAgentOptions, wanted: SeatEngines): void {
  transport.setEngineDirectory(engineDirectory());
  transport.setAgent(seat, botAgentFor(seat, { ...opts, engines: wanted }));
}
