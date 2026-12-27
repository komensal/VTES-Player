/**
 * THE ONE PLACE A SELF-HARMING MOVE IS DEFINED (docs/ai-safety-guards-design.md).
 *
 * Three rules a second-league player never breaks, asked of every bot kind
 * through the same pure predicate instead of one private copy per bot:
 *
 *  - never diablerise a vampire your own seat controls;
 *  - never vote FOR a referendum that burns your own minion (a blood hunt
 *    on your own diablerist) or that takes your own pool to zero;
 *  - never pay a pool cost that leaves your own pool at zero.
 *
 * Pure and total: it reads the option and the seat's `PlayerView`, nothing
 * else, and an option it does not recognise is simply unguarded. Whether a
 * guarded option may still be CHOSEN (every option is guarded, so the game
 * must go on) is the caller's decision — `SafeAgent` is the one that makes it.
 *
 * The heuristic's own scoring cliffs and `MlAgent`'s `allowed[]` filter ask
 * the helpers below, so there is one place to read (CLAUDE.md, "funnel
 * through one helper"). The heuristic's wider pool FLOOR (`poolFloor`) is a
 * style, not a rule, and stays in its weights.
 */

import type { PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { MinionId, SeatId } from "../engine/state.ts";

export type GuardReason = "own-diablerie" | "own-burn-vote" | "self-oust" | "own-oust-vote";

function numeric(v: string | undefined): number {
  if (v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** The seat that controls a minion on this table, or null when none shows it. */
function controllerOf(view: PlayerView, minion: MinionId | null | undefined): SeatId | null {
  if (!minion) return null;
  for (const s of view.seats) if (s.minions.some((m) => m.id === minion)) return s.id;
  return null;
}

/** Pool the playing seat holds. */
export function poolOf(view: PlayerView, seat: SeatId = view.you): number {
  return view.seats.find((s) => s.id === seat)?.pool ?? 0;
}

/** What a play pays BACK in pool, so a card that costs 1 and returns 3 is
 *  not read as a spend at all (docs/ai-pool-preservation-design.md §3). */
function poolGainOf(o: Extract<LegalOption, { kind: "playCard" }>): number {
  let gain = 0;
  for (const e of o.effects ?? []) if (e.tag === "poolGain") gain += e.amount ?? 0;
  return gain;
}

/**
 * The pool the option takes from the DECIDING seat's own pool, in every
 * shape `LegalOption` carries one. Zero for an option that costs none.
 *
 * Not a price for a policy: the number the oust test needs. `you` is only
 * read by the shape that names seats (referendum terms).
 */
export function poolCostOf(o: LegalOption, you?: SeatId): number {
  // `params` carry three pool costs of their own, whatever the kind: a pool
  // burned by an ability or an answer (Wild Hunt style, graduating from the
  // uncontrolled region), a pool paid to another Methuselah (Extremis Boon's
  // "giving that Methuselah 6 pool") and somebody else's bleed paid for them
  // (Major Boon).
  const fromParams = (p: Record<string, string> | undefined): number =>
    p ? numeric(p["poolBurn"]) + numeric(p["give"]) + numeric(p["pays"]) : 0;
  switch (o.kind) {
    case "playCard": {
      const net = Math.max(0, (o.cost?.pool ?? 0) - poolGainOf(o));
      return net + fromParams(o.params);
    }
    case "useEntryAction":
      return (o.cost?.pool ?? 0) + fromParams(o.params);
    case "useAbility":
      // "burn 1 pool to unlock" (Infernal) carries no number of its own.
      return fromParams(o.params) + (o.params["infernalUnlock"] !== undefined ? 1 : 0);
    case "answerChoice":
      return fromParams(o.params);
    case "transferToVampire":
    case "cryptDraw":
    case "mergeVampire":
      return 1;
    case "influenceOut":
      return o.poolBurn ?? 0;
    case "payToCancel":
      return o.pool;
    case "burnForIntercept":
      return o.currency === "pool" ? 1 : 0;
    case "chooseTerms": {
      // Aiming a referendum at yourself: the engine resolved the declared
      // per-seat deltas onto the option, and negative is a LOSS.
      const delta = you !== undefined ? o.perSeat?.[you] : undefined;
      return delta !== undefined && delta < 0 ? -delta : 0;
    }
    default:
      return 0;
  }
}

/** True when the option would take the seat's own pool to zero or below. */
export function selfOusts(o: LegalOption, view: PlayerView): boolean {
  const cost = poolCostOf(o, view.you);
  return cost > 0 && poolOf(view) - cost <= 0;
}

/** True when this option diablerises a vampire the deciding seat controls. */
export function isOwnDiablerie(o: LegalOption, view: PlayerView): boolean {
  return o.kind === "takeAction" && o.action === "diablerize" && controllerOf(view, o.targetMinion) === view.you;
}

/** The seat whose minion a blood hunt in progress would burn, or null. */
export function bloodHuntTargetSeat(view: PlayerView): SeatId | null {
  const ref = view.referendum;
  if (ref?.variant !== "bloodHunt") return null;
  return controllerOf(view, ref.bloodHuntTarget);
}

/** True when the referendum would burn a minion the deciding seat controls. */
export function referendumBurnsOwnMinion(view: PlayerView): boolean {
  return bloodHuntTargetSeat(view) === view.you;
}

/** True when a referendum's declared per-seat pool effect takes `seat`'s
 *  pool to zero or below. Absent `perSeat` means UNKNOWN, never "no effect". */
export function referendumOustsSeat(view: PlayerView, seat: SeatId): boolean {
  const delta = view.referendum?.perSeat?.[seat];
  return delta !== undefined && delta < 0 && poolOf(view, seat) + delta <= 0;
}

/**
 * Whether the seat is about to lose something it cannot afford to lose, as
 * the table shows it right now: its own ouster (a bleed at it that takes its
 * pool to zero, a referendum that does) or the burning of one of its minions
 * (a diablerie on it, a blood hunt on it). The turn intent's soft
 * prohibitions (avoid, hold) give way to this (openspec boty-2-liga, D9).
 * Pure; absent information is "not imminent", never a guess.
 */
export function imminentOwnLoss(view: PlayerView): "oust" | "burn" | null {
  const me = view.you;
  if (referendumOustsSeat(view, me)) return "oust";
  if (referendumBurnsOwnMinion(view)) return "burn";
  const a = view.action;
  if (a && a.target === me && a.blockedBy === null && a.actingSeat !== me) {
    if (a.kind === "bleed" && (a.bleed ?? 1) >= poolOf(view)) return "oust";
    if (a.kind === "diablerize") return "burn";
  }
  return null;
}

/** Why this option is guarded, or null when it is not. */
export function guardReason(o: LegalOption, view: PlayerView): GuardReason | null {
  if (isOwnDiablerie(o, view)) return "own-diablerie";
  if (o.kind === "castVote" && o.inFavor) {
    if (referendumBurnsOwnMinion(view)) return "own-burn-vote";
    if (referendumOustsSeat(view, view.you)) return "own-oust-vote";
  }
  if (selfOusts(o, view)) return "self-oust";
  return null;
}

/** The guarded options among `options`, by id. Empty when none is. */
export function guardedOptions(
  _dp: DecisionPoint,
  options: readonly LegalOption[],
  view: PlayerView,
): Map<string, GuardReason> {
  const out = new Map<string, GuardReason>();
  for (const o of options) {
    const reason = guardReason(o, view);
    if (reason) out.set(o.id, reason);
  }
  return out;
}

/**
 * The weights that CARRY a self-harm penalty, and the sign each must keep
 * (-1: always a penalty). The tuner may change their MAGNITUDE; the sign is
 * a rule. Enforced where weights are born (`randomWeights`, `mutate`) and
 * where a saved profile comes back (settings parsing).
 */
export const SAFETY_SIGNS: Readonly<Record<string, -1>> = { voteBurnMyMinion: -1 };

/** `weights` with every safety-carrying weight pushed back onto its sign.
 *  Returns the same object, edited, so a caller can use it inline. */
export function enforceSafetySigns<T extends { [key: string]: unknown }>(weights: T): T {
  for (const key of Object.keys(SAFETY_SIGNS)) {
    const v = weights[key];
    if (typeof v === "number" && !(v < 0)) (weights as Record<string, unknown>)[key] = -1;
  }
  return weights;
}
