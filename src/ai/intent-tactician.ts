/**
 * THE INTENT TACTICIAN (openspec boty-2-liga, D9 and D10;
 * docs/ai-turn-intent-design.md).
 *
 * The heuristic bot plus a priced overlay. `IntentTactician` IS a
 * `HeuristicAgent` whose `score` adds the terms of the turn intent in force;
 * it chooses only among the options it is offered, and it always sits under
 * `SafeAgent`, which removes the guarded options first (precedence 1).
 *
 * With no intent in force and the gate off the overlay is zero and the very
 * same `decide` loop runs, so it draws the same random numbers and chooses
 * exactly as the heuristic does. That is the control every measurement of an
 * intent rests on (a bench shows 0.000).
 *
 * The "changes nothing" gate is a SEPARATE switch (`gate`). On, it asks the
 * shared one-ply comparison (src/ai/one-ply.ts, the judge's own) whether a
 * playable card would change anything a seat can see, on a private clone of
 * the masked state:
 *  - out of turn, when none would, the bot passes without asking anyone;
 *  - in any decision, a card that would change nothing is scored below pass,
 *    unless the playbook marks cycling it.
 * A card the comparison cannot weigh (stealth, intercept, a wake, prevention,
 * the engine's catch-all tags, a card whose only effects matter if answered)
 * is never thrown away: a doubt keeps the card.
 */

import type { Agent, PlayerView } from "../engine/agent.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { GameState, SeatId } from "../engine/state.ts";
import { HeuristicAgent, type HeuristicOptions, type Weights } from "./heuristic.ts";
import { norm, resolveIntent, type Intent, type Posture, type ResolvedIntent } from "./intent.ts";
import { judgePlay, type Horizon, type Simulated } from "./one-ply.ts";
import { PLAYSTYLES } from "./playstyles.ts";
import { guardReason, imminentOwnLoss, poolCostOf, poolOf } from "./safety.ts";
import { preyOf, relationTo } from "./seats.ts";

/** The D9 starting magnitudes. Task 5.7 tunes these; the precedence is fixed. */
export const INTENT_TERMS = {
  reserve: -50,
  avoid: -50,
  poolFloor: -30,
  hold: -8,
  actorPreferred: 6,
  actorAny: 2,
  pressure: 4,
  influenceTarget: 5,
  blockAllowed: 5,
  blockExcluded: -5,
  vote: 3,
  /** How far below `pass` a card that changes nothing is scored. */
  gate: 0.2,
} as const;

type Play = Extract<LegalOption, { kind: "playCard" }>;

/** The seat whose turn it is, and the turn's number. */
export function turnOfState(state: GameState): { seat: SeatId; turn: number } | null {
  for (const f of state.frames) if (f.kind === "turn") return { seat: f.seat, turn: f.turnNumber };
  return null;
}

/** Weights of a posture: an overlay of an existing playstyle on `base` (D9). */
export function postureWeights(base: Weights, posture: Posture): Weights {
  switch (posture) {
    case "build":
    case "defend":
      return { ...base, ...PLAYSTYLES.turtle } as Weights;
    case "pressure":
      return { ...base, ...PLAYSTYLES.bruiser } as Weights;
    case "race": {
      const w = { ...base, ...PLAYSTYLES.bruiser } as Weights;
      return { ...w, bleedPrey: w.bleedPrey * 1.5, bleedPerPoint: w.bleedPerPoint * 1.5 };
    }
  }
}

/** The seat an option is aimed at, when it names one the view can read. */
function targetSeatOf(o: LegalOption, view: PlayerView): SeatId | null {
  const controller = (minion: string | undefined): SeatId | null => {
    if (!minion) return null;
    return view.seats.find((s) => s.minions.some((m) => m.id === minion))?.id ?? null;
  };
  switch (o.kind) {
    case "takeAction":
      // A bleed goes to the prey (p. 21); a diablerie to the controller of the victim.
      if (o.action === "bleed") return o.bleedTarget ?? preyOf(view, view.you);
      if (o.action === "diablerize") return controller(o.targetMinion);
      return null;
    case "playCard": {
      const seat = o.params["seat"] ?? o.params["target"];
      if (seat !== undefined && view.seats.some((s) => s.id === seat)) return seat;
      return controller(o.params["target"] ?? o.params["pick"]);
    }
    default:
      return null;
  }
}

