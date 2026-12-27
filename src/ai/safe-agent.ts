/**
 * THE SAFETY DECORATOR (docs/ai-safety-guards-design.md §2).
 *
 * `SafeAgent(inner)` makes every bot kind obey the one shared set of hard
 * rules in `safety.ts`, without the bot knowing:
 *
 *  1. guarded options are removed BEFORE the inner agent is asked, whenever
 *     an unguarded one exists;
 *  2. the id it returns is checked anyway (a model may name any id);
 *  3. a guarded answer is replaced by the best unguarded option by the
 *     heuristic's score, and a notice is queued for the game log.
 *
 * When EVERY option is guarded the inner agent is asked the full list and
 * its answer stands: a game must never stall on a guarded decision.
 *
 * It is TRANSPARENT. Everything a caller reads off a bot — its playstyle
 * (saved with a game), its Ollama telemetry, whether it wants an
 * asynchronous decision even for one option — is forwarded, and
 * `decideAsync` exists only when the inner agent has one. When nothing is
 * guarded the inner agent receives the very array it was offered, so a
 * wrapped bot draws the same random numbers as an unwrapped one.
 */

import type { Agent, PlayerView } from "../engine/agent.ts";
import type { GameState } from "../engine/state.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import { HeuristicAgent } from "./heuristic.ts";
import type { LlmUsage } from "./llm-usage.ts";
import type { BotLogEntry } from "./bot-log.ts";
import { guardedOptions, type GuardReason } from "./safety.ts";
import type { SeatEngines } from "./seat-engines.ts";

const REASON_TEXT: Record<GuardReason, string> = {
  "own-diablerie": "diablerising its own vampire",
  "own-burn-vote": "voting to burn its own minion",
  "self-oust": "a move that would oust its own seat",
  "own-oust-vote": "voting for a referendum that would oust its own seat",
};

interface Prepared {
  guarded: Map<string, GuardReason>;
  /** What the inner agent is asked: the unguarded options when there are
   *  any and something was removed, otherwise the very array it was given. */
  offered: LegalOption[];
}

export class SafeAgent implements Agent {
  private notices: string[] = [];
  private readonly scorer = new HeuristicAgent({ seed: 1 });

  constructor(readonly inner: Agent) {}

  /**
   * Read off the inner agent EVERY TIME it is asked, not once at construction:
   * a seat's bot may gain or lose its model layers while it plays (task 7.12c),
   * and a plain bot must stay on the transport's synchronous path.
   */
  get decideAsync():
    | ((dp: DecisionPoint, options: LegalOption[], view: PlayerView, signal: AbortSignal, masked?: GameState) => Promise<string>)
    | undefined {
    const inner = this.inner;
    if (!inner.decideAsync) return undefined;
    return async (dp, options, view, signal, masked) => {
      const prep = this.prepare(dp, options, view);
      const id = await inner.decideAsync!(dp, prep.offered, view, signal, masked);
      // An answer that arrives after the game moved on is not ours to fix.
      if (signal.aborted) return id;
      return this.check(id, dp, options, view, prep);
    };
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    const prep = this.prepare(dp, options, view);
    return this.check(this.inner.decide(dp, prep.offered, view, masked), dp, options, view, prep);
  }

  /** One option is never replaced (every option guarded, or none), so this layer adds no state: as pure as the bot inside. */
  get singleOptionPure(): boolean {
    return this.inner.singleOptionPure === true;
  }

  private prepare(dp: DecisionPoint, options: LegalOption[], view: PlayerView): Prepared {
    const guarded = guardedOptions(dp, options, view);
    if (guarded.size === 0 || guarded.size === options.length) return { guarded, offered: options };
    return { guarded, offered: options.filter((o) => !guarded.has(o.id)) };
  }

  private check(id: string, dp: DecisionPoint, options: LegalOption[], view: PlayerView, prep: Prepared): string {
    const reason = prep.guarded.get(id);
    // Not guarded, not an offered id (the caller validates those), or a
    // forced choice where every option is guarded: the answer stands.
    if (reason === undefined || prep.guarded.size === options.length) return id;
    let best: LegalOption | null = null;
    let bestScore = -Infinity;
    for (const o of options) {
      if (prep.guarded.has(o.id)) continue;
      const score = this.scorer.score(o, dp, view);
      if (score > bestScore) {
        best = o;
        bestScore = score;
      }
    }
    const chosen = options.find((o) => o.id === id);
    this.notices.push(
      `${view.you}: the safety layer replaced "${chosen?.label ?? id}" (${REASON_TEXT[reason]}) with "${best!.label}".`,
    );
    return best!.id;
  }

  /** Notices queued since the last call; the transport writes them to the game log. */
  drainNotices(): string[] {
    const out = this.notices;
    this.notices = [];
    return out;
  }

  reset(): void {
    this.notices = [];
    this.inner.reset?.();
  }

  // Everything a caller reads off a bot, forwarded rather than copied, so a
  // wrapped bot reports exactly what the bare one would (and `undefined`
  // for a bot that has no such thing).
  get playstyle(): unknown {
    return (this.inner as { playstyle?: unknown }).playstyle;
  }
  set playstyle(value: unknown) {
    (this.inner as { playstyle?: unknown }).playstyle = value;
  }
  get requests(): number | undefined {
    return (this.inner as { requests?: number }).requests;
  }
  get fallbacks(): number | undefined {
    return (this.inner as { fallbacks?: number }).fallbacks;
  }
  get lastError(): string | undefined {
    return (this.inner as { lastError?: string }).lastError;
  }
  get maxPromptTokens(): number | null | undefined {
    return (this.inner as { maxPromptTokens?: number | null }).maxPromptTokens;
  }
  /** A language-model bot's usage counters (src/ai/llm-usage.ts), or undefined for any other. */
  get usage(): LlmUsage | undefined {
    return (this.inner as { usage?: LlmUsage }).usage;
  }
  get asyncAlways(): boolean {
    return this.inner.asyncAlways === true;
  }
  /** What the inner bot queued for the game log, or undefined for a bot that queues nothing. */
  get drainBotLog(): (() => BotLogEntry[]) | undefined {
    const inner = this.inner as { drainBotLog?: () => BotLogEntry[] };
    return typeof inner.drainBotLog === "function" ? () => inner.drainBotLog!() : undefined;
  }
  /** The engines a seat's bot plays with now (src/ai/seat-bot.ts), or undefined for a bot that has none. */
  get engines(): SeatEngines | undefined {
    return (this.inner as { engines?: SeatEngines }).engines;
  }
}

/** Wrap a bot in the safety layer; an agent already wrapped is returned as is. */
export function safe<T extends Agent>(agent: T): SafeAgent {
  return agent instanceof SafeAgent ? agent : new SafeAgent(agent);
}

/** Notices a bot queued, or none for a bot that queues none. */
export function drainSafetyNotices(agent: unknown): string[] {
  const drain = (agent as { drainNotices?: () => string[] } | null)?.drainNotices;
  return typeof drain === "function" ? drain.call(agent) : [];
}
