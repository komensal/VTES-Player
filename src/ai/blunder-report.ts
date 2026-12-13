/**
 * THE MASS BLUNDER REPORT (docs/ai-blunder-detection-design.md §5).
 *
 * Plays seeded bot-vs-bot games, rotating the bot kinds through the seats so
 * every kind plays the same deals, runs every detector on every decision and
 * reports hits per 100 seat-games and per 1,000 decisions, per kind and per
 * detector. A seat-game is one seat of one kind in one game, so a table with
 * two Balanced bots is two seat-games for Balanced.
 *
 * Decisions a bot made through a fallback after a provider failure are kept
 * in a column of their own and are never counted as that kind's decisions.
 *
 * The report text holds no timings and no machine detail: the same inputs
 * print the same report.
 */

import type { Agent } from "../engine/agent.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { SeatId } from "../engine/state.ts";
import type { GameState } from "../engine/state.ts";
import type { DeckDef, GameSetup } from "../ui/decks.ts";
import { runGameAsync } from "./batch.ts";
import { BlunderObserver, type SeatCount } from "./blunder-observer.ts";
import { makeBotKind, type BotProfiles } from "./bot-kinds.ts";
import { DETECTOR_KINDS, SEVERITY, type DetectorKind } from "./detectors.ts";

export interface ReportConfig {
  /** Games in total. Each deal is played once per rotation, so a multiple
   *  of the number of kinds gives every kind every deal. */
  games: number;
  seed: number;
  seats: SeatId[];
  kinds: string[];
  /** The decks of deal number `deal`, one per seat in `seats` order. */
  decksFor: (deal: number, seats: SeatId[]) => DeckDef[];
  /** A label for the decks, printed in the header. */
  decksLabel: string;
  registry: HandlerRegistry;
  /** Deal a game from a setup (`buildGame`): passed in so the AI layer does
   *  not reach into the deck builder (principle 1). */
  buildState: (setup: GameSetup) => GameState;
  maxTurns: number | null;
  profiles?: BotProfiles;
  /** Seat the bare bots, without the shared safety layer. */
  bare?: boolean;
  /** Hits to keep as readable samples per detector and kind. */
  samples?: number;
  /** Build the agent for a kind; defaults to `makeBotKind`. A test or a later
   *  stage (LLM kinds) replaces it. */
  makeAgent?: (kind: string, seed: number, seat: SeatId) => Agent;
  onGame?: (index: number, total: number) => void;
}

export interface ReportHit {
  detector: DetectorKind;
  botKind: string;
  seat: SeatId;
  seed: number;
  rotation: number;
  turn: number;
  commandIndex: number;
  message: string;
  chosenLabel: string;
  fallback: boolean;
}

export interface KindRow {
  kind: string;
  seatGames: number;
  /** Choices (decisions with more than one option), not made by a fallback. */
  choices: number;
  fallbackChoices: number;
  hits: Record<DetectorKind, number>;
  /** Hits whose decision was a fallback: not counted in `hits`. */
  fallbackHits: number;
}

export interface DefectRow {
  name: string;
  count: number;
  /** A position that reaches the first instance. */
  seed: number;
  rotation: number;
  seat: SeatId;
  turn: number;
  commandIndex: number;
}

export interface ReportResult {
  config: {
    games: number;
    seed: number;
    seats: SeatId[];
    kinds: string[];
    decksLabel: string;
    bare: boolean;
    maxTurns: number | null;
  };
  rows: KindRow[];
  defects: DefectRow[];
  hits: ReportHit[];
  /** Games that ended on an error: the report names them, never hides them. */
  errors: Array<{ seed: number; rotation: number; message: string }>;
  onePlyJudged: number;
  onePlyUnknown: number;
}

function emptyHits(): Record<DetectorKind, number> {
  return Object.fromEntries(DETECTOR_KINDS.map((k) => [k, 0])) as Record<DetectorKind, number>;
}

/** Which kind sits in seat `i` in rotation `r`. */
export function kindAt(kinds: string[], i: number, r: number): string {
  return kinds[(i + r) % kinds.length]!;
}

