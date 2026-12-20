/**
 * ONE BOT SEAT WITH TWO LAYERS (openspec boty-2-liga, tasks 7.12 and 7.12c;
 * docs/ai-strategist-design.md).
 *
 *   strategist  none | an engine   plans a round (`StrategistAgent`)
 *   tactician   heuristic | engine plays the decisions: the seat's playstyle
 *                                  (`IntentTactician`), or a model asked at
 *                                  every choice (`DirectLlmAgent`)
 *
 * The engine of each layer lives in ONE place, with a setter, so the table can
 * swap one layer of a running bot without rebuilding the other: `setStrategist`
 * and `setTactician` touch only their own layer (the tactician's memory and
 * the strategist's plan survive a swap of the other). `engines` says what the
 * seat uses now.
 *
 * `botAgentFor` builds this class only for a seat that uses a model. A plain
 * seat (no strategist, heuristic tactician) is today's bare bot, unchanged.
 *
 * Always used behind `SafeAgent`.
 */

import type { Agent, PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { GameState } from "../engine/state.ts";
import type { BotLogEntry } from "./bot-log.ts";
import { DirectLlmAgent } from "./direct-llm-agent.ts";
import type { Weights } from "./heuristic.ts";
import { IntentTactician } from "./intent-tactician.ts";
import type { LlmTransport } from "./llm-types.ts";
import { LlmUsage } from "./llm-usage.ts";
import type { Playstyle } from "./playstyles.ts";
import { HEURISTIC_TACTICIAN, NO_STRATEGIST, isEngineName, type SeatEngines } from "./seat-engines.ts";
import { StrategistAgent } from "./strategist-agent.ts";
import { PlannerStrategist, type PlannerHost } from "./value/planner-strategist.ts";
import type { SeatTable } from "./table-link.ts";

export interface SeatBotOptions {
  seat: string;
  seed: number;
  style: Playstyle;
  /** Weights of the style, for a heuristic tactician. A style that is no weight set (neural, Ollama) plays Balanced under a strategist. */
  weights?: Partial<Weights>;
  /** The style's own agent for a style that is no weight set, used while no strategist plans. */
  styleAgent?: Agent;
  engines: SeatEngines;
  transport: LlmTransport;
  cardTexts?: (names: string[]) => Promise<Record<string, string>>;
  usage?: LlmUsage;
  poolThreshold?: number;
  maxPlansPerRound?: number;
  /**
   * The learned planner (openspec siec-wartosci): the host that plans for a seat whose strategist is
   * `planner`, or null while no valid value model is present. Asked at each build, so a model that
   * arrives later is used by the next seat built.
   */
  plannerHost?: () => PlannerHost | null;
}

/** The strategist engine that is the learned planner, not a language model. */
export const PLANNER_ENGINE = "planner";

export class SeatBot implements Agent {
  playstyle: Playstyle;
  readonly usage: LlmUsage;
  private current: SeatEngines;
  private readonly heuristic: IntentTactician;
  private direct: DirectLlmAgent | null = null;
  private strategist: StrategistAgent | PlannerStrategist | null = null;
  /** Notices the seat itself has to say (a planner that could not be built), drained with the layers' logs. */
  private notices: BotLogEntry[] = [];
  /** The table this bot plays at, when a player is there to be asked; null in a trial. */
  private table: SeatTable | null = null;

  constructor(private readonly options: SeatBotOptions) {
    this.playstyle = options.style;
    this.usage = options.usage ?? new LlmUsage();
    this.heuristic = new IntentTactician({ seed: options.seed, weights: options.weights ?? {} });
    this.current = { strategist: NO_STRATEGIST, tactician: HEURISTIC_TACTICIAN };
    this.setTactician(options.engines.tactician);
    this.setStrategist(options.engines.strategist);
  }

  /** What each layer uses now. */
  get engines(): SeatEngines {
    return { ...this.current };
  }

  /**
   * Seat this bot at a table with a player (or take it away from one with null). A
   * layer then reports what its request is doing, gives up after three failed tries,
   * and a failure stops the game for the player's choice. Layers built later get it too.
   */
  attachTable(table: SeatTable | null): void {
    this.table = table;
    this.strategist?.setLink(table ? table.layer("strategist") : null);
    this.direct?.setLink(table ? table.layer("tactician") : null);
  }

  /** The agent that plays the decisions now, or would play them under a strategist. */
  private tacticianFor(planned: boolean): Agent {
    if (this.direct) return this.direct;
    // A style that is no weight set plays itself until a strategist plans; then Balanced carries the plan.
    if (this.options.styleAgent && !planned) return this.options.styleAgent;
    return this.heuristic;
  }

  private get tactician(): Agent {
    return this.tacticianFor(this.strategist !== null);
  }

  /** Change the tactician's engine. The strategist, its plan and its counters are untouched. */
  setTactician(name: SeatEngines["tactician"]): void {
    // The planner is a strategist only: as a tactician it would ask a language model that does not exist.
    if (name === PLANNER_ENGINE) name = HEURISTIC_TACTICIAN;
    if (isEngineName(name)) {
      if (this.direct) this.direct.setEngine(name);
      else this.direct = new DirectLlmAgent({
        transport: this.options.transport, engine: name, seed: this.options.seed, seat: this.options.seat, usage: this.usage,
        ...(this.options.cardTexts ? { cardTexts: this.options.cardTexts } : {}),
        // A seat in a game keeps its backups: a score does not have to belong to one model here.
        noBackup: false,
      });
      this.direct.setLink(this.table ? this.table.layer("tactician") : null);
      this.current = { ...this.current, tactician: name };
    } else {
      this.direct = null;
      this.current = { ...this.current, tactician: HEURISTIC_TACTICIAN };
    }
    this.strategist?.setTactician(this.tacticianFor(true));
  }

  /** Change the strategist's engine, or turn it off. The tactician and its memory are untouched. */
  setStrategist(name: SeatEngines["strategist"]): void {
    if (name === PLANNER_ENGINE) {
      this.setPlanner();
      return;
    }
    if (isEngineName(name)) {
      // From a planner to a language model: the planner goes, the model's strategist is built afresh.
      if (this.strategist instanceof PlannerStrategist) {
        this.strategist.cancel();
        this.strategist = null;
      }
      if (this.strategist) (this.strategist as StrategistAgent).setEngine(name);
      else this.strategist = new StrategistAgent({
        transport: this.options.transport, engine: name, tactician: this.tacticianFor(true), usage: this.usage,
        ...(this.options.cardTexts ? { cardTexts: this.options.cardTexts } : {}),
        ...(this.options.poolThreshold !== undefined ? { poolThreshold: this.options.poolThreshold } : {}),
        ...(this.options.maxPlansPerRound !== undefined ? { maxPlansPerRound: this.options.maxPlansPerRound } : {}),
      });
      this.strategist?.setLink(this.table ? this.table.layer("strategist") : null);
      this.current = { ...this.current, strategist: name };
    } else {
      // Cancel a plan in flight and drop the plan: the tactician goes on alone.
      this.strategist?.cancel();
      this.strategist = null;
      this.current = { ...this.current, strategist: NO_STRATEGIST };
      this.heuristic.clearIntent();
      this.direct?.clearIntent();
    }
  }

  /**
   * Seat the learned planner as the strategist. With no valid model the seat keeps the CHOICE (a save
   * remembers it) but plays as its tactician alone, and the log says so: a planner never stops a game.
   */
  private setPlanner(): void {
    this.strategist?.cancel();
    this.strategist = null;
    const host = this.options.plannerHost?.() ?? null;
    if (host) {
      this.strategist = new PlannerStrategist({
        host, tactician: this.tacticianFor(true), seed: this.options.seed,
        ...(this.options.poolThreshold !== undefined ? { poolThreshold: this.options.poolThreshold } : {}),
        ...(this.options.maxPlansPerRound !== undefined ? { maxPlansPerRound: this.options.maxPlansPerRound } : {}),
      });
    } else {
      this.heuristic.clearIntent();
      this.direct?.clearIntent();
      this.notices.push({ kind: "notice", text: `${this.options.seat}: the planner is not available (no trained value model), so this seat plays as its tactician alone.` });
    }
    this.current = { ...this.current, strategist: PLANNER_ENGINE };
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    return (this.strategist ?? this.tactician).decide(dp, options, view, masked);
  }

  /** Defined only while a model layer is on, so a plain seat stays on the transport's synchronous path. */
  get decideAsync(): ((dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState) => Promise<string>) | undefined {
    const layer = this.strategist ?? this.tactician;
    return layer.decideAsync ? layer.decideAsync.bind(layer) : undefined;
  }

  get asyncAlways(): boolean {
    return (this.strategist ?? this.tactician).asyncAlways === true;
  }

  /** Lines for the game log from the model layers; absent while none is on. */
  get drainBotLog(): (() => BotLogEntry[]) | undefined {
    if (!this.strategist && !this.direct && this.notices.length === 0) return undefined;
    return () => {
      const own = this.notices;
      this.notices = [];
      return [...own, ...(this.strategist?.drainBotLog() ?? []), ...(this.direct?.drainBotLog() ?? [])];
    };
  }

  /** Forget the game as it was: every layer, and every request in flight. */
  reset(): void {
    this.strategist?.reset();
    this.direct?.reset();
    this.heuristic.reset();
    this.options.styleAgent?.reset?.();
  }

  // Telemetry the table and the reports read off any bot.
  get requests(): number {
    return (this.strategist?.requests ?? 0) + (this.direct?.requests ?? 0);
  }
  get fallbacks(): number {
    return (this.strategist?.fallbacks ?? 0) + (this.direct?.fallbacks ?? 0);
  }
  get lastError(): string {
    return this.strategist?.lastError || this.direct?.lastError || "";
  }
  get maxPromptTokens(): number | null {
    return (this.options.styleAgent as { maxPromptTokens?: number | null } | undefined)?.maxPromptTokens ?? null;
  }
  /** The plan in force, for the report and the tests. */
  get intent() {
    return this.strategist?.intent ?? null;
  }
}

/** The seat bot inside a (safety-wrapped) agent, or null for a plain bot. */
export function seatBotOf(agent: unknown): SeatBot | null {
  const inner = (agent as { inner?: unknown } | null)?.inner ?? agent;
  return inner instanceof SeatBot ? inner : null;
}
