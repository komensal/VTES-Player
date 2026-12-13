/**
 * THE BLUNDER OBSERVER (docs/ai-blunder-detection-design.md §3).
 *
 * One `GameObserver` that runs every detector on every decision of one game
 * and keeps what they find: the hits, the possible card defects, and the
 * counts the rates are computed from. Use one instance per game.
 *
 * The decision-time detectors are pure functions (src/ai/detectors.ts). Three
 * judgments need what happened AFTER the decision, and live here:
 *
 *  - `card-without-effect` is judged at decision time (the one-ply comparison
 *    of src/ai/one-ply.ts on the masked state), then CONFIRMED when the card
 *    resolves: it resolved, and no other seat answered it with a non-pass.
 *  - `permanent-never-used` needs the whole game.
 *  - The card-defect list follows each card from its play to the end of its
 *    life (src/ai/event-class.ts).
 *
 * Nothing here touches the game it watches: it reads records and events,
 * clones the masked state to simulate, and holds no RNG.
 */

import type { PlayerView } from "../engine/agent.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { LegalOption } from "../engine/options.ts";
import type { GameEvent, GameState, SeatId } from "../engine/state.ts";
import { DECISION_DETECTORS, SEVERITY, type DetectorKind, type Hit } from "./detectors.ts";
import { CardLifeTracker, effectEventsOf, isInert, roleOf, type CardLife } from "./event-class.ts";
import { comparePlayWithPass } from "./one-ply.ts";
import { positionOf, type DecisionRecord, type GameContext, type GameObserver, type OutcomeRecord, type Position } from "./observe.ts";
import { preyOf } from "./seats.ts";

/** A permanent counts as unused when its use was offered in this many turns. */
export const PERMANENT_OFFER_TURNS = 3;

/**
 * Effects that only matter if another seat answers: they change what a block
 * or a strike could do. The one-ply settle has every seat pass, so a card
 * whose only visible effects are these cannot be judged by it — the stealth
 * that stopped a block and the stealth that was never needed look the same
 * when nobody blocks. Such a card is not reported.
 */
const ANSWER_DEPENDENT: ReadonlySet<string> = new Set([
  "StealthModified",
  "TurnStealthGained",
  "InterceptModified",
  "ActionInterceptModified",
  "BlockCostImposed",
  "DamagePrevented",
]);

/** Effect families the one-ply comparison cannot weigh: see `decision`. */
const UNJUDGED_TAGS: ReadonlySet<string> = new Set([
  "wake", "intercept", "stealth", "prevent", "deny", "board", "search",
]);

/** A card that resolved with no effect event anywhere in its life. */
export interface Defect {
  name: string;
  seat: SeatId;
  turn: number;
  position: Position;
}

export interface SeatCount {
  /** Decisions with more than one option: the choices the seat actually made. */
  choices: number;
  /** Of those, made by a fallback after a provider failure. */
  fallbacks: number;
}

export interface BlunderObserverOptions {
  registry: HandlerRegistry;
  /** Cards the playbook marks for cycling: playing them for nothing is the plan. */
  cycling?: ReadonlySet<string>;
  /** Turn the one-ply comparison off (a run that only wants the cheap detectors). */
  onePly?: boolean;
}

interface Pending {
  position: Position;
  seat: SeatId;
  turn: number;
  name: string;
  label: string;
  fallback: boolean;
  responded: boolean;
}

interface PlayInfo {
  position: Position;
  seat: SeatId;
  turn: number;
  name: string;
}

interface Offered {
  name: string;
  seat: SeatId;
  turns: Set<number>;
  used: number;
  last: { position: Position; turn: number; label: string; fallback: boolean };
}

export function turnOf(state: GameState): number {
  for (const f of state.frames) if (f.kind === "turn") return f.turnNumber;
  return 0;
}

function labelOf(rec: DecisionRecord): string {
  return rec.options.find((o) => o.id === rec.chosen)?.label ?? rec.chosen;
}

function sourceOf(o: LegalOption): string | null {
  return o.kind === "useAbility" || o.kind === "useEntryAction" ? o.source : null;
}

/** The name of a card in play, found on the board the seat can see. */
function permanentName(view: PlayerView, id: string): string {
  for (const s of view.seats) {
    for (const p of s.permanents) if (p.card.id === id) return p.card.name;
    for (const m of s.minions) for (const p of m.attached) if (p.card.id === id) return p.card.name;
  }
  return id;
}

export class BlunderObserver implements GameObserver {
  readonly hits: Hit[] = [];
  readonly defects: Defect[] = [];
  /** Choices made, per seat. */
  readonly counts = new Map<SeatId, SeatCount>();
  /** Plays the one-ply comparison could not judge (a failed simulation). */
  onePlyUnknown = 0;
  /** Plays it did judge. */
  onePlyJudged = 0;

  private readonly tracker = new CardLifeTracker();
  private readonly pending = new Map<string, Pending>();
  private readonly plays = new Map<string, PlayInfo>();
  private readonly offered = new Map<string, Offered>();
  private readonly seen = new Set<string>();

  constructor(private readonly opts: BlunderObserverOptions) {}

