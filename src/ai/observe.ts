/**
 * What an OBSERVER sees of a game (docs/ai-blunder-detection-design.md §1).
 *
 * The observer is a read-only tap on `runGame`: it is handed each decision
 * with the very objects the deciding agent was given (the view and the masked
 * state), and afterwards the events that decision caused. It cannot answer
 * for an agent and it draws no number from the game's RNG, so a game with an
 * observer is the same game as one without (`tests/ai/observe.test.ts`).
 *
 * A record carries a POSITION — the setup, the command prefix and the
 * deciding seat — so any hit built from it is reproducible: replay the
 * prefix and the engine asks the same seat the same question.
 */

import type { PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { CommandLogEntry, GameEvent, GameState, SeatId } from "../engine/state.ts";
import type { GameSetup } from "../ui/decks.ts";

/** Which game an observer is watching. */
export interface GameContext {
  seed: number;
  /**
   * The setup the game was dealt from, or null when the caller dealt the
   * state by hand and has none. A hit built without one cannot be replayed
   * from the setup alone, and says so.
   */
  setup: GameSetup | null;
}

/** One decision, at the moment the seat made it. */
export interface DecisionRecord {
  context: GameContext;
  seat: SeatId;
  /** `dp.seq` — the engine's own decision counter. */
  decisionSeq: number;
  /** How many commands had been made BEFORE this one: the length of the
   *  prefix that replays to this decision. */
  commandIndex: number;
  /** `eventLog.length` at that moment — the events of this decision start here. */
  eventIndex: number;
  dp: DecisionPoint;
  options: LegalOption[];
  /** The option id the seat answered with. */
  chosen: string;
  /** What the seat was shown. */
  view: PlayerView;
  /** The same information as a state a move can be applied to. */
  masked: GameState;
  /** The game's command log, LIVE: `commands.slice(0, commandIndex)` is the
   *  prefix. Shared by every record of a game, so keeping a hit costs no copy. */
  commands: readonly CommandLogEntry[];
  /** The decision was made by a fallback after a provider failure. */
  fallback: boolean;
}

/** What one decision caused, after the engine applied it and settled. */
export interface OutcomeRecord {
  decision: DecisionRecord;
  /** The events this decision appended to the log. */
  events: readonly GameEvent[];
  /** The live game, read-only by contract: an observer must not change it. */
  state: Readonly<GameState>;
}

export interface GameObserver {
  /** Called BEFORE the choice is applied. */
  decision?(rec: DecisionRecord): void;
  /** Called after the choice is applied and the engine has settled. */
  outcome?(out: OutcomeRecord): void;
  /** Called once, when the game has ended (or stopped on an error). */
  end?(context: GameContext, state: Readonly<GameState>): void;
}

/** Everything a hit needs to be played again. */
export interface Position {
  seed: number;
  setup: GameSetup | null;
  seat: SeatId;
  commandIndex: number;
  /** The option the seat chose at that position. */
  chosen: string;
  commands: readonly CommandLogEntry[];
}

/** The command prefix that replays to a position. */
export function prefixOf(p: Position): CommandLogEntry[] {
  return p.commands.slice(0, p.commandIndex);
}

export function positionOf(rec: DecisionRecord): Position {
  return {
    seed: rec.context.seed,
    setup: rec.context.setup,
    seat: rec.seat,
    commandIndex: rec.commandIndex,
    chosen: rec.chosen,
    commands: rec.commands,
  };
}
