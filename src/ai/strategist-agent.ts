/**
 * THE STRATEGIST (openspec boty-2-liga, tasks 7.4, 7.5, 7.10, 7.11; design D11;
 * docs/ai-strategist-design.md).
 *
 * A language model that PLANS a round for one seat and leaves the many
 * decisions of the round to the TACTICIAN it wraps. It asks `decideAsync` at
 * every decision of its seat (`asyncAlways`, so also when there is one
 * option), and plans:
 *
 *  - at the first decision of each of its own turns;
 *  - again, at its next decision, after a trigger: one of its minions burned
 *    or sent to torpor, a seat ousted, a referendum another seat called, its
 *    pool falling below a threshold. Triggers are read from the masked event
 *    log since the last plan (`PlanWatch`), so an event that began and ended
 *    between two decisions still counts. At most `maxPlansPerRound` requests
 *    are made per round.
 *
 * The answer is the intent of `intent.ts`: validated (a field that fails is
 * dropped), checked against the abort signal and the game's epoch BEFORE it
 * is adopted, and handed to the tactician. Then the decision is the
 * tactician's. A failed plan means the tactician plays without an intent, and
 * the log says why.
 *
 * `decide` (the synchronous path batch runs use) delegates to the tactician
 * with whatever intent is in force, and never asks a model.
 *
 * `reset()` is what an undo, a restart and a load call: it cancels the
 * outstanding request, makes a late answer unadoptable, and clears the
 * intent, the counters and the event cursor, so the bot knows nothing of the
 * abandoned future.
 */

import type { Agent, PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { GameState } from "../engine/state.ts";
import type { BotLogEntry } from "./bot-log.ts";
import { catalogTexts } from "./direct-llm-agent.ts";
import { INTENT_SCHEMA, validateIntent, type Intent } from "./intent.ts";
import { turnOfState } from "./intent-tactician.ts";
import { TABLE_TRIES, type LlmChatRequest, type LlmChatResult, type LlmTransport } from "./llm-types.ts";
import { offsetProgress, type LayerLink } from "./table-link.ts";
import { LlmUsage } from "./llm-usage.ts";
import { PlanWatch, TRIGGER_TEXT, type PlanTrigger } from "./plan-events.ts";
import { buildPlanningInput, planningCardNames, planningEvents, planningPrompt, STRATEGIST_SYSTEM_PROMPT } from "./planning-input.ts";

/** The label the usage counters use for this bot. */
export const STRATEGIST_KIND = "strategist";

/** What a tactician must do to be planned for: take a round plan and drop it. */
export interface IntentAware {
  adopt(intent: Intent, masked?: GameState): void;
  clearIntent(): void;
}

export function isIntentAware(agent: unknown): agent is IntentAware {
  const a = agent as Partial<IntentAware> | null;
  return typeof a?.adopt === "function" && typeof a.clearIntent === "function";
}

export interface StrategistOptions {
  transport: LlmTransport;
  /** The engine that plans (a name the bridge knows). */
  engine: string;
  /** The agent that plays the decisions. */
  tactician: Agent;
  /** Where card texts come from; defaults to the catalogue. */
  cardTexts?: (names: string[]) => Promise<Record<string, string>>;
  usage?: LlmUsage;
  /** A pool below this, after being at or above it at the last plan, triggers a plan. Default 8. */
  poolThreshold?: number;
  /** The most planning requests in one round (from one of the seat's turns to the next). Default 3. */
  maxPlansPerRound?: number;
}

export const DEFAULT_POOL_THRESHOLD = 8;
export const DEFAULT_MAX_PLANS_PER_ROUND = 3;

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

/**
 * Does a reason name a card only this seat can see: one in its hand, or a face-down
 * vampire in its uncontrolled region? The table reads the reason, so it must not
 * (seen in the running app, 2026-12-14: "build Yewon Ong"). The log FILE keeps the
 * whole plan. A vampire is also known by one word of its name ("Horace").
 */
export function namesHiddenCard(reason: string, view: PlayerView): boolean {
  const me = view.seats.find((s) => s.id === view.you);
  if (!me) return false;
  const text = reason.toLowerCase();
  const names = Array.isArray(me.hand) ? me.hand.map((c) => c.name.toLowerCase()) : [];
  for (const u of me.uncontrolled) {
    if (!u.card) continue;
    const name = u.card.name.toLowerCase().replace(/\s*\([^)]*\)/g, "");
    names.push(name, ...name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4));
  }
  return names.some((n) => {
    for (let at = text.indexOf(n); n !== "" && at >= 0; at = text.indexOf(n, at + 1)) {
      const edge = (c: string | undefined): boolean => c === undefined || !/[\p{L}\p{N}]/u.test(c);
      if (edge(text[at - 1]) && edge(text[at + n.length])) return true;
    }
    return false;
  });
}

