/**
 * ONE SELF-PLAY GAME AND ITS SAMPLES (openspec siec-wartosci, D2 and D4, tasks
 * 2.1 and 2.4; docs/value-network-design.md §3).
 *
 * `playValueGame` plays a seeded game to its end and collects labelled
 * positions as it goes. The collector is a RESERVOIR over the game's
 * candidates, driven by a seeded stream, so the sample count is exact and the
 * choice uniform whatever the game's length:
 *
 *  - TURN BOUNDARIES: at the first decision of every new turn, every standing
 *    seat offers one candidate (its own `redactFor` view). `turnKeep` of them
 *    are kept (default 25), uniformly over the game.
 *  - QUIET MOMENTS: any decision with no action, combat, card play or
 *    referendum frame open offers one candidate for a random standing seat.
 *    `quietKeep` are kept (default 10).
 *
 * A candidate is encoded only when the reservoir takes it. Labels are the
 * seat's final VP and whether it ended ousted; a game that ends without a
 * winner (the turn cap, an engine safeguard) is flagged `unfinished`.
 *
 * The game loop is `runGame`'s (src/ai/batch.ts) with a tap before each
 * decision. A game that throws, or breaks an engine invariant, is NOT a
 * result: it returns an error with the seed and the command log, and no
 * samples.
 */

import type { Agent } from "../../engine/agent.ts";
import { forcedChoice, redactFor, viewFor, viewFromMasked } from "../../engine/agent.ts";
import { VtesEngine } from "../../engine/engine.ts";
import type { HandlerRegistry } from "../../engine/handlers.ts";
import type { CommandLogEntry, GameState, SeatId } from "../../engine/state.ts";
import { encodePosition, type EncodedPosition } from "./encode.ts";
import { Rng, hashSeed } from "./rng.ts";
import { candidateClasses, generateCandidates } from "./candidates.ts";
import type { PlanResponse } from "./planner-strategist.ts";
import type { CardVocabulary } from "./vocabulary.ts";

export type SampleKind = "turn" | "quiet";

export interface ValueSample {
  /** Index of the game in the run. */
  game: number;
  kind: SampleKind;
  turn: number;
  /** The seat the position is seen from. Not stored in a shard (the encoding is seat-relative). */
  seat: SeatId;
  enc: EncodedPosition;
  /** The same position in encoding version 2, when the run records both (docs/value-encoding-v2-design.md §2.1). */
  enc2?: EncodedPosition;
  /** The seat's final VP. */
  vp: number;
  /** The seat ended ousted. */
  ousted: boolean;
  /** The game ended without a winner. */
  unfinished: boolean;
  /** The seat's index at the table (siec-wartosci-v3, D3): orders a seat's samples into a chain. Not a network input. */
  seatIndex: number;
  /** The collector's observation counter when the sample was taken: increases through the game (siec-wartosci-v3, D3). */
  seq: number;
  /** The generator's VP estimate of `enc`, when the run has a generator (siec-wartosci-v3, D3). */
  estimate?: number;
}

export interface CollectorOptions {
  turnKeep?: number;
  quietKeep?: number;
  /**
   * The generator's VP estimate of an encoded position (siec-wartosci-v3, D3). Called in `finish`, once per KEPT
   * sample, not for every candidate the reservoir takes.
   */
  estimate?: (enc: EncodedPosition, enc2?: EncodedPosition) => number;
  /** Also encode every kept position in version 2 (`enc2`); `enc` stays the version-1 one. */
  alsoV2?: boolean;
}

/**
 * One planner decision, the policy head's training sample (docs/policy-head-design.md §2, stage 1): the position
 * the plan was made from, the candidate classes it offered, each rated candidate's value and the class adopted.
 */
export interface PlanSample {
  game: number;
  turn: number;
  seat: SeatId;
  seatIndex: number;
  enc: EncodedPosition;
  enc2?: EncodedPosition;
  /** The class of every candidate the generator offered, in its order. */
  offered: number[];
  /** Per offered candidate: its rated value, or null (cut by the budget, or no simulation finished). */
  values: Array<number | null>;
  /** Per offered candidate: still in the running after the first halving stage (reactive plans). */
  survivors: boolean[];
  chosen: number;
}

/** The planner's latest answer held by `agent` or by an agent it wraps (`inner`), or null. */
function lastPlanOf(agent: Agent): PlanResponse | null {
  for (let a: unknown = agent, depth = 0; a && depth < 6; a = (a as { inner?: unknown }).inner, depth++) {
    const plan = (a as { lastPlan?: { result: PlanResponse } | null }).lastPlan;
    if (plan) return plan.result;
  }
  return null;
}

export const DEFAULT_TURN_KEEP = 25;
export const DEFAULT_QUIET_KEEP = 10;

function turnOf(state: GameState): number | null {
  for (const f of state.frames) if (f.kind === "turn") return f.turnNumber;
  return null;
}

/** No action, combat, card play, referendum or choice is open: only the turn itself. */
export function isQuiet(state: GameState): boolean {
  return state.frames.length === 1 && state.frames[0]!.kind === "turn";
}