/** How a vote moves one seat's pool: +1 helps it, -1 hurts it, 0 unknown or none. */
function voteEffectOn(o: Extract<LegalOption, { kind: "castVote" }>, view: PlayerView, seat: SeatId): number {
  const delta = view.referendum?.perSeat?.[seat];
  if (delta === undefined || delta === 0) return 0;
  return (delta > 0) === o.inFavor ? 1 : -1;
}

/**
 * Another seat is acting, or calling a referendum. A held card is free then: the
 * plan saved it for exactly this. Held against it too, the first strategist games
 * (2026-12-14) had every reaction card disfavoured on the predator's own bleed.
 */
function othersMove(view: PlayerView): boolean {
  const mover = view.combat?.actingSeat ?? view.action?.actingSeat ?? view.referendum?.caller;
  return mover !== undefined && mover !== view.you;
}

/**
 * The overlay: what the intent in force adds to (or takes from) one option's
 * heuristic score. Pure. Every term carries its D9 "ignored when" rule. A
 * guarded option gets nothing: the safety layer owns it.
 */
export function intentTerm(o: LegalOption, dp: DecisionPoint, view: PlayerView, r: ResolvedIntent): number {
  if (guardReason(o, view) !== null) return 0;
  const me = view.you;
  const T = INTENT_TERMS;
  // What the view shows: a bleed or referendum that ousts the seat, a diablerie
  // at it, a blood hunt on its minion. The "would burn" window is asked of every
  // seat in turn and the view does not say whose minion it is, and a burn in
  // combat (an ally at the end of its life) is not shown before it happens, so
  // neither counts (docs/ai-turn-intent-design.md §2).
  const loss = imminentOwnLoss(view);
  let t = 0;

  const inMinionPhase = dp.window === "turn.minion";
  switch (o.kind) {
    case "takeAction":
    case "useEntryAction":
    case "playCard": {
      // An action by one of the seat's minions.
      const minion = o.kind === "playCard" ? (inMinionPhase ? o.minion : null) : o.minion;
      if (minion) {
        if (r.reserve.has(minion)) t += T.reserve;
        else {
          const preferred = r.actors.get(minion);
          if (preferred !== undefined) {
            const kind = o.kind === "takeAction" ? o.action : o.kind === "playCard" ? "cardEffect" : null;
            t += kind === preferred ? T.actorPreferred : T.actorAny;
          }
        }
      }
      if (o.kind === "playCard") {
        const name = norm(o.name);
        if (r.avoid.has(name) && loss === null) t += T.avoid;
        if (r.hold.has(name) && loss === null && !ousts(o, view) && !othersMove(view)) t += T.hold;
      }
      if (r.pressureTarget !== null && targetSeatOf(o, view) === r.pressureTarget) t += T.pressure;
      return t;
    }

    case "transferToVampire":
    case "cryptDraw":
    case "mergeVampire": {
      // The pool floor outranks the influence target.
      if (r.poolFloor !== null && poolOf(view) - poolCostOf(o, me) < r.poolFloor) return T.poolFloor;
      if (o.kind === "transferToVampire" && r.influenceTarget !== null && o.minion === r.influenceTarget) t += T.influenceTarget;
      return t;
    }

    case "declareBlock":
      return blockTerm(view, r);

    case "castVote": {
      if (r.pressureTarget !== null && voteEffectOn(o, view, r.pressureTarget) < 0) t += T.pressure;
      for (const s of r.support) if (voteEffectOn(o, view, s) > 0) t += T.vote;
      for (const s of r.oppose) if (voteEffectOn(o, view, s) > 0) t -= T.vote;
      return t;
    }

    default:
      return 0;
  }
}

/** The play would take the prey's pool to zero. */
function ousts(o: Play, view: PlayerView): boolean {
  const prey = preyOf(view, view.you);
  if (prey === null) return false;
  const pool = view.seats.find((s) => s.id === prey)?.pool ?? Infinity;
  let hit = 0;
  for (const e of o.effects ?? []) if (e.tag === "bleed" || e.tag === "poolDrain") hit += e.amount ?? 0;
  return hit >= pool;
}

