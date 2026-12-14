/**
 * THE ENGINE DESK (openspec boty-2-liga, tasks 7.12a, 7.12b, 7.12c; design D19;
 * specs/bot-engine-panel; docs/ai-strategist-design.md §9).
 *
 * `LocalTransport` holds the pending decision, so the desk lives beside it and
 * does four things for the bots seated at ITS table (the host's; a guest never
 * has one):
 *
 *  1. STATUS. While a model decides, what the panel shows: the seat, the engine,
 *     the state (thinking, waiting for a slot, a busy provider, try N), and since
 *     when. Fed by the bots' requests through a `SeatTable`; it holds states and
 *     error CODES only, never an option, a card, provider text or a key.
 *  2. THE OFFER. A request that failed for good (three failed tries in a row, or
 *     one failure a repeat cannot mend) STOPS the game at that decision. The
 *     player answers: try again, another engine, or Balanced, for this seat or
 *     every bot seat on the same engine. The game never changes an engine by
 *     itself and waits without a limit.
 *  3. CHANGES. The same choice at any time, for either layer. Every change goes
 *     into the game log with the seat, the layer and the old and new engine.
 *  4. THE MISSING ENGINE. A seat that names an engine this machine no longer has
 *     (a loaded game) brings the offer before its first decision, with no request.
 *
 * An answer is always carried out the same way: set the layers, then ask the
 * SAME decision again (`host.reask`), which cancels any request in flight, so
 * a late answer of the old one changes nothing.
 *
 * No DOM, no network.
 */

import type { Agent } from "../engine/agent.ts";
import { PLAYSTYLE_LABELS, isPlaystyle } from "../ai/playstyles.ts";
import { offerReason, UNMENDABLE, type BotStatus, type EngineLayer } from "../ai/bot-status.ts";
import type { LlmErrorCode, LlmProgress } from "../ai/llm-types.ts";
import { HEURISTIC_TACTICIAN, NO_STRATEGIST, isEngineName, isPlainBot, type SeatEngines } from "../ai/seat-engines.ts";
import type { SeatTable } from "../ai/table-link.ts";
import { enginesOf, playstyleOf, seatBotOf } from "./botagent.ts";

/** What the table needs to know about the engines this machine has. */
export interface EngineDirectory {
  /** Is this engine configured here? null while that is not known (no list yet). */
  available(name: string): boolean | null;
  /** How the screens call it. */
  label(name: string): string;
}

export type OfferScope = "seat" | "engine";

/** The player's answer to an offer. `again` asks the same engine the same decision with a new count. */
export type OfferChoice =
  | { kind: "again" }
  | { kind: "engine"; engine: string; scope: OfferScope }
  | { kind: "balanced"; scope: OfferScope };

/** An open offer: the game is stopped at this seat's decision until the player chooses. */
export interface EngineOffer {
  id: number;
  seat: string;
  layer: EngineLayer;
  /** The engine that failed. */
  engine: string;
  code: LlmErrorCode;
  /** Our sentence for why, never the provider's. */
  reason: string;
  /** The bot seats whose same layer uses the same engine, this one included, in table order. */
  sameEngine: string[];
}

/** What the desk asks of the transport that owns it. */
export interface DeskHost {
  agent(seat: string): Agent | undefined;
  /** Seat an agent WITHOUT restarting the game's stepping (the desk re-asks itself). */
  install(seat: string, agent: Agent): void;
  /** The bot seats, in table order. */
  botSeats(): string[];
  /** A bot for a plain seat that is being given a model, or null. */
  build(seat: string, engines: SeatEngines): Agent | null;
  /** Cancel the decision in flight and ask it again. */
  reask(): void;
  /** The seat whose decision is waiting for a bot, or null. */
  pendingSeat(): string | null;
  /** Say it in the game log and on the table. */
  note(text: string): void;
  emit(): void;
}

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

export class EngineDesk {
  private directory: EngineDirectory | null = null;
  private current: BotStatus | null = null;
  private open: EngineOffer | null = null;
  private readonly failed = new Set<string>();
  private readonly tables = new Map<string, SeatTable>();
  private nextOffer = 1;

  constructor(private readonly host: DeskHost, private readonly now: () => number = () => Date.now()) {}

  setDirectory(directory: EngineDirectory | null): void {
    this.directory = directory;
  }

  status(): BotStatus | null {
    return this.current ? { ...this.current } : null;
  }

