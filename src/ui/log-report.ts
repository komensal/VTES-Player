/**
 * THE POST-GAME REPORT (docs/ai-blunder-detection-design.md §7).
 *
 * Reads a game log the dev server wrote, replays it through the engine with
 * the blunder observer attached, and lists every hit made by a bot seat in
 * turn order, with the narrated moment and the bot's kind. Human seats are
 * left out unless asked for. The replay is exact: the setup fixes the deal and
 * the decisions are the log's own, with every rewind marker applied.
 *
 * In `src/ui` because it reads the log format and narrates with the table's
 * own sentences; the detectors it runs are in `src/ai`.
 */

import type { Agent } from "../engine/agent.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { GameState, SeatId } from "../engine/state.ts";
import { runGame } from "../ai/batch.ts";
import { BlunderObserver, type Defect } from "../ai/blunder-observer.ts";
import type { Hit } from "../ai/detectors.ts";
import type { DecisionRecord, GameContext, GameObserver } from "../ai/observe.ts";
import type { GameSetup } from "./decks.ts";
import { parseGameLog } from "./gamelog-parse.ts";
import { narrate } from "./narrate.ts";

export const UNKNOWN_KIND = "unknown";

export interface LogReportOptions {
  registry: HandlerRegistry;
  buildState: (setup: GameSetup) => GameState;
  /** Judge human seats too. */
  includeHuman?: boolean;
}

export interface LogHit {
  hit: Hit;
  /** The bot kind of the seat, or `unknown` for a log with no bots line. */
  botKind: string;
  /** The moment, in the table's own sentences. */
  narration: string[];
}

export interface LogReport {
  seed: number;
  seats: SeatId[];
  /** `seat -> kind`, or null for a log written before kinds were recorded. */
  bots: Record<string, string> | null;
  decisions: number;
  rewinds: number[];
  finished: boolean;
  hits: LogHit[];
  defects: Defect[];
  /** Seats whose decisions were judged. */
  judged: SeatId[];
  excluded: SeatId[];
  warnings: string[];
}

/** Hands the log's own decisions back to the engine, in order. */
class ReplayAgents {
  private cursor = 0;
  constructor(private readonly commands: Array<{ seat: string; option: string }>) {}

  agentFor(seat: SeatId): Agent {
    return {
      decide: (dp) => {
        const next = this.commands[this.cursor];
        // The end of the log: the game was not finished, and there is nothing
        // more to replay. Not an error of the log — runGame stops on it.
        if (!next) throw new Error(END_OF_LOG);
        if (next.seat !== seat) {
          throw new Error(`the log has ${next.seat} deciding at #${this.cursor}, the engine asks ${dp.seat}`);
        }
        this.cursor++;
        return next.option;
      },
    };
  }

  get used(): number {
    return this.cursor;
  }
}

const END_OF_LOG = "end of log";

/** The blunder observer, plus where each decision's events begin. */
class RecordingObserver implements GameObserver {
  /** `eventLog` index at each decision, by command index. */
  readonly eventAt: number[] = [];
  final: GameState | null = null;
  constructor(readonly inner: BlunderObserver) {}
  decision(rec: DecisionRecord): void {
    this.eventAt[rec.commandIndex] = rec.eventIndex;
    this.inner.decision(rec);
  }
  outcome(out: Parameters<NonNullable<GameObserver["outcome"]>>[0]): void {
    this.inner.outcome(out);
  }
  end(context: GameContext, state: Readonly<GameState>): void {
    this.final = state as GameState;
    this.inner.end(context, state);
  }
}