export async function runBlunderReport(cfg: ReportConfig): Promise<ReportResult> {
  const rotations = Math.max(1, cfg.kinds.length);
  const rows = new Map<string, KindRow>(
    cfg.kinds.map((k) => [k, { kind: k, seatGames: 0, choices: 0, fallbackChoices: 0, hits: emptyHits(), fallbackHits: 0 }]),
  );
  const defects = new Map<string, DefectRow>();
  const hits: ReportHit[] = [];
  const errors: ReportResult["errors"] = [];
  let onePlyJudged = 0;
  let onePlyUnknown = 0;

  for (let g = 0; g < cfg.games; g++) {
    const deal = Math.floor(g / rotations);
    const rotation = g % rotations;
    const dealSeed = cfg.seed + deal;
    const decks = cfg.decksFor(deal, cfg.seats);
    const setup: GameSetup = { decks, seed: dealSeed, maxTurns: cfg.maxTurns };
    const kindOf: Record<SeatId, string> = {};
    const agents: Record<SeatId, Agent> = {};
    cfg.seats.forEach((seat, i) => {
      const kind = kindAt(cfg.kinds, i, rotation);
      kindOf[seat] = kind;
      // The tie-breaking stream belongs to the SEAT, not to the kind, so
      // rotating the kinds does not also change the dice (src/ai/bench.ts).
      const agentSeed = dealSeed * 1000 + i;
      agents[seat] = cfg.makeAgent
        ? cfg.makeAgent(kind, agentSeed, seat)
        : makeBotKind(kind, agentSeed, { ...(cfg.profiles ?? {}), bare: cfg.bare === true });
    });

    const observer = new BlunderObserver({ registry: cfg.registry });
    const result = await runGameAsync(
      dealSeed,
      cfg.buildState(setup),
      agents,
      cfg.registry,
      20000,
      observer,
      { seed: dealSeed, setup },
    );
    if (result.error !== undefined) errors.push({ seed: dealSeed, rotation, message: result.error });
    if (result.observerError !== undefined) {
      errors.push({ seed: dealSeed, rotation, message: `observer: ${result.observerError.split("\n")[0]}` });
    }

    for (const seat of cfg.seats) {
      const row = rows.get(kindOf[seat]!)!;
      row.seatGames++;
      const c: SeatCount = observer.counts.get(seat) ?? { choices: 0, fallbacks: 0 };
      row.choices += c.choices - c.fallbacks;
      row.fallbackChoices += c.fallbacks;
    }
    for (const h of observer.hits) {
      const botKind = kindOf[h.seat]!;
      const row = rows.get(botKind)!;
      if (h.fallback) row.fallbackHits++;
      else row.hits[h.kind]++;
      hits.push({
        detector: h.kind,
        botKind,
        seat: h.seat,
        seed: dealSeed,
        rotation,
        turn: h.turn,
        commandIndex: h.position.commandIndex,
        message: h.message,
        chosenLabel: h.chosenLabel,
        fallback: h.fallback,
      });
    }
    for (const d of observer.defects) {
      const found = defects.get(d.name);
      if (found) found.count++;
      else {
        defects.set(d.name, {
          name: d.name,
          count: 1,
          seed: dealSeed,
          rotation,
          seat: d.seat,
          turn: d.turn,
          commandIndex: d.position.commandIndex,
        });
      }
    }
    onePlyJudged += observer.onePlyJudged;
    onePlyUnknown += observer.onePlyUnknown;
    cfg.onGame?.(g + 1, cfg.games);
  }

  return {
    config: {
      games: cfg.games,
      seed: cfg.seed,
      seats: cfg.seats,
      kinds: cfg.kinds,
      decksLabel: cfg.decksLabel,
      bare: cfg.bare === true,
      maxTurns: cfg.maxTurns,
    },
    rows: cfg.kinds.map((k) => rows.get(k)!),
    defects: [...defects.values()].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
    hits,
    errors,
    onePlyJudged,
    onePlyUnknown,
  };
}