export class StrategistAgent implements Agent {
  readonly asyncAlways = true;
  /** The tactician that plays the decisions; swapped, never rebuilt, by `setTactician`. */
  tactician: Agent;
  readonly usage: LlmUsage;
  /** The intent in force, or null. */
  intent: Intent | null = null;
  /** Planning requests sent. */
  requests = 0;
  /** Plans that failed, so the tactician played without one. */
  fallbacks = 0;
  lastError = "";
  maxPromptTokens: number | null = null;
  /** The most recent plan, for the report and the tests. */
  lastPlan: { round: number; triggers: PlanTrigger[]; prompt: string } | null = null;

  private engineName: string;
  private readonly options: StrategistOptions;
  private readonly watch = new PlanWatch();
  private epoch = 0;
  private inflight: AbortController | null = null;
  private attemptedRound = 0;
  private plansThisRound = 0;
  private lastPlanEvent = 0;
  private lastPlanPool: number | null = null;
  private outbox: BotLogEntry[] = [];
  /** The table this strategist plans at, when a player is there to be asked; null for any other run. */
  private link: LayerLink | null = null;
  /** A plan that was cancelled before it came back (the table changed the engine, or asked again): the next decision plans it afresh. */
  private redo: { round: number; triggers: PlanTrigger[] } | null = null;

  constructor(options: StrategistOptions) {
    this.options = options;
    this.engineName = options.engine;
    this.tactician = options.tactician;
    this.usage = options.usage ?? new LlmUsage();
  }

  /** The engine that plans now. */
  get engine(): string {
    return this.engineName;
  }

  /** Plan with another engine from the next plan on; the tactician and the intent are untouched. */
  setEngine(engine: string): void {
    this.engineName = engine;
  }

  /**
   * Seat this strategist at a table with a player: its plans report their state, give up
   * after three failed tries, and a failure stops the game for the player's choice
   * (`LayerLink.failed`) instead of the tactician playing on without a plan.
   */
  setLink(link: LayerLink | null): void {
    this.link = link;
  }

  /** Hand the decisions to another tactician. The plan in force goes to it, so a swap in mid-round loses nothing. */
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