  decision(rec: DecisionRecord): void {
    const turn = turnOf(rec.masked);
    if (rec.options.length > 1) {
      const c = this.counts.get(rec.seat) ?? { choices: 0, fallbacks: 0 };
      c.choices++;
      if (rec.fallback) c.fallbacks++;
      this.counts.set(rec.seat, c);
    }

    // A seat other than the card's owner answering with something other than
    // a pass is a response to every card still on the table.
    const chosen = rec.options.find((o) => o.id === rec.chosen);
    if (chosen && chosen.kind !== "pass") {
      for (const p of this.pending.values()) if (p.seat !== rec.seat) p.responded = true;
    }

    for (const d of DECISION_DETECTORS) {
      const message = d.judge(rec);
      if (message !== null) this.hit(d.kind, rec, turn, message);
    }

    this.watchPermanents(rec, turn, chosen);

    if (chosen?.kind === "playCard") {
      const position = positionOf(rec);
      this.plays.set(chosen.card, { position, seat: rec.seat, turn, name: chosen.name });
      // Cards whose worth lies in what ANOTHER seat does next are not judged
      // by a comparison in which every seat passes (a wake, intercept, stealth,
      // prevention or "cannot block" matters only to a blocker, striker or
      // opponent's card that may never come), nor are "board" and "search",
      // the engine's catch-all tags: what such a card does may live in a hidden
      // zone (Family Gathering peeks at the crypt), which the masked state shows
      // as a size. Not judged, rather than guessed.
      const unseeable = (chosen.effects ?? []).some((e) => UNJUDGED_TAGS.has(e.tag));
      if (this.opts.onePly !== false && !unseeable && !this.opts.cycling?.has(chosen.name)) {
        const r = comparePlayWithPass(rec.masked, rec.dp, chosen, this.opts.registry);
        if (r.same === null) this.onePlyUnknown++;
        else this.onePlyJudged++;
        if (r.same === true) {
          this.pending.set(chosen.card, {
            position,
            seat: rec.seat,
            turn,
            name: chosen.name,
            label: chosen.label,
            fallback: rec.fallback,
            responded: false,
          });
        }
      }
    }
  }

  outcome(out: OutcomeRecord): void {
    const rec = out.decision;
    for (const e of out.events) {
      this.checkBleedTarget(rec, e);
      for (const life of this.tracker.feed(e)) this.lifeEnded(life);
    }
  }

  end(_context: GameContext, _state: Readonly<GameState>): void {
    for (const life of this.tracker.flush()) this.lifeEnded(life);
    for (const o of this.offered.values()) {
      if (o.used > 0 || o.turns.size < PERMANENT_OFFER_TURNS) continue;
      this.push("permanent-never-used", o.last.position, o.seat, o.last.turn, o.last.label, o.last.fallback,
        `${o.name} could be used in ${o.turns.size} different turns and never was`);
    }
  }

  /** Hits that count towards the exam. */
  get blunders(): Hit[] {
    return this.hits.filter((h) => h.severity === "blunder");
  }

  private hit(kind: DetectorKind, rec: DecisionRecord, turn: number, message: string): void {
    this.push(kind, positionOf(rec), rec.seat, turn, labelOf(rec), rec.fallback, message);
  }

  private push(
    kind: DetectorKind,
    position: Position,
    seat: SeatId,
    turn: number,
    chosenLabel: string,
    fallback: boolean,
    message: string,
  ): void {
    // One finding per decision and kind: a vote cast from three sources is one mistake.
    const key = `${kind}@${position.commandIndex}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.hits.push({ kind, severity: SEVERITY[kind], seat, turn, message, chosenLabel, fallback, position });
  }

  private watchPermanents(rec: DecisionRecord, turn: number, chosen: LegalOption | undefined): void {
    const once = new Set<string>();
    for (const o of rec.options) {
      const source = sourceOf(o);
      if (source === null || once.has(source)) continue;
      once.add(source);
      // A vampire's own granted action is not a permanent.
      if (rec.view.seats.some((s) => s.minions.some((m) => m.id === source))) continue;
      const key = `${rec.seat}|${source}`;
      const entry = this.offered.get(key) ?? {
        name: permanentName(rec.view, source),
        seat: rec.seat,
        turns: new Set<number>(),
        used: 0,
        last: { position: positionOf(rec), turn, label: labelOf(rec), fallback: rec.fallback },
      };
      entry.turns.add(turn);
      entry.last = { position: positionOf(rec), turn, label: labelOf(rec), fallback: rec.fallback };
      this.offered.set(key, entry);
    }
    const used = chosen ? sourceOf(chosen) : null;
    if (used !== null) {
      const entry = this.offered.get(`${rec.seat}|${used}`);
      if (entry) entry.used++;
    }
  }

  /** A bleed announced at a seat that is not the bleeder's prey. */
  private checkBleedTarget(rec: DecisionRecord, e: GameEvent): void {
    if (e.type !== "ActionAnnounced" || e.actionKind !== "bleed" || e.seat !== rec.seat) return;
    if (e.target === null || e.target === rec.seat) return;
    if (e.target === preyOf(rec.view, rec.seat)) return;
    this.hit("bleed-not-prey", rec, turnOf(rec.masked), `bled ${e.target}, not its prey`);
  }

  private lifeEnded(life: CardLife): void {
    const pending = this.pending.get(life.cardId);
    if (pending) {
      this.pending.delete(life.cardId);
      const effects = effectEventsOf(life.events, life);
      const onlyAnswerDependent = effects.length > 0 && effects.every((e) => ANSWER_DEPENDENT.has(e.type));
      if (life.resolved && !life.canceled && !pending.responded && !onlyAnswerDependent) {
        this.push("card-without-effect", pending.position, pending.seat, pending.turn, pending.label, pending.fallback,
          `${pending.name} resolved and playing it was no different from passing (nobody answered it)`);
      }
    }
    if (isInert(life)) {
      const play = this.plays.get(life.cardId);
      if (play) this.defects.push({ name: life.name, seat: play.seat, turn: play.turn, position: play.position });
    }
    this.plays.delete(life.cardId);
  }
}

/** Is this event type one that only matters if another seat answers? */
export function isAnswerDependent(type: string): boolean {
  return ANSWER_DEPENDENT.has(type) && roleOf(type) === "effect";
}
