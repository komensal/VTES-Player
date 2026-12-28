/**
 * THE ACTIVE-CARDS ZONE — what a table would show you without being asked.
 *
 * Across a real table the player who acts points at the vampire doing it,
 * the player who blocks points at theirs, and every card played into the
 * action or the fight stays face up in the middle until it is over. The
 * on-screen table used to hide all of that in the log: the card flashed
 * through the stack and was gone, and "who is blocking?" was a line of
 * text.
 *
 * Everything here is a PURE READ of the event log and the frames. It adds
 * nothing to the game state and nothing to the engine, so it cannot change
 * a rule — and it leaks nothing: a played card is face up on a table, the
 * blocker and the target are announced aloud.
 */

import type { GameEvent, GameState, MinionId, SeatId } from "../engine/state.ts";
import { minionName, narrate } from "./narrate.ts";

/** One card that is still part of the action or the combat being played. */
export interface ActiveCard {
  cardId: string;
  name: string;
  seat: SeatId;
  minion: MinionId | null;
  mode: string | null;
  discipline: string | null;
  /** Said to be aimed at someone (a combat card's opposing minion). */
  target: string | null;
  /** Cancelled after it was played — kept visible, struck through. */
  cancelled: boolean;
  /** What it did to the fight that the engine recorded, short: "+2 STR". */
  effects: string[];
  /** A card played from the hand, a card in play USED (equipment, ally,
   *  master), or one of the built-in fight moves. */
  kind: "card" | "ability" | "maneuver" | "press";
}

/** Effects that belong to the use right before them. A strength change is
 *  credited by name below, so it is not repeated here. */
const ATTACH_TO_LAST = new Set<string>([
  "DamagePrevented",
  "DamageMended",
  "BloodBurned",
  "BloodGained",
  "CountersChanged",
  "RangeSet",
]);

/** The action being played (or just played): what it is and what it did. */
export interface ActiveAction {
  kind: string;
  /** The action card's name, when it is a card's action. */
  cardName: string | null;
  acting: MinionId;
  seat: SeatId;
  target: string | null;
  effects: string[];
}

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);


export type MinionRole = "acting" | "blocking" | "target" | "opposing";

/**
 * Where "this action" begins in the log: its own announcement. If there
 * is no action (a combat begun by a card, a vote with nothing under it)
 * the combat's start stands in, so the zone is never filled with cards
 * from the turn before.
 */
function startOfPlay(state: GameState): number {
  return scope(state)?.from ?? state.eventLog.length;
}

/**
 * What the zone is showing: the action or combat IN PROGRESS (`live`), or,
 * once it is over, the LAST action of this turn — kept on screen until the
 * next action starts or the turn changes, so that what was prevented, burned
 * or played in the fight just finished is not gone the moment it ends.
 */
export function scope(state: GameState): { from: number; live: boolean } | null {
  const log = state.eventLog;
  const af = state.frames.find((f) => f.kind === "action");
  if (af && af.kind === "action") {
    for (let i = log.length - 1; i >= 0; i--) {
      const ev = log[i]!;
      if (ev.type === "ActionAnnounced" && ev.actionId === af.actionId) {
        return { from: i + 1, live: true };
      }
    }
  }
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf && cf.kind === "combat") {
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i]!.type === "CombatBegan") return { from: i + 1, live: true };
    }
  }
  // Nothing in progress: the last action announced since this turn began.
  for (let i = log.length - 1; i >= 0; i--) {
    const type = log[i]!.type;
    if (type === "TurnBegan") return null;
    if (type === "ActionAnnounced") return { from: i + 1, live: false };
  }
  return null;
}

/** Events that change what a fight is worth, shown in the zone as plain
 *  sentences — prevention, damage, mending, blood burned, counters spent. */
const EFFECT_EVENTS = new Set<string>([
  "DamageInflicted",
  "DamagePrevented",
  "DamageMended",
  "BloodBurned",
  "BloodGained",
  "CountersChanged",
  "StrengthSet",
  "CombatStrengthChanged",
  "RangeSet",
  "StealthModified",
  "InterceptModified",
  "ActionInterceptModified",
]);

/**
 * The effects of the action or fight, oldest first, in the log's own
 * words. There is no event that says WHICH ability caused a prevention, so
 * this does not pretend to: an ability that burns blood and the prevention
 * that follows stand next to each other, in order.
 */