  offer(): EngineOffer | null {
    return this.open ? { ...this.open, sameEngine: [...this.open.sameEngine] } : null;
  }

  offerOpen(): boolean {
    return this.open !== null;
  }

  /** Engines that failed earlier in this game (marked in the list). */
  failedEngines(): string[] {
    return [...this.failed];
  }

  private label(name: string): string {
    return this.directory?.label(name) ?? name;
  }

  private styleLabel(seat: string): string {
    const style = playstyleOf(this.host.agent(seat));
    return isPlaystyle(style) && style !== "balanced" ? PLAYSTYLE_LABELS[style] : "Balanced";
  }

  /** A layer's engine in the words of the log and the offer. */
  private describe(seat: string, layer: EngineLayer, name: string): string {
    if (name === NO_STRATEGIST) return "no strategist";
    if (name === HEURISTIC_TACTICIAN) return this.styleLabel(seat);
    const label = this.label(name);
    return label === name ? name : `${label} (${name})`;
  }

  // ---- the bots' side -----------------------------------------------------

  /** Seat the bot at this table: its layers report here and hand over their failures. */
  attach(seat: string, agent: Agent | null | undefined): void {
    const bot = seatBotOf(agent);
    bot?.attachTable(this.tableFor(seat));
  }

  tableFor(seat: string): SeatTable {
    let table = this.tables.get(seat);
    if (!table) {
      table = {
        layer: (layer) => ({
          begin: (engine) => this.begin(seat, layer, engine),
          progress: (progress) => this.progress(seat, progress),
          failed: (code, signal) => this.raise(seat, layer, code, signal),
        }),
      };
      this.tables.set(seat, table);
    }
    return table;
  }

  // ---- status -------------------------------------------------------------

  /** The table begins waiting for this seat's decision. A seat that asks no model shows no status. */
  startDecision(seat: string): void {
    const bot = seatBotOf(this.host.agent(seat));
    const e = bot?.engines;
    this.current = e && !isPlainBot(e)
      ? { seat, layer: null, engine: null, state: "thinking", attempt: 1, code: null, since: this.now() }
      : null;
  }

  endDecision(): void {
    this.current = null;
  }

  private begin(seat: string, layer: EngineLayer, engine: string): void {
    const s = this.current;
    if (!s || s.seat !== seat) return;
    if (s.layer !== layer || s.engine !== engine) {
      this.current = { ...s, layer, engine, state: "thinking", attempt: 1, code: null };
      this.host.emit();
    }
  }

  private progress(seat: string, p: LlmProgress): void {
    const s = this.current;
    if (!s || s.seat !== seat) return;
    let next: BotStatus;
    switch (p.state) {
      case "slot": next = { ...s, state: "slot" }; break;
      case "busy": next = { ...s, state: "busy", attempt: p.attempt }; break;
      case "sent": next = { ...s, state: p.attempt > 1 ? "retry" : "thinking", attempt: p.attempt }; break;
      default: next = { ...s, state: "retry", attempt: p.attempt + 1, code: p.code };
    }
    this.current = next;
    this.host.emit();
  }

  // ---- the offer ----------------------------------------------------------

