/**
 * THE ONE PLACE A BOT IS BUILT (docs/ai-playstyles-design.md §6).
 *
 * `new HeuristicAgent({ seed: seatSeed(seat) })` appeared in **five**
 * places before this — three in `loop.ts`, two in `shell.ts` — each
 * spelling out the same thing. Adding a two-branch playstyle rule to
 * five copies is five chances to drift, which is the lesson this project
 * has paid for more than once; so the rule lives here and the five sites
 * call it.
 *
 * The seed is unchanged and still comes from the seat id: a playstyle
 * changes WEIGHTS, never the RNG. Two agents with the same seed and the
 * same style make identical choices, and switching style must not change
 * how many numbers are drawn — a style that perturbed the stream would
 * make a replay a lie (architecture principle 2).
 */

// First, so the engine package is whole before the strategist's modules (which read it) are entered: they sit in an import cycle with it.
import "../engine/index.ts";
import type { Agent } from "../engine/agent.ts";
import { HeuristicAgent } from "../ai/heuristic.ts";
import { OllamaAgent } from "../ai/ollama-agent.ts";
import { MlAgent } from "../ai/ml-agent.ts";
import { SafeAgent } from "../ai/safe-agent.ts";
import { browserLlmTransport } from "../ai/llm-browser-transport.ts";
import type { LlmTransport } from "../ai/llm-types.ts";
import { SeatBot, seatBotOf } from "../ai/seat-bot.ts";
import { NO_ENGINES, isPlainBot, type SeatEngines } from "../ai/seat-engines.ts";
import { PLAYSTYLES, isPlaystyle, type Playstyle } from "../ai/playstyles.ts";
import deckPlaystyles from "../../config/deck-playstyles.json" with { type: "json" };
import registry from "../cards/registry.json";
import type { CardRegistry } from "../cards/types.ts";
import type { DeckSource } from "./newgame.ts";
import { learnedModelSource, plannerHost } from "./planner-engine.ts";
import { SearchAgent } from "../ai/search.ts";
import { parseValueModel } from "../ai/value/load.ts";
import type { ValueModel } from "../ai/value/model.ts";
import { buildHandlerRegistry } from "../cards/effects/cards.ts";
import { botPlaystyleFor, loadSettings, seatSeed, type UiSettings } from "./settings.ts";

const STYLES = (deckPlaystyles as { styles: Record<string, string> }).styles;

/**
 * The style a DECK plays, or null when nothing says.
 *
 * TOTAL over every deck source by construction: a pasted or imported
 * deck has no precon identity at all, and an unknown precon key is
 * equally possible the day a set is added. Both mean "no opinion", never
 * an error — the caller falls back to balanced.
 */
export function deckPlaystyle(deck: DeckSource | null | undefined): Playstyle | null {
  if (!deck || deck.kind !== "precon") return null;
  // A generated deck (TWDA archetypes) carries its own style; the hand-listed ones are in config/deck-playstyles.json.
  const found = STYLES[`${deck.set}|${deck.name}`] ??
    (registry as unknown as CardRegistry).precons.find((p) => p.set === deck.set && p.name === deck.name)?.playstyle;
  return isPlaystyle(found) ? found : null;
}

/**
 * Which style this bot seat actually plays.
 *
 * The owner's rule, in order: the Profile OVERRIDE if one is set, else
 * the DECK's style, else balanced. `botIndex` is 1-based and positional,
 * matching the "Bot 1…5" boxes.
 */
export function playstyleFor(
  settings: UiSettings,
  botIndex: number,
  deck: DeckSource | null | undefined,
): Playstyle {
  return botPlaystyleFor(settings, botIndex) ?? defaultPlaystyle(deck);
}

/**
 * The style of a seat nobody chose one for (owner decision 2026-12-23): the learned bot whenever a value
 * model is present, since it beat Balanced on every promotion precon and the champion planner overall
 * (docs/value-search-bot-design.md §3); else the deck's own style, else Balanced. A choice in the Profile or
 * at the table still wins, in `playstyleFor`.
 */
export function defaultPlaystyle(deck: DeckSource | null | undefined): Playstyle {
  if (learnedModelSource() !== null) return "learned";
  return deckPlaystyle(deck) ?? "balanced";
}

export interface BotAgentOptions {
  /** Explicit style, when the caller already knows it — a saved game
   *  restoring the bots it was saved with (§9.1). */
  playstyle?: Playstyle;
  settings?: UiSettings;
  /** 1-based bot seat index, for the positional Profile override. */
  botIndex?: number;
  deck?: DeckSource | null;
  /**
   * What the seat plays with besides its playstyle: a strategist (none or an
   * engine) and a tactician (the heuristic playstyle or an engine). Absent is
   * today's bot. The CALLER has already checked the engines against what the
   * bridge offers (`resolveEngines`); this builds what it is told.
   */
  engines?: SeatEngines;
  /** How a model is asked. Default: the local bridge, which exists only on the host's dev server. */
  llmTransport?: LlmTransport;
  /** Where card texts for the strategist's input come from (tests hand in a stub). */
  cardTexts?: (names: string[]) => Promise<Record<string, string>>;
}