interface Pending {
  kind: SampleKind;
  turn: number;
  seat: SeatId;
  enc: EncodedPosition;
  enc2?: EncodedPosition;
  seq: number;
}

export class SampleCollector {
  private readonly rng: Rng;
  private readonly turnKeep: number;
  private readonly quietKeep: number;
  private turns: Pending[] = [];
  private quiets: Pending[] = [];
  private turnSeen = 0;
  private quietSeen = 0;
  private lastTurn: number | null = null;
  /** Observations so far: the `seq` of a sample taken now. */
  private observed = 0;
  private readonly estimate: ((enc: EncodedPosition, enc2?: EncodedPosition) => number) | undefined;
  private readonly alsoV2: boolean;

  constructor(
    private readonly vocab: CardVocabulary,
    seed: number,
    opts: CollectorOptions = {},
  ) {
    this.rng = new Rng(hashSeed(seed, 0x5a3b1e));
    this.turnKeep = opts.turnKeep ?? DEFAULT_TURN_KEEP;
    this.quietKeep = opts.quietKeep ?? DEFAULT_QUIET_KEEP;
    this.estimate = opts.estimate;
    this.alsoV2 = opts.alsoV2 === true;
  }

  /** The kept position as `seat` sees it: version 1, and version 2 too when the run records both. */
  private encode(state: GameState, seat: SeatId): { enc: EncodedPosition; enc2?: EncodedPosition } {
    const masked = redactFor(state, seat);
    const enc = encodePosition(masked, seat, this.vocab, 1);
    return this.alsoV2 ? { enc, enc2: encodePosition(masked, seat, this.vocab, 2) } : { enc };
  }

  /** Candidates offered so far, for the tests. */
  get offered(): { turn: number; quiet: number } {
    return { turn: this.turnSeen, quiet: this.quietSeen };
  }

  private take(into: Pending[], keep: number, seen: number, make: () => Pending): void {
    if (into.length < keep) {
      into.push(make());
      return;
    }
    const j = this.rng.int(seen);
    if (j < keep) into[j] = make();
  }

  /** Called with the LIVE state before each decision. Reads it only through `redactFor`. */
  observe(state: GameState): void {
    const turn = turnOf(state);
    if (turn === null) return;
    const seq = this.observed++;
    const standing = state.seats.filter((s) => !s.ousted);
    if (turn !== this.lastTurn) {
      this.lastTurn = turn;
      for (const s of standing) {
        this.turnSeen++;
        this.take(this.turns, this.turnKeep, this.turnSeen, () => ({
          kind: "turn",
          turn,
          seat: s.id,
          ...this.encode(state, s.id),
          seq,
        }));
      }
    }
    if (isQuiet(state) && standing.length > 0) {
      this.quietSeen++;
      this.take(this.quiets, this.quietKeep, this.quietSeen, () => {
        const s = this.rng.pick(standing);
        return { kind: "quiet", turn, seat: s.id, ...this.encode(state, s.id), seq };
      });
    }
  }

  /** The kept samples, labelled from the final state, in a stable order. */
  finish(game: number, final: GameState, unfinished: boolean): ValueSample[] {
    const seatOrder = new Map(final.seats.map((s, i) => [s.id, i]));
    const label = (p: Pending): ValueSample => {
      const s = final.seats.find((x) => x.id === p.seat)!;
      const out: ValueSample = { game, kind: p.kind, turn: p.turn, seat: p.seat, enc: p.enc, vp: s.victoryPoints, ousted: s.ousted, unfinished, seatIndex: seatOrder.get(p.seat)!, seq: p.seq };
      if (p.enc2) out.enc2 = p.enc2;
      if (this.estimate) out.estimate = this.estimate(p.enc, p.enc2);
      return out;
    };
    const order = (a: Pending, b: Pending): number => a.turn - b.turn || seatOrder.get(a.seat)! - seatOrder.get(b.seat)!;
    return [...[...this.turns].sort(order).map(label), ...[...this.quiets].sort(order).map(label)];
  }
}

export interface PlayedGame {
  /** Set when the game threw or broke an invariant; there are no samples then. */
  error?: string;
  samples: ValueSample[];
  /** The seat that won, or null. */
  winner: SeatId | null;
  unfinished: boolean;
  turns: number;
  decisions: number;
  /** The command log as far as the game got: what an error report replays. */
  commands: CommandLogEntry[];
  /** Every seat's VP when the game stopped (the noise-floor probe reads it; scripts/value/noise.ts). */
  finalVp: Record<SeatId, number>;
  /** The planner decisions, when `plans` was asked for and the game did not fail. */
  plans: PlanSample[];
}

export interface PlayOptions {
  index: number;
  /** The seed of the game's samples (the collector's stream). */
  seed: number;
  state: GameState;
  agents: Record<SeatId, Agent>;
  registry: HandlerRegistry;
  vocab: CardVocabulary;
  collector?: CollectorOptions;
  maxDecisions?: number;
  /** Called with the live state before every decision, after the collector (tests plant faults here). */
  tap?: (state: GameState) => void;
  /** Record every planner decision (docs/policy-head-design.md §5 stage 1); `alsoV2` encodes version 2 too. */
  plans?: { alsoV2?: boolean };
}