function blockTerm(view: PlayerView, r: ResolvedIntent): number {
  const p = r.blockPolicy;
  const a = view.action;
  if (p === null || !a) return 0;
  // The block that stops the seat's own oust is not for the policy to veto.
  if (a.target === view.you && a.kind === "bleed" && (a.bleed ?? 1) >= poolOf(view)) return 0;
  const rel = relationTo(view, view.you, a.actingSeat);
  const allowed =
    p.from === "any" ? true
    : p.from === "none" ? false
    : p.from === "neighbours" ? rel === "prey" || rel === "predator"
    : rel === p.from;
  if (!allowed) return INTENT_TERMS.blockExcluded;
  // No bonus for a bleed that is below the policy's minimum.
  if (a.kind === "bleed" && p.minBleed > 0 && (a.bleed ?? 1) < p.minBleed) return 0;
  return INTENT_TERMS.blockAllowed;
}

// ---------------------------------------------------------------------------
// The agent
// ---------------------------------------------------------------------------

export interface TacticianOptions extends HeuristicOptions {
  /** The "changes nothing" gate (D10): its own switch, off by default. */
  gate?: boolean;
  /** Needed by the gate, which simulates. */
  registry?: HandlerRegistry;
  /** Cards the playbook marks for cycling: the gate leaves them alone. */
  cycling?: ReadonlySet<string>;
  /** An intent re-adopted at the first decision of every own turn: for benches and
   *  tests with hand-written plans. A strategist adopts its own instead. */
  standingIntent?: Intent;
}

/** What the gate cost and found, for the report. */
export interface GateStats {
  /** Every decision the agent was asked, the gate on or off. */
  asked: number;
  /** Decisions in which the gate looked at a playable card. */
  decisions: number;
  /** Plays simulated (each is two simulations of the play and the shared passes). */
  plays: number;
  /** Out-of-turn decisions passed because nothing would change. */
  passes: number;
  /** Plays found to change nothing, and so scored below pass. */
  nothing: number;
  /** Plays the comparison could not weigh. */
  unknown: number;
  /** Milliseconds spent in the gate. */
  ms: number;
}

export class IntentTactician extends HeuristicAgent {
  /** It tracks the round at every decision (`tick`), so it is never skipped. */
  override get singleOptionPure(): boolean {
    return false;
  }

  /** The intent in force, or null. */
  intent: Intent | null = null;
  readonly gateStats: GateStats = { asked: 0, decisions: 0, plays: 0, passes: 0, nothing: 0, unknown: 0, ms: 0 };
  private gateOn: boolean;
  private readonly registry: HandlerRegistry | undefined;
  private readonly cycling: ReadonlySet<string>;
  private readonly standing: Intent | undefined;
  private adoptedTurn: number | null = null;
  private resolved: { intent: Intent; view: PlayerView; r: ResolvedIntent } | null = null;
  private readonly postureScorers = new Map<Posture, HeuristicAgent>();
  private gated = new Set<string>();
  private gateKey = "";
  private gatePass: string | null = null;

  constructor(opts: TacticianOptions = {}) {
    super(opts);
    this.gateOn = opts.gate === true;
    this.registry = opts.registry;
    this.cycling = opts.cycling ?? new Set();
    this.standing = opts.standingIntent;
    if (this.gateOn && !this.registry) throw new Error("the gate simulates, so it needs a registry");
  }

  /** Adopt `intent`: it stays in force until this seat's next turn starts or a new one replaces it. */
  adopt(intent: Intent, masked?: GameState): void {
    this.intent = intent;
    this.adoptedTurn = masked ? (turnOfState(masked)?.turn ?? null) : null;
    this.resolved = null;
  }

  clearIntent(): void {
    this.intent = null;
    this.adoptedTurn = null;
    this.resolved = null;
  }

  get gateEnabled(): boolean {
    return this.gateOn;
  }

  setGate(on: boolean): void {
    if (on && !this.registry) throw new Error("the gate simulates, so it needs a registry");
    this.gateOn = on;
  }

  reset(): void {
    this.clearIntent();
    this.gated = new Set();
    this.gateKey = "";
    this.gatePass = null;
  }

  /** An expired intent influences nothing: it ends where this seat's next turn begins. */
  private tick(view: PlayerView, masked: GameState | undefined): void {
    const turn = masked ? turnOfState(masked) : null;
    if (this.standing && turn && turn.seat === view.you && (this.adoptedTurn === null || turn.turn > this.adoptedTurn)) {
      this.adopt(this.standing, masked);
      return;
    }
    // Adopted without a masked state: the first decision that has one stamps the turn.
    if (this.intent && turn && this.adoptedTurn === null) {
      this.adoptedTurn = turn.turn;
      return;
    }
    if (this.intent && turn && this.adoptedTurn !== null && turn.seat === view.you && turn.turn > this.adoptedTurn) {
      this.clearIntent();
    }
  }