/**
 * A bot that remembers which style it was built with.
 *
 * The style is stamped on the agent rather than tracked beside it,
 * because the one place that needs to read it back is the SAVE
 * (`SavedGame.botPlaystyles`, §9.1) and the transport already holds the
 * agents. A parallel map keyed by seat would be a second thing to keep
 * in step with `setAgent`, and it would get out of step the first time a
 * seat was handed back to a human.
 */
export type StyledAgent = Agent & { readonly playstyle: Playstyle };

/** The style an agent was built with, or null for one that was not built
 *  here (a test's bare `HeuristicAgent`, or a human seat). */
export function playstyleOf(agent: unknown): Playstyle | null {
  const found = (agent as { playstyle?: unknown } | null)?.playstyle;
  return isPlaystyle(found) ? found : null;
}

/** A bot for `seat`, with the weights its style calls for. */
export function botAgentFor(seat: string, opts: BotAgentOptions = {}): StyledAgent {
  const style =
    opts.playstyle ??
    (opts.settings && opts.botIndex !== undefined
      ? playstyleFor(opts.settings, opts.botIndex, opts.deck)
      : defaultPlaystyle(opts.deck));
  const settings = opts.settings ?? loadSettings();
  const trainedWeights =
    style === "trained"
      ? (opts.settings?.trainedBotWeights ?? loadSettings().trainedBotWeights)
      : null;
  // The weights a heuristic tactician plays with, or null for a style that is no weight set.
  const weights = trainedWeights ?? PLAYSTYLES[style];
  // The style as today's bot plays it: the Ollama and neural styles are bots of their own.
  let styleAgent: Agent | null = null;
  if (style === "ollama") styleAgent = new OllamaAgent(settings.ollamaModel ?? "qwen3:8b", seatSeed(seat), true, seat);
  else if (style === "neural" && settings.trainedMlModel) styleAgent = new MlAgent({ model: settings.trainedMlModel, seed: seatSeed(seat) });
  else if (style === "learned") styleAgent = learnedAgent(seat);

  const engines = opts.engines ?? NO_ENGINES;
  if (isPlainBot(engines)) {
    if (styleAgent) return styled(styleAgent, style);
    const agent = new HeuristicAgent({
      seed: seatSeed(seat),
      // `balanced` is the tuned default plus the soft rules; the object is
      // passed for every style — one path, not two. The trained style uses its saved
      // profile when present and a conservative static fallback otherwise.
      weights,
    });
    return styled(agent, style);
  }
  // A model on at least one layer: the two-layer seat (src/ai/seat-bot.ts).
  const bot = new SeatBot({
    seat, seed: seatSeed(seat), style, engines,
    transport: opts.llmTransport ?? browserLlmTransport(),
    ...(styleAgent ? { styleAgent } : { weights }),
    ...(opts.cardTexts ? { cardTexts: opts.cardTexts } : {}),
    // The learned planner, when a valid value model is present (src/ui/planner-engine.ts).
    plannerHost,
  });
  return new SafeAgent(bot) as unknown as StyledAgent;
}

/** The parsed champion model and the registry, built once and only when a learned seat first asks. */
let learnedModel: { source: unknown; model: ValueModel } | null = null;
let learnedRegistry: ReturnType<typeof buildHandlerRegistry> | null = null;

/**
 * The learned bot: value search over the champion value model (docs/value-search-bot-design.md §1), or null
 * while the model is missing or loading, and the seat then plays Balanced (the plain heuristic with the learned style's overlay).
 */
export function learnedAgent(seat: string): Agent | null {
  const source = learnedModelSource();
  if (source === null) return null;
  let loaded = learnedModel;
  if (loaded === null || loaded.source !== source) loaded = { source, model: parseValueModel(source) };
  learnedModel = loaded;
  learnedRegistry ??= buildHandlerRegistry();
  // `replies: "model"`: the simulated table blocks and strikes too (§8); +0.088 VP over the plain search (§9.1).
  // `treeSims: 48`: in its own turn, a tree over its own decisions to the end of the turn (docs/deep-search-design.md
  // §5) — +0.089 VP per deal over the plain search (400 mixed deals, margin 0.050; 2026-12-29). Measured cost in Node:
  // median 61 ms, at most 0.3 s a decision. Revert = drop the option.
  return new SearchAgent({ registry: learnedRegistry, seed: seatSeed(seat), valueModel: loaded.model, replies: "model", treeSims: 48 });
}

/**
 * What a bot seat plays with now: the engines of a two-layer seat, or today's
 * plain bot (no strategist, heuristic tactician). The one question the save,
 * the table and the log all ask.
 */
export function enginesOf(agent: unknown): SeatEngines {
  const found = (agent as { engines?: SeatEngines } | null)?.engines;
  return found ? { ...found } : { ...NO_ENGINES };
}

export { seatBotOf };

/**
 * Stamp the style on the bot, then put it behind the shared safety layer
 * (docs/ai-safety-guards-design.md §2): EVERY bot this file builds is
 * wrapped, so a new kind cannot forget it. The wrapper forwards the style.
 */
function styled(agent: Agent, style: Playstyle): StyledAgent {
  return new SafeAgent(Object.assign(agent, { playstyle: style })) as unknown as StyledAgent;
}