  /** A request failed for good: stop here and wait. Resolves never; rejects when the table asks the decision again. */
  private raise(seat: string, layer: EngineLayer, code: LlmErrorCode, signal: AbortSignal): Promise<never> {
    if (signal.aborted) return Promise.reject(abortError());
    const bot = seatBotOf(this.host.agent(seat));
    const engine = bot?.engines[layer];
    if (bot && isEngineName(engine)) this.openOffer(seat, layer, engine, code);
    return new Promise<never>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(abortError()), { once: true });
    });
  }

  private openOffer(seat: string, layer: EngineLayer, engine: string, code: LlmErrorCode): void {
    this.failed.add(engine);
    const sameEngine = this.host.botSeats().filter((s) => seatBotOf(this.host.agent(s))?.engines[layer] === engine);
    this.open = { id: this.nextOffer++, seat, layer, engine, code, reason: offerReason(code), sameEngine: sameEngine.includes(seat) ? sameEngine : [seat, ...sameEngine] };
    this.current = null;
    // Said once, here: the log and the table's notices. The panel carries the choice itself.
    this.host.note(`${seat}: the ${layer}'s engine ${this.describe(seat, layer, engine)} failed (${offerReason(code)}). The game waits for a choice.`);
  }

  /**
   * Before a bot's decision: does a layer name an engine this machine no longer has?
   * If so the offer is raised now, with no request, and true is returned.
   */
  holdForMissingEngine(seat: string): boolean {
    const bot = seatBotOf(this.host.agent(seat));
    if (!bot || !this.directory) return false;
    for (const layer of ["strategist", "tactician"] as const) {
      const name = bot.engines[layer];
      if (isEngineName(name) && this.directory.available(name) === false) {
        this.openOffer(seat, layer, name, "unknown_engine");
        return true;
      }
    }
    return false;
  }

  /** Close an open offer and forget the status: an undo, a restart or a load. The chosen engines stay. */
  closeOffer(): void {
    this.open = null;
    this.current = null;
  }

  /** A new game (a restart or a load): the engines that failed in the old one are not marked in this one. */
  newGame(): void {
    this.closeOffer();
    this.failed.clear();
  }

  /** The player's answer to the open offer. */
  answer(choice: OfferChoice): void {
    const offer = this.open;
    if (!offer) return;
    this.open = null;
    if (choice.kind === "engine") this.applyScope(offer.seat, offer.layer, offer.engine, choice.engine, choice.scope, offer.sameEngine);
    else if (choice.kind === "balanced") this.applyScope(offer.seat, offer.layer, offer.engine, offer.layer === "strategist" ? NO_STRATEGIST : HEURISTIC_TACTICIAN, choice.scope, offer.sameEngine);
    this.host.reask();
  }

  // ---- changing an engine at any time ------------------------------------

  /** The bot seats whose `layer` uses `engine`, in table order. */
  seatsUsing(layer: EngineLayer, engine: string): string[] {
    return this.host.botSeats().filter((s) => seatBotOf(this.host.agent(s))?.engines[layer] === engine);
  }

  /**
   * Give a seat (or every bot seat on its engine) another engine for one layer, from the next
   * decision, or at once when that bot is waiting for a model. `to` is an engine name or the
   * layer's "off" word (`none` / `heuristic`).
   */
  change(seat: string, layer: EngineLayer, to: string, scope: OfferScope = "seat"): void {
    const before = this.host.agent(seat) ? enginesOf(this.host.agent(seat))[layer] : null;
    if (before === null) return;
    const offer = this.open;
    // "Every seat on this engine" means a real engine, not every seat that has no strategist.
    const targets = this.applyScope(seat, layer, before, to, isEngineName(before) ? scope : "seat", this.seatsUsing(layer, before));
    if (targets.length === 0) return;
    const waiting = this.host.pendingSeat();
    if (offer && targets.includes(offer.seat) && layer === offer.layer) {
      // The player has answered the offer by another route.
      this.open = null;
      this.host.reask();
    } else if (!offer && waiting !== null && targets.includes(waiting) && (this.current === null || this.current.layer === null || this.current.layer === layer)) {
      this.host.reask();
    } else this.host.emit();
  }

  /** Apply the change to the seat or to every seat on `from`; the seats whose engine changed. */
  private applyScope(seat: string, layer: EngineLayer, from: string, to: string, scope: OfferScope, same: string[]): string[] {
    const seats = scope === "engine" ? same.filter((s) => enginesOf(this.host.agent(s))[layer] === from) : [seat];
    const changed: string[] = [];
    for (const s of seats.includes(seat) ? seats : [seat, ...seats]) if (this.setLayer(s, layer, to)) changed.push(s);
    return changed;
  }

  /** Set one layer of one seat; true when it changed. Writes the change into the log. */
  private setLayer(seat: string, layer: EngineLayer, to: string): boolean {
    const agent = this.host.agent(seat);
    if (!agent) return false;
    const old = enginesOf(agent);
    const off = layer === "strategist" ? NO_STRATEGIST : HEURISTIC_TACTICIAN;
    const next = isEngineName(to) ? to : off;
    if (old[layer] === next) return false;
    const bot = seatBotOf(agent);
    if (bot) {
      if (layer === "strategist") bot.setStrategist(next); else bot.setTactician(next);
    } else {
      // A plain bot being given a model: a layered bot takes its place, with its playstyle.
      const built = this.host.build(seat, { ...old, [layer]: next });
      if (!built) return false;
      this.host.install(seat, built);
      this.attach(seat, built);
    }
    this.host.note(`${seat}: the ${layer}'s engine changed from ${this.describe(seat, layer, old[layer])} to ${this.describe(seat, layer, next)}.`);
    return true;
  }
}