  private resolve(view: PlayerView): ResolvedIntent | null {
    if (!this.intent) return null;
    // Resolved per decision: a minion may have burned since the last one.
    if (this.resolved && this.resolved.view === view && this.resolved.intent === this.intent) return this.resolved.r;
    const r = resolveIntent(this.intent, view);
    this.resolved = { intent: this.intent, view, r };
    return r;
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    this.tick(view, masked);
    this.gateStats.asked++;
    const passId = this.cheapPass(dp, options, view, masked);
    if (passId !== null) return passId;
    return super.decide(dp, options, view);
  }

  /**
   * The gate's cheap path (D10, D11): the id of pass when this decision is out
   * of turn and no playable card would change anything, else null. A strategist
   * asks this BEFORE any request, so such a decision costs no model call. It
   * also notes, for `score`, the cards that change nothing. Always null with
   * the gate off. The answer is kept for the decision it was made for, so
   * `decide` after `cheapPass` simulates once.
   */
  cheapPass(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked: GameState | undefined): string | null {
    if (!this.gateOn || !masked) {
      this.gated = new Set();
      return null;
    }
    const key = `${dp.seq}:${view.you}:${masked.eventLog.length}`;
    if (this.gateKey !== key) {
      const started = performance.now();
      this.gateKey = key;
      this.gated = new Set();
      this.gatePass = this.runGate(dp, options, view, masked);
      this.gateStats.ms += performance.now() - started;
    }
    return this.gatePass;
  }

  score(o: LegalOption, dp: DecisionPoint, view: PlayerView): number {
    const r = this.resolve(view);
    const posture = r?.posture ?? null;
    let s = posture === null ? super.score(o, dp, view) : this.postureScorer(posture).score(o, dp, view);
    if (r !== null) {
      const t = intentTerm(o, dp, view, r);
      if (t !== 0) s += t;
    }
    if (this.gated.has(o.id)) s = Math.min(s, this.w.pass - INTENT_TERMS.gate);
    return s;
  }

  private postureScorer(posture: Posture): HeuristicAgent {
    let a = this.postureScorers.get(posture);
    if (!a) {
      a = new HeuristicAgent({ weights: postureWeights(this.w, posture) });
      this.postureScorers.set(posture, a);
    }
    return a;
  }

  /**
   * The gate. Returns the id of pass when the decision is out of turn and no
   * playable card would change anything; otherwise null, with the cards that
   * change nothing noted in `gated` for `score`.
   */
  private runGate(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked: GameState): string | null {
    const pass = options.find((o) => o.kind === "pass");
    if (!pass || !dp.options.some((o) => o.kind === "pass")) return null;
    const plays = options.filter((o): o is Play => o.kind === "playCard");
    if (plays.length === 0) return null;
    const turn = turnOfState(masked);
    const outOfTurn = turn !== null && turn.seat !== view.you;
    // Only pass and cards: a block, a vote or a strike is not "a card that changes nothing".
    const onlyCards = options.every((o) => o.kind === "pass" || o.kind === "playCard");
    this.gateStats.decisions++;
    const shared = new Map<Horizon, Simulated>();
    let everyNothing = true;
    for (const p of plays) {
      if (this.cycling.has(p.name)) {
        everyNothing = false;
        continue;
      }
      this.gateStats.plays++;
      const verdict = judgePlay(masked, dp, p, this.registry!, shared);
      if (verdict === "nothing") {
        this.gateStats.nothing++;
        this.gated.add(p.id);
      } else {
        everyNothing = false;
        if (verdict === "unknown") this.gateStats.unknown++;
        // Out of turn one card that matters settles it; in turn every card is scored.
        if (outOfTurn && onlyCards) return null;
      }
    }
    if (outOfTurn && onlyCards && everyNothing) {
      this.gateStats.passes++;
      return pass.id;
    }
    return null;
  }
}

/** Is this agent, under any wrapper, a tactician? For the benches that read its counters. */
export function tacticianOf(agent: Agent): IntentTactician | null {
  const inner = (agent as { inner?: Agent }).inner ?? agent;
  return inner instanceof IntentTactician ? inner : null;
}