const per = (n: number, d: number, scale: number): string => (d === 0 ? "-" : ((n / d) * scale).toFixed(2));

/** The report as text. No timings: the same inputs print the same report. */
export function formatReport(r: ReportResult, opts: { samples?: number } = {}): string {
  const c = r.config;
  const lines: string[] = [];
  lines.push(
    `blunder report: ${c.games} games, seed ${c.seed}, ${c.seats.length} seats (${c.seats.join(" ")}), ` +
      `decks ${c.decksLabel}, ${c.bare ? "BARE bots (no safety layer)" : "bots behind the safety layer"}, ` +
      `max turns ${c.maxTurns ?? "none"}`,
  );
  lines.push(`kinds rotated through the seats: ${c.kinds.join(", ")}`);
  lines.push("");
  const colW = Math.max(10, ...r.rows.map((x) => x.kind.length + 2));
  const head = (title: string): string => title.padEnd(48) + r.rows.map((x) => x.kind.padStart(colW)).join("");
  const body = (f: (row: KindRow, d: DetectorKind) => string, title: string): string[] => [
    head(title),
    ...DETECTOR_KINDS.map(
      (d) => `${d} (${SEVERITY[d]})`.padEnd(48) + r.rows.map((row) => f(row, d).padStart(colW)).join(""),
    ),
  ];
  lines.push(...body((row, d) => per(row.hits[d], row.seatGames, 100), "hits per 100 seat-games"));
  lines.push("");
  lines.push(...body((row, d) => per(row.hits[d], row.choices, 1000), "hits per 1,000 decisions"));
  lines.push("");
  const stat = (title: string, f: (row: KindRow) => string): string =>
    title.padEnd(48) + r.rows.map((row) => f(row).padStart(colW)).join("");
  lines.push(stat("seat-games", (row) => String(row.seatGames)));
  lines.push(stat("decisions (choices of 2+ options)", (row) => String(row.choices)));
  lines.push(stat("fallback decisions (own column, not counted)", (row) => String(row.fallbackChoices)));
  lines.push(stat("hits on fallback decisions (not counted)", (row) => String(row.fallbackHits)));
  const blunders = (row: KindRow): number =>
    DETECTOR_KINDS.filter((d) => SEVERITY[d] === "blunder").reduce((n, d) => n + row.hits[d], 0);
  lines.push(stat("blunder hits (the exam's count)", (row) => String(blunders(row))));
  lines.push(stat("blunders per 100 seat-games", (row) => per(blunders(row), row.seatGames, 100)));
  lines.push("");
  lines.push(
    `one-ply comparison: ${r.onePlyJudged} plays judged, ${r.onePlyUnknown} could not be simulated`,
  );

  if (r.defects.length > 0) {
    lines.push("");
    lines.push(`possible card defects (resolved with no effect event, ${r.defects.length} cards):`);
    for (const d of r.defects.slice(0, 40)) {
      lines.push(
        `  ${String(d.count).padStart(4)}x  ${d.name}   (first: seed ${d.seed} rotation ${d.rotation}, ` +
          `${d.seat}, turn ${d.turn}, after ${d.commandIndex} commands)`,
      );
    }
  }

  const samples = opts.samples ?? 0;
  if (samples > 0) {
    lines.push("");
    lines.push("sample hits:");
    for (const d of DETECTOR_KINDS) {
      const these = r.hits.filter((h) => h.detector === d && !h.fallback).slice(0, samples);
      if (these.length === 0) continue;
      lines.push(`  ${d}`);
      for (const h of these) {
        lines.push(
          `    seed ${h.seed}/${h.rotation} turn ${h.turn} ${h.seat} (${h.botKind}) after ${h.commandIndex} commands: ` +
            `${h.message} [${h.chosenLabel}]`,
        );
      }
    }
  }

  if (r.errors.length > 0) {
    lines.push("");
    lines.push("errors:");
    for (const e of r.errors) lines.push(`  seed ${e.seed} rotation ${e.rotation}: ${e.message}`);
  }
  return lines.join("\n");
}