export function reportOnLog(text: string, opts: LogReportOptions): LogReport {
  const log = parseGameLog(text);
  const setup = log.setup;
  const seats = setup.decks.map((d) => d.seat);
  const warnings = [...log.warnings];
  const kindOf = (seat: SeatId): string => log.bots?.[seat] ?? UNKNOWN_KIND;
  if (log.bots === null) {
    warnings.push(
      "this log has no bots line (it was written before bot kinds were recorded): every seat is judged and " +
        "its kind is reported as unknown, so a human seat cannot be left out",
    );
  }

  const replay = new ReplayAgents(log.commands);
  const agents: Record<SeatId, Agent> = {};
  for (const seat of seats) agents[seat] = replay.agentFor(seat);
  const observer = new RecordingObserver(new BlunderObserver({ registry: opts.registry }));
  const result = runGame(
    setup.seed,
    opts.buildState(setup),
    agents,
    opts.registry,
    log.commands.length + 1,
    observer,
    { seed: setup.seed, setup },
  );
  if (result.error !== undefined && !result.error.startsWith(END_OF_LOG) && !result.error.startsWith("exceeded")) {
    warnings.push(`the replay stopped early: ${result.error}`);
  }
  if (result.observerError !== undefined) warnings.push(`a detector failed: ${result.observerError.split("\n")[0]}`);
  if (replay.used < log.commands.length) {
    warnings.push(`only ${replay.used} of the log's ${log.commands.length} decisions could be replayed`);
  }

  const excluded = opts.includeHuman ? [] : seats.filter((s) => log.bots !== null && kindOf(s) === "human");
  const judged = seats.filter((s) => !excluded.includes(s));
  const final = observer.final;
  const hits: LogHit[] = [];
  for (const hit of observer.inner.hits) {
    if (!judged.includes(hit.seat)) continue;
    const from = observer.eventAt[hit.position.commandIndex] ?? 0;
    const to = observer.eventAt[hit.position.commandIndex + 1] ?? from + 8;
    const narration: string[] = [];
    if (final) {
      for (const ev of final.eventLog.slice(from, Math.min(to, from + 12))) {
        const line = narrate(ev, final);
        narration.push(line ? line.text : `[${ev.type}]`);
      }
    }
    hits.push({ hit, botKind: kindOf(hit.seat), narration });
  }
  hits.sort((a, b) => a.hit.position.commandIndex - b.hit.position.commandIndex);

  return {
    seed: setup.seed,
    seats,
    bots: log.bots,
    decisions: replay.used,
    rewinds: log.rewinds,
    finished: log.finished,
    hits,
    defects: observer.inner.defects.filter((d) => judged.includes(d.seat)),
    judged,
    excluded,
    warnings,
  };
}

export function formatLogReport(r: LogReport): string {
  const lines: string[] = [];
  lines.push(`post-game report: seed ${r.seed}, ${r.decisions} decisions replayed${r.finished ? "" : " (the game was not finished)"}`);
  lines.push(
    `seats: ${r.seats.map((s) => `${s}=${r.bots?.[s] ?? UNKNOWN_KIND}`).join(", ")}` +
      (r.rewinds.length > 0 ? `   rewinds applied: to ${r.rewinds.join(", ")}` : ""),
  );
  lines.push(
    r.excluded.length > 0
      ? `judged: ${r.judged.join(", ")}   not judged (human): ${r.excluded.join(", ")}`
      : `judged: ${r.judged.join(", ")}`,
  );
  for (const w of r.warnings) lines.push(`NOTE: ${w}`);
  lines.push("");
  if (r.hits.length === 0) lines.push("no detector fired.");
  for (const { hit, botKind, narration } of r.hits) {
    lines.push(
      `[${hit.severity}] ${hit.kind}   turn ${hit.turn}, ${hit.seat} (${botKind}), after ${hit.position.commandIndex} decisions`,
    );
    lines.push(`    chose: ${hit.chosenLabel}`);
    lines.push(`    why flagged: ${hit.message}`);
    for (const n of narration.slice(0, 6)) lines.push(`      . ${n}`);
    lines.push("");
  }
  if (r.defects.length > 0) {
    lines.push("possible card defects (resolved with no effect event):");
    for (const d of r.defects) lines.push(`  ${d.name}   (${d.seat}, turn ${d.turn}, after ${d.position.commandIndex} decisions)`);
  }
  return lines.join("\n");
}
