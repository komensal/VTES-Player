/**
 * THE PLANNER'S CANDIDATE INTENTS (openspec siec-wartosci, D7 step 1;
 * docs/value-network-design.md §7.1).
 *
 * At most `MAX_CANDIDATES` round intents, built from what the seat sees, in
 * PRIOR ORDER: the planner's work budget may cut the list, and a cut must keep
 * the likeliest. The empty intent is always first (the tactician on its own),
 * so a plan is adopted only when it is rated above playing without one, and
 * ties go to the earlier candidate.
 *
 * Order:
 *   0  the empty intent
 *   1-4  the four postures (build, pressure, defend, race)
 *   5-6  pressure and race at the prey
 *   7-8  build toward each of the two best influence targets
 *   9-12  each posture with the best ready blocker held in `reserve`
 *   (defend, build, pressure, race: the cap of 12 drops the last when all exist)
 *
 * Everything here is read from the seat's `PlayerView` (its own minions and
 * uncontrolled region, the ring), so it is the same on any machine and for any
 * hidden card. Every candidate is a valid intent (`validateIntent` keeps it
 * whole): the planner asserts that.
 *
 * Pure: no engine, no registry, no randomness.
 */

import type { PlayerView } from "../../engine/agent.ts";
import type { Intent, Posture } from "../intent.ts";
import { preyOf } from "../seats.ts";

export const MAX_CANDIDATES = 12;

export interface Candidate {
  /** A short stable name for the log: "empty", "build", "race>B", "build+inf:A-u1". */
  label: string;
  intent: Intent;
}

/** The tactician on its own. */
export const EMPTY_INTENT: Intent = { reason: "the tactician on its own" };

/** Own unlocked ready minion best fit to hold back and block: the biggest, then the fullest. */
function bestBlocker(view: PlayerView): string | null {
  const me = view.seats.find((s) => s.id === view.you);
  let best: { id: string; score: number } | null = null;
  for (const m of me?.minions ?? []) {
    if (m.locked || m.inTorpor) continue;
    const score = m.capacity * 100 + m.blood;
    if (!best || score > best.score || (score === best.score && m.id < best.id)) best = { id: m.id, score };
  }
  return best?.id ?? null;
}

/** Own uncontrolled vampires the seat can see, closest to coming out first, then the biggest. */
function influenceTargets(view: PlayerView): string[] {
  const me = view.seats.find((s) => s.id === view.you);
  const rows = (me?.uncontrolled ?? []).flatMap((u) => (u.card ? [{ id: u.card.id, left: u.card.capacity - u.counters, capacity: u.card.capacity }] : []));
  rows.sort((a, b) => a.left - b.left || b.capacity - a.capacity || (a.id < b.id ? -1 : 1));
  return rows.slice(0, 2).map((r) => r.id);
}

export function generateCandidates(view: PlayerView): Candidate[] {
  const out: Candidate[] = [{ label: "empty", intent: { ...EMPTY_INTENT } }];
  const postures: Posture[] = ["build", "pressure", "defend", "race"];
  for (const posture of postures) out.push({ label: posture, intent: { posture, reason: `${posture} the round` } });

  const prey = preyOf(view, view.you);
  if (prey !== null) {
    for (const posture of ["pressure", "race"] as const) {
      out.push({ label: `${posture}>${prey}`, intent: { posture, pressureTarget: prey, reason: `${posture} at ${prey}` } });
    }
  }
  for (const id of influenceTargets(view)) {
    out.push({ label: `build+inf:${id}`, intent: { posture: "build", influenceTarget: id, reason: `build toward ${id}` } });
  }
  const blocker = bestBlocker(view);
  if (blocker !== null) {
    for (const posture of ["defend", "build", "pressure", "race"] as const) {
      out.push({ label: `${posture}+reserve:${blocker}`, intent: { posture, reserve: [blocker], reason: `${posture}, ${blocker} stays back to block` } });
    }
  }
  return out.slice(0, MAX_CANDIDATES);
}