  /** Cancel the request in flight and make a late answer unadoptable. Nothing else is forgotten. */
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
    this.lastPlanEvent = 0;
    this.lastPlanPool = null;
    this.outbox = [];
    this.requests = 0;
    this.fallbacks = 0;
    this.lastError = "";
    this.lastPlan = null;
    this.redo = null;
    this.tactician.reset?.();
  }

  /** The synchronous path: the tactician with the intent in force. No model is asked. */
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    return this.tactician.decide(dp, options, view, masked);
  }

  async decideAsync(dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState): Promise<string> {
    if (masked) {
      let why = this.whyPlan(view, masked);
      // A plan the table cancelled is asked again, with the reasons it had and any new ones.
      if (this.redo) {
        why = { round: this.redo.round, triggers: [...new Set([...this.redo.triggers, ...(why?.triggers ?? [])])] };
        this.redo = null;
      }
      if (why) await this.plan(view, masked, signal, why);
    }
    // The plan is in force (or none is); the decision is the tactician's.
    if (this.tactician.decideAsync && options.length > 1) return this.tactician.decideAsync(dp, options, view, signal, masked);
    return this.tactician.decide(dp, options, view, masked);
  }

  /** Should this decision plan, and why? Reads the new events either way. */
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

  private async plan(view: PlayerView, masked: GameState, signal: AbortSignal, why: { round: number; triggers: PlanTrigger[] }): Promise<void> {
    const epoch = this.epoch;
    const me = view.you;
    const own = view.seats.find((s) => s.id === me);
    const before = { attemptedRound: this.attemptedRound, plansThisRound: this.plansThisRound, lastPlanPool: this.lastPlanPool };
    if (why.round !== this.attemptedRound) this.plansThisRound = 0;
    this.attemptedRound = why.round;
    this.plansThisRound++;
    this.lastPlanPool = own?.pool ?? null;
    // The plan of the last round is over, and a plan that fails leaves no intent behind.
    this.dropIntent();

    const controller = new AbortController();
    this.inflight = controller;
    const stop = AbortSignal.any([signal, controller.signal]);
    const gone = (): boolean => stop.aborted || epoch !== this.epoch;
    let result: LlmChatResult | null = null;
    let problem: string | null = null;
    try {
      const input = buildPlanningInput(view, masked, { events: planningEvents(masked, this.lastPlanEvent), replan: why.triggers.length > 0 ? why.triggers : null });
      let texts: Record<string, string> = {};
      try { texts = await (this.options.cardTexts ?? catalogTexts)(planningCardNames(input)); } catch { texts = {}; }
      if (gone()) throw abortError();
      const prompt = planningPrompt(input, texts);
      this.lastPlan = { round: why.round, triggers: why.triggers, prompt };
      const link = this.link;
      // Answers that were well formed and still no plan (a table only: the client counts its own failed tries).
      let unusable = 0;
      for (;;) {
        const request: LlmChatRequest = {
          role: "strategist", kind: STRATEGIST_KIND, engine: this.engineName,
          system: STRATEGIST_SYSTEM_PROMPT, prompt, schema: INTENT_SCHEMA,
          ...(link ? { maxTries: TABLE_TRIES - unusable } : {}),
        };
        link?.begin(this.engineName);
        this.requests++;
        const failedBefore = unusable;
        result = await this.options.transport(request, stop, link ? (p) => { if (!stop.aborted && epoch === this.epoch) link.progress(offsetProgress(p, failedBefore)); } : undefined);
        // A late answer is never adopted: the game moved on, or was rewound.
        if (gone()) throw abortError();
        this.usage.record(STRATEGIST_KIND, "strategist", result);
        if (!result.ok) {
          problem = result.message;
          // At a table a failure stops the game for the player's choice, and this call ends when it is re-asked.
          if (link && result.error !== "aborted") await link.failed(result.error, stop);
          break;
        }
        if (!link || validateIntent(result.value).intent) break;
        unusable++;
        if (unusable >= TABLE_TRIES) await link.failed("invalid_answer", stop);
        link.progress({ state: "failed", attempt: unusable, code: "invalid_answer" });
      }
    } catch (error) {
      if (gone()) {
        if (this.inflight === controller) this.inflight = null;
        // Cancelled by the table (the engine changed, or the decision is asked again), not by a rewind: plan it afresh.
        if (epoch === this.epoch) {
          this.attemptedRound = before.attemptedRound;
          this.plansThisRound = before.plansThisRound;
          this.lastPlanPool = before.lastPlanPool;
          this.redo = why;
        }
        throw error;
      }
      problem = "The plan could not be sent.";
    }
    if (this.inflight === controller) this.inflight = null;

    if (result && result.ok) {
      const checked = validateIntent(result.value);
      if (checked.intent) {
        this.adoptIntent(checked.intent, view, masked, why.round, why.triggers);
        this.lastPlanEvent = masked.eventLog.length;
        return;
      }
      problem = "The model gave no valid plan.";
    }
    this.fallbacks++;
    this.lastError = problem ?? "No plan.";
    this.usage.recordFallback(STRATEGIST_KIND, "strategist", result?.model ?? "");
    const what = why.triggers.length > 0 ? `to plan again (${why.triggers.map((t) => TRIGGER_TEXT[t]).join("; ")})` : "to plan the round";
    this.outbox.push({ kind: "notice", text: `${me}: the strategist could not make a plan ${what}: ${this.lastError} The tactician plays without a plan.` });
  }

  private adoptIntent(intent: Intent, view: PlayerView, masked: GameState, round: number, triggers: PlanTrigger[]): void {
    this.intent = intent;
    if (isIntentAware(this.tactician)) this.tactician.adopt(intent, masked);
    const me = view.you;
    if (intent.reason) this.outbox.push({ kind: "say", text: `${me} (strategist): ${namesHiddenCard(intent.reason, view) ? "has made a plan for the round." : intent.reason}` });
    this.outbox.push({ kind: "comment", text: `plan ${me} round ${round}${triggers.length ? ` replan=${triggers.join(",")}` : ""} ${JSON.stringify(intent)}` });
  }

  private dropIntent(): void {
    this.intent = null;
    if (isIntentAware(this.tactician)) this.tactician.clearIntent();
  }
}