export function activeEffects(state: GameState): string[] {
  const sc = scope(state);
  if (!sc) return [];
  const out: string[] = [];
  for (let i = sc.from; i < state.eventLog.length; i++) {
    const ev = state.eventLog[i]!;
    if (!EFFECT_EVENTS.has(ev.type)) continue;
    const line = narrate(ev, state);
    if (line) out.push(line.text);
  }
  return out;
}

/**
 * Every card played since the action (or combat) began, oldest first.
 * A card the engine reports as cancelled stays in the list so a player can
 * see WHAT was cancelled, and is marked.
 */
export function activeCards(state: GameState): ActiveCard[] {
  const from = startOfPlay(state);
  const cancelled = new Set<string>();
  const played: ActiveCard[] = [];
  for (let i = from; i < state.eventLog.length; i++) {
    const ev: GameEvent = state.eventLog[i]!;
    if (ev.type === "CardCanceled") cancelled.add(ev.cardId);
    if (ev.type === "CardPlayed") {
      played.push({
        cardId: ev.cardId,
        name: ev.name,
        seat: ev.seat,
        minion: ev.minion ?? null,
        mode: ev.mode ?? null,
        discipline: ev.discipline ?? null,
        target: ev.target ?? null,
        cancelled: false,
        effects: [],
        kind: "card",
      });
    }
    // A card in play used, or a built-in move: its own entry, and whatever
    // follows it (prevention, blood burned, the range moving) is shown ON it
    // — the owner's "Opikun prevented damage" with no card to point at.
    if (ev.type === "AbilityUsed") {
      played.push({
        cardId: `${ev.cardId}#${i}`, name: ev.name, seat: ev.seat, minion: ev.minion,
        mode: null, discipline: null, target: null, cancelled: false, effects: [], kind: "ability",
      });
    }
    if (ev.type === "ManeuverUsed") {
      played.push({
        cardId: `maneuver#${i}`, name: "Maneuver", seat: ev.seat, minion: ev.minion,
        mode: null, discipline: null, target: null, cancelled: false, effects: [], kind: "maneuver",
      });
    }
    if (ev.type === "PressUsed") {
      played.push({
        cardId: `press#${i}`, name: ev.toContinue ? "Press to continue" : "Press to end", seat: ev.seat,
        minion: null, mode: null, discipline: null, target: null, cancelled: false, effects: [], kind: "press",
      });
    }
    if (ATTACH_TO_LAST.has(ev.type)) {
      const last = played[played.length - 1];
      if (last && last.kind !== "card") {
        const line = narrate(ev, state);
        if (line) last.effects.push(line.text.replace(/\.$/, ""));
      }
    }
    // A strength change is credited to the latest card of that name.
    if (ev.type === "CombatStrengthChanged") {
      const owner = [...played].reverse().find((c) => c.name === ev.source);
      if (owner) owner.effects.push(`${signed(ev.delta)} STR (${minionName(state, ev.minion)})`);
    }
  }
  return played.map((c) => ({ ...c, cancelled: cancelled.has(c.cardId) }));
}

/**
 * The action itself, as a thing on the table: its kind, who does it, whom it
 * is aimed at, and any strength it gave (an action card's own rider, which no
 * CardPlayed event carries). Null when no action is in scope.
 */
export function activeAction(state: GameState): ActiveAction | null {
  const sc = scope(state);
  if (!sc) return null;
  const start = state.eventLog[sc.from - 1];
  if (!start || start.type !== "ActionAnnounced") return null;
  const effects: string[] = [];
  for (let i = sc.from; i < state.eventLog.length; i++) {
    const ev = state.eventLog[i]!;
    if (ev.type === "CombatStrengthChanged" && start.cardName && ev.source === start.cardName) {
      effects.push(`${signed(ev.delta)} STR (${minionName(state, ev.minion)})`);
    }
  }
  return {
    kind: start.actionKind,
    cardName: start.cardName ?? null,
    acting: start.acting,
    seat: start.seat,
    target: start.target ?? null,
    effects,
  };
}

/**
 * Who is doing what RIGHT NOW, by minion id: the one acting, the one
 * attempting or making the block, the one the action is aimed at, and the
 * other fighter in a combat. A minion can be only one of these at a time,
 * and the order below is the order of precedence when the engine's frames
 * overlap (a block attempt sits on top of its action).
 */
