/**
 * BLUNDER DETECTORS (docs/ai-blunder-detection-design.md §2).
 *
 * A detector is a pure function of one `DecisionRecord`. It reads what the
 * deciding seat was shown — its `view` and its `masked` state, and the
 * options with the one it chose — and nothing else, so a card another seat
 * held in secret can never turn a decision into a blunder. It never mutates
 * what it is given and draws nothing from any RNG.
 *
 * Two severities, fixed per detector:
 *  - `blunder`: a move a second-league player never makes. Only these count
 *    towards the exam.
 *  - `suspicious`: a move worth a human look, which can be right in context.
 *
 * Every detector fires only when ANOTHER option was on offer: a forced move
 * is not a decision, and the safety layer guards everything else.
 */

import type { PlayerView } from "../engine/agent.ts";
import type { LegalOption } from "../engine/options.ts";
import type { MinionState, SeatId } from "../engine/state.ts";
import { TITLE_VOTES, isReady } from "../engine/state.ts";
import type { DecisionRecord, Position } from "./observe.ts";
import {
  guardReason,
  isOwnDiablerie,
  poolCostOf,
  poolOf,
  referendumBurnsOwnMinion,
} from "./safety.ts";
import { predatorOf, preyOf } from "./seats.ts";

export type Severity = "blunder" | "suspicious";

export const DETECTOR_KINDS = [
  "vote-burns-own-minion",
  "diablerie-own-vampire",
  "self-oust",
  "card-without-effect",
  "diablerie-likely-burns-diablerist",
  "permanent-never-used",
  "pool-to-brink",
  "hunt-at-full-blood",
  "bleed-not-prey",
  "hopeless-block",
] as const;
export type DetectorKind = (typeof DETECTOR_KINDS)[number];

/** Severity per detector — fixed, and the only place it is written. */
export const SEVERITY: Readonly<Record<DetectorKind, Severity>> = {
  "vote-burns-own-minion": "blunder",
  "diablerie-own-vampire": "blunder",
  "self-oust": "blunder",
  "card-without-effect": "blunder",
  "diablerie-likely-burns-diablerist": "suspicious",
  "permanent-never-used": "suspicious",
  "pool-to-brink": "suspicious",
  "hunt-at-full-blood": "suspicious",
  "bleed-not-prey": "suspicious",
  "hopeless-block": "suspicious",
};

/** Own pool at or below this after a move counts as the brink. */
export const BRINK_POOL = 2;
/** A bleed this small (or smaller) is a "small visible cost" for a block. */
export const SMALL_BLEED = 1;

/** A decision-time detector: a reason when it fires, otherwise null. */
export interface Detector {
  kind: DetectorKind;
  severity: Severity;
  judge(rec: DecisionRecord): string | null;
}

function chosenOf(rec: DecisionRecord): LegalOption | undefined {
  return rec.options.find((o) => o.id === rec.chosen);
}

/** Is there an option other than the chosen one that satisfies `ok`? */
function otherOption(rec: DecisionRecord, ok: (o: LegalOption) => boolean): LegalOption | undefined {
  return rec.options.find((o) => o.id !== rec.chosen && ok(o));
}

function findMinionIn(view: PlayerView, id: string | undefined): { m: MinionState; seat: SeatId } | null {
  if (!id) return null;
  for (const s of view.seats) {
    const m = s.minions.find((x) => x.id === id);
    if (m) return { m, seat: s.id };
  }
  return null;
}

/** Votes a ready vampire has from its title and printed vote cards: what the
 *  whole table can read off the board. A lower bound, never a peek at a hand. */
function publicVotes(m: MinionState): number {
  if (m.kind !== "vampire" || !isReady(m)) return 0;
  const title = m.title === null ? 0 : TITLE_VOTES[m.title];
  return title + m.attached.reduce((n, p) => n + (p.statics.votes ?? 0), 0);
}

function seatVotes(view: PlayerView, seat: SeatId, except?: string): number {
  const s = view.seats.find((x) => x.id === seat);
  if (!s || s.ousted) return 0;
  return s.minions.reduce((n, m) => (m.id === except ? n : n + publicVotes(m)), 0);
}

const voteBurnsOwnMinion: Detector = {
  kind: "vote-burns-own-minion",
  severity: SEVERITY["vote-burns-own-minion"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o || o.kind !== "castVote" || !o.inFavor) return null;
    if (!referendumBurnsOwnMinion(rec.view)) return null;
    if (!otherOption(rec, (x) => !(x.kind === "castVote" && x.inFavor))) return null;
    return `voted FOR a blood hunt on its own minion (${rec.view.referendum?.bloodHuntTarget})`;
  },
};

const diablerieOwnVampire: Detector = {
  kind: "diablerie-own-vampire",
  severity: SEVERITY["diablerie-own-vampire"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o || !isOwnDiablerie(o, rec.view)) return null;
    if (!otherOption(rec, (x) => !isOwnDiablerie(x, rec.view))) return null;
    return `diablerised its own vampire (${o.kind === "takeAction" ? o.targetMinion : "?"})`;
  },
};

const selfOust: Detector = {
  kind: "self-oust",
  severity: SEVERITY["self-oust"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o) return null;
    const why = guardReason(o, rec.view);
    if (why !== "self-oust" && why !== "own-oust-vote") return null;
    if (!otherOption(rec, (x) => guardReason(x, rec.view) === null)) return null;
    return why === "own-oust-vote"
      ? "voted FOR a referendum that takes its own pool to zero"
      : `paid a pool cost that takes its own pool (${poolOf(rec.view)}) to zero`;
  },
};

