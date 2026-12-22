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
}

export type MinionRole = "acting" | "blocking" | "target" | "opposing";

/**
 * Where "this action" begins in the log: its own announcement. If there
 * is no action (a combat begun by a card, a vote with nothing under it)
 * the combat's start stands in, so the zone is never filled with cards
 * from the turn before.
 */
function startOfPlay(state: GameState): number {
  const log = state.eventLog;
  const af = state.frames.find((f) => f.kind === "action");
  if (af && af.kind === "action") {
    for (let i = log.length - 1; i >= 0; i--) {
      const ev = log[i]!;
      if (ev.type === "ActionAnnounced" && ev.actionId === af.actionId) return i + 1;
    }
  }
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf && cf.kind === "combat") {
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i]!.type === "CombatBegan") return i + 1;
    }
  }
  return log.length;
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
      });
    }
  }
  return played.map((c) => ({ ...c, cancelled: cancelled.has(c.cardId) }));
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