export function minionRoles(state: GameState): Map<MinionId, MinionRole> {
  const roles = new Map<MinionId, MinionRole>();
  const af = state.frames.find((f) => f.kind === "action");
  if (af && af.kind === "action") {
    roles.set(af.acting, "acting");
    // The announced target minion, when the action names one.
    for (let i = state.eventLog.length - 1; i >= 0; i--) {
      const ev = state.eventLog[i]!;
      if (ev.type === "ActionAnnounced" && ev.actionId === af.actionId) {
        if (ev.targetMinion) roles.set(ev.targetMinion, "target");
        break;
      }
    }
  }
  const ba = state.frames.find((f) => f.kind === "blockAttempt");
  if (ba && ba.kind === "blockAttempt") roles.set(ba.blocker, "blocking");
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf && cf.kind === "combat") {
    // In a combat the blocker is the opposing minion of a blocked action.
    roles.set(cf.acting, "acting");
    roles.set(cf.opposing, cf.fromBlock ? "blocking" : "opposing");
  }
  return roles;
}

/** A combat step in words a player says out loud. */
export function combatStepLabel(step: string): string {
  switch (step) {
    case "beforeRange":
      return "before range";
    case "range":
      return "choosing range";
    case "beforeStrikes":
      return "before strikes";
    case "chooseStrike":
      return "choosing strikes";
    case "beforeResolution":
      return "before the strikes land";
    case "damageResolution":
      return "damage and prevention";
    case "wouldGoTorpor":
      return "torpor check";
    case "afterStrikeDamage":
      return "after damage";
    case "grantAdditionalStrikes":
      return "additional strikes";
    case "press":
      return "press or end";
    case "endOfRound":
      return "end of round";
    default:
      return step;
  }
}

/** An action step in words a player says out loud. */
export function actionStepLabel(step: string): string {
  switch (step) {
    case "announce":
      return "just announced";
    case "A":
      return "blocks may be declared";
    case "B":
      return "a block is being attempted";
    case "C":
      return "no block — about to resolve";
    case "blocked":
      return "blocked";
    case "afterResolution":
      return "just resolved";
    default:
      return step;
  }
}

/**
 * Whom an option is about, for lighting them up on the table while the
 * pointer is over its button.
 *
 * `actors` are the minions that would DO it (the vampire playing the card,
 * taking the action, blocking); `targets` are the minions it is aimed at.
 * Read off the option's own fields — never parsed out of its id — and a
 * parameter counts as a target only when its value really is a minion on the
 * table, so a "mode" or an amount cannot light the wrong card up.
 */
export function highlightsFor(
  option: { kind: string; minion?: unknown; targetMinion?: unknown; params?: unknown },
  state: GameState,
): { actors: MinionId[]; targets: MinionId[]; seats: string[] } {
  const known = new Set<string>();
  const seatIds = new Set(state.seats.map((s) => s.id));
  // A Methuselah the option is aimed at (Redirection's new target, a bleed's prey): their whole mat lights.
  const seats: string[] = [];
  for (const seat of state.seats) {
    for (const m of seat.minions) known.add(m.id);
    for (const u of seat.uncontrolled) known.add(u.card.id);
  }
  const actors: MinionId[] = [];
  const targets: MinionId[] = [];
  if (typeof option.minion === "string" && known.has(option.minion)) actors.push(option.minion);
  if (typeof option.targetMinion === "string" && known.has(option.targetMinion)) {
    targets.push(option.targetMinion);
  }
  if (option.params && typeof option.params === "object") {
    for (const v of Object.values(option.params as Record<string, unknown>)) {
      if (typeof v !== "string") continue;
      for (const part of v.split(",")) {
        if (known.has(part) && !actors.includes(part) && !targets.includes(part)) targets.push(part);
        else if (seatIds.has(part) && !seats.includes(part)) seats.push(part);
      }
    }
  }
  // A block is aimed at whoever is acting.
  if (option.kind === "declareBlock") {
    const af = state.frames.find((f) => f.kind === "action");
    if (af && af.kind === "action" && !targets.includes(af.acting)) targets.push(af.acting);
  }
  return { actors, targets, seats };
}