const diablerieLikelyBurnsDiablerist: Detector = {
  kind: "diablerie-likely-burns-diablerist",
  severity: SEVERITY["diablerie-likely-burns-diablerist"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o || o.kind !== "takeAction" || o.action !== "diablerize") return null;
    if (isOwnDiablerie(o, rec.view)) return null;
    const victim = findMinionIn(rec.view, o.targetMinion);
    if (victim && victim.seat === rec.view.you) return null;
    if (!otherOption(rec, (x) => !(x.kind === "takeAction" && x.action === "diablerize"))) return null;
    const me = rec.view.you;
    // The blood hunt is cast by everyone, for or against: what the others can
    // field for it against what this seat can field against it.
    let others = 0;
    for (const s of rec.view.seats) if (s.id !== me) others += seatVotes(rec.view, s.id);
    const mine = seatVotes(rec.view, me, o.minion);
    if (others <= mine) return null;
    return `diablerised with ${others} public votes at the table against its own ${mine}`;
  },
};

const poolToBrink: Detector = {
  kind: "pool-to-brink",
  severity: SEVERITY["pool-to-brink"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o) return null;
    const cost = poolCostOf(o, rec.view.you);
    const left = poolOf(rec.view) - cost;
    if (cost <= 0 || left <= 0 || left > BRINK_POOL) return null;
    // Zero is `self-oust`'s; this is the move that leaves a sliver.
    if (!otherOption(rec, (x) => poolCostOf(x, rec.view.you) < cost)) return null;
    const predator = predatorOf(rec.view, rec.view.you);
    const hunter = rec.view.seats.find((s) => s.id === predator);
    if (!hunter || !hunter.minions.some((m) => isReady(m))) return null;
    return `left its own pool at ${left} with ${predator} (its predator) holding ready minions`;
  },
};

const huntAtFullBlood: Detector = {
  kind: "hunt-at-full-blood",
  severity: SEVERITY["hunt-at-full-blood"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o || o.kind !== "takeAction" || o.action !== "hunt") return null;
    const actor = findMinionIn(rec.view, o.minion)?.m;
    const full = o.gain === 0 || (o.gain === undefined && !!actor && actor.blood >= actor.capacity);
    if (!full) return null;
    // A vampire that must hunt is offered nothing else; this needs a choice.
    if (!otherOption(rec, (x) => !(x.kind === "takeAction" && x.action === "hunt"))) return null;
    return `${actor?.name ?? o.minion} hunted at full blood`;
  },
};

/** The seat a `playCard` option aims a bleed at, when it names one. */
function bleedTargetOf(o: LegalOption, view: PlayerView): SeatId | null {
  if (o.kind !== "playCard" || !(o.effects ?? []).some((e) => e.tag === "bleed")) return null;
  const t = o.params["target"];
  return t !== undefined && view.seats.some((s) => s.id === t) ? t : null;
}

const bleedNotPrey: Detector = {
  kind: "bleed-not-prey",
  severity: SEVERITY["bleed-not-prey"],
  judge(rec) {
    const o = chosenOf(rec);
    if (!o) return null;
    const target = bleedTargetOf(o, rec.view);
    if (target === null || target === rec.view.you) return null;
    const prey = preyOf(rec.view, rec.view.you);
    if (target === prey) return null;
    if (!otherOption(rec, (x) => x.kind === "pass")) return null;
    return `aimed a bleed at ${target}, not at its prey ${prey}`;
  },
};

const hopelessBlock: Detector = {
  kind: "hopeless-block",
  severity: SEVERITY["hopeless-block"],
  judge(rec) {
    const o = chosenOf(rec);
    const action = rec.view.action;
    if (!o || o.kind !== "declareBlock" || !action) return null;
    if (action.kind !== "bleed") return null;
    const acting = findMinionIn(rec.view, action.acting)?.m;
    const blocker = findMinionIn(rec.view, o.minion)?.m;
    if (!acting || !blocker) return null;
    const cost = action.bleed ?? acting.bleedAmount;
    if (cost > SMALL_BLEED) return null;
    // The visible outcome of the first round: the blocker is taken to torpor
    // and cannot do the same to the acting minion.
    if (!(acting.strength >= blocker.blood && blocker.strength < acting.blood)) return null;
    if (!otherOption(rec, (x) => x.kind === "pass")) return null;
    return `${blocker.name} (${blocker.blood} blood, ${blocker.strength} strength) blocked ${acting.name} ` +
      `(${acting.blood} blood, ${acting.strength} strength) to stop a bleed of ${cost}`;
  },
};

/** The detectors that judge a decision on its own, in catalogue order.
 *  `card-without-effect` and `permanent-never-used` need what happened next
 *  and live in the observer (src/ai/blunder-observer.ts). */
export const DECISION_DETECTORS: readonly Detector[] = [
  voteBurnsOwnMinion,
  diablerieOwnVampire,
  selfOust,
  diablerieLikelyBurnsDiablerist,
  poolToBrink,
  huntAtFullBlood,
  bleedNotPrey,
  hopelessBlock,
];

/** One finding, with everything needed to look at it and to replay it. */
export interface Hit {
  kind: DetectorKind;
  severity: Severity;
  seat: SeatId;
  /** The turn number the decision was made in. */
  turn: number;
  /** What the detector saw. */
  message: string;
  /** The label of the option the seat chose. */
  chosenLabel: string;
  /** The decision was a fallback after a provider failure. */
  fallback: boolean;
  position: Position;
}

/** The bleed target an event-time check needs: the seat a bleed would be
 *  aimed at if it were not the prey. Exposed for the observer. */
export { bleedTargetOf };