/** Cheap engine invariants, checked at every turn boundary; a message when one is broken. */
export function invariantProblem(state: GameState): string | null {
  for (const s of state.seats) {
    // An ousted seat may keep the negative pool that ousted it.
    if (s.ousted) continue;
    if (s.pool < 0) return `${s.id} has negative pool (${s.pool})`;
    for (const m of s.minions) if (m.blood < 0) return `${m.id} has negative blood (${m.blood})`;
  }
  return null;
}

export function playValueGame(opts: PlayOptions): PlayedGame {
  const engine = new VtesEngine(opts.state, opts.registry);
  const collector = new SampleCollector(opts.vocab, opts.seed, opts.collector);
  const maxDecisions = opts.maxDecisions ?? 30000;
  let decisions = 0;
  let error: string | undefined;
  let lastTurn: number | null = null;
  const plans: PlanSample[] = [];
  const seenPlan = new Map<SeatId, PlanResponse>();
  try {
    for (;;) {
      const dp = engine.decision();
      if (!dp) break;
      if (decisions++ >= maxDecisions) {
        error = `exceeded ${maxDecisions} decisions`;
        break;
      }
      if (dp.options.length === 0) throw new Error(`no options offered to ${dp.seat}`);
      if (new Set(dp.options.map((o) => o.id)).size !== dp.options.length) throw new Error(`duplicate option ids offered to ${dp.seat}: ${dp.options.map((o) => o.id).filter((id, i, all) => all.indexOf(id) !== i).slice(0, 3).join(" | ")}`);
      const turn = turnOf(engine.state);
      if (turn !== lastTurn) {
        lastTurn = turn;
        const problem = invariantProblem(engine.state);
        if (problem) throw new Error(`invariant: ${problem}`);
      }
      collector.observe(engine.state);
      opts.tap?.(engine.state);
      const agent = opts.agents[dp.seat];
      if (!agent) throw new Error(`no agent for seat ${dp.seat}`);
      // One masked state per decision, and the view built from it; nothing at all
      // for a single option an agent does not need to see (siec-wartosci-v2, V1).
      let choice = forcedChoice(agent, dp.options);
      if (choice === null) {
        const masked = redactFor(engine.state, dp.seat);
        choice = agent.decide(dp, dp.options, viewFromMasked(engine.state, masked, dp.seat), masked);
        if (opts.plans) {
          // A plan made during this decision was made from this `masked` (self-play plans synchronously).
          const plan = lastPlanOf(agent);
          if (plan && plan !== seenPlan.get(dp.seat)) {
            seenPlan.set(dp.seat, plan);
            if (plan.ok) plans.push(planSample(opts, masked, dp.seat, turnOf(engine.state) ?? 0, plan));
          }
        }
      }
      if (!dp.options.some((o) => o.id === choice)) throw new Error(`agent for ${dp.seat} chose "${choice}", which was not offered`);
      engine.choose(choice);
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const state = engine.state;
  const ended = [...state.eventLog].reverse().find((e) => e.type === "GameEnded");
  const winner = ended && ended.type === "GameEnded" ? ended.winner : null;
  const unfinished = winner === null;
  const turns = state.eventLog.filter((e) => e.type === "TurnBegan").length;
  const out: PlayedGame = {
    winner,
    unfinished,
    turns,
    decisions,
    commands: [...state.commandLog],
    finalVp: Object.fromEntries(state.seats.map((x) => [x.id, x.victoryPoints])),
    samples: error === undefined ? collector.finish(opts.index, state, unfinished) : [],
    plans: error === undefined ? plans : [],
  };
  if (error !== undefined) out.error = error;
  return out;
}

/** The policy sample of one adopted plan. The offered list is rebuilt from the same view (the generator is pure),
 *  so candidates the budget cut are still in the mask. */
function planSample(opts: PlayOptions, masked: GameState, seat: SeatId, turn: number, plan: PlanResponse & { ok: true }): PlanSample {
  const labels = generateCandidates(viewFor(masked, seat)).map((c) => c.label);
  const offered = candidateClasses(labels);
  const byLabel = new Map(plan.candidates.map((c) => [c.label, c]));
  const chosen = labels.indexOf(plan.chosen);
  if (chosen < 0) throw new Error(`the plan chose "${plan.chosen}", which the generator does not offer from the same view`);
  return {
    game: opts.index, turn, seat, seatIndex: masked.seats.findIndex((x) => x.id === seat),
    enc: encodePosition(masked, seat, opts.vocab, 1),
    ...(opts.plans?.alsoV2 ? { enc2: encodePosition(masked, seat, opts.vocab, 2) } : {}),
    offered,
    values: labels.map((l) => byLabel.get(l)?.value ?? null),
    survivors: labels.map((l) => byLabel.get(l)?.survivor ?? true),
    chosen: offered[chosen]!,
  };
}
