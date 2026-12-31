/**
 * What an event IS, for the question "did this card do anything?"
 * (docs/ai-blunder-detection-design.md §3).
 *
 * A card's whole life runs from its play to `CardResolved` and, for a card
 * that starts an action, on to that action's `ActionResolved` (a political
 * action's `ReferendumCalled`, which directly follows, is part of it: the
 * referendum IS what the card does). Inside that life most events are
 * bookkeeping — the cost, the card's own move to the ash heap, the draw that
 * replaces it — and what is left are EFFECTS. A card whose life holds none
 * is a possible card defect.
 *
 * Every `GameEvent` type has exactly one role in `EVENT_ROLE`, and the
 * compiler refuses a new event type that is not classified. A type that
 * reaches here at run time without a role (a log from a newer build) counts
 * as an effect: that errs towards fewer false positives.
 */

import type { CardInstanceId, GameEvent, SeatId } from "../engine/state.ts";

export type EventType = GameEvent["type"];

/**
 * - `marker`: says where the game is, never what a card did.
 * - `cost`: bookkeeping when it is part of paying for the play, an effect
 *   anywhere else (a blood burn after the card resolved is a result).
 * - `move`: the card's own journey out of play; bookkeeping for the card
 *   itself, an effect for any other card.
 * - `draw`: the replacement draw is bookkeeping, any further draw an effect.
 * - `effect`: everything else.
 */
export type EventRole = "marker" | "cost" | "move" | "draw" | "effect";

const MARKERS = [
  "TurnBegan", "ActionAnnounced", "CardPlayed", "CardResolved", "CardCanceled", "ActionResolved",
  "MinionActionSucceeded", "ActionContinued", "BlocksDeclined", "BlockDeclared",
  "BlockAttemptCancelled", "BlockSucceeded", "BlockFailed", "CombatBegan", "CombatEnded",
  "PressUsed", "ManeuverUsed", "AbilityUsed", "GameEnded",
] as const satisfies readonly EventType[];

const COSTS = [
  "BloodBurned", "PoolBurned", "MinionLocked", "CardDiscarded", "PermanentLocked",
] as const satisfies readonly EventType[];

const MOVES = [
  "CardToAshHeap", "CardBurned", "CardRemovedFromGame", "PermanentBurned", "RepresentedCardReturned",
] as const satisfies readonly EventType[];

const DRAWS = ["CardDrawn"] as const satisfies readonly EventType[];

const EFFECTS = [
  "BloodCurseDiablerieBarLifted", "UnseenVampireBurned", "DiscardPhaseDrawDiscard", "LibraryShuffled",
  "CardBuried", "CardPlacedOnLibraryTop", "CoinFlipped", "LibraryTopRevealed", "LibraryTopBurned",
  "CardToLibraryBottom", "LibraryCardMoved", "CardStored", "StoredCardDrawn", "BleedAmountModified",
  "StealthModified", "InterceptModified", "TargetChanged", "MinionRedListed", "MinionRedListCleared",
  "RedListMarked", "StoredVampireRevived", "NextTurnSet", "RedListHunt", "TrophyAwarded",
  "TrophyWithdrawn", "ThreatCounters", "SeatsReordered", "TurnOrderReversed", "TargetCounterSet",
  "LinkCounterGiven", "MinionUnlocked", "MinionWoke", "TitleGranted", "TitleLost", "PermanentMoved",
  "HuntingGroundUsed", "TurnStealthGained", "CorruptionChanged", "MinionCountersChanged",
  "BloodGained", "PoolGained", "EdgeTaken", "ActionInterceptModified", "BlockCostImposed", "RangeSet",
  "StrikeChosen", "StrengthSet", "DamagePrevented", "PressGranted", "DamageInflicted", "DamageMended",
  "WentToTorpor", "CombatEndedByAbility", "CombatCancelled", "Ousted", "VictoryPointGained",
  "VictoryPointLost", "PoolDebtChanged", "WithdrawalAnnounced", "WithdrawalFailed", "Withdrew",
  "CardsRevealed", "MonocleAnswered", "PermanentEnteredPlay", "CountersChanged", "ContestBegan",
  "ContestSeized", "ContestPaid", "ContestYielded", "ContestWon", "TitleContested", "TitleYielded",
  "PermanentShuffledIntoLibrary", "PermanentUnlocked", "PoolMovedToUncontrolled", "CounterMovedToPool",
  "CryptCardDrawn", "VampireMerged", "CryptCardSummoned", "AshVampireSummoned", "CryptShuffled",
  "CryptCardBuried", "UncontrolledRemovedFromGame", "VampireCircleChosen", "VampireEnteredPlay",
  "MinionSectChanged", "MinionBarredFromActing", "UncontrolledReturnedToCrypt", "OustRewardSet",
  "LeftTorpor", "TorporPending", "TorporPrevented", "AshHeapCardToLibrary", "StoredCardToLibrary",
  "CardLeftZone", "CardTakenFromAshHeap", "CardSearchedToHand", "CardReturnedToHand",
  "VampireAbstained", "VotesChanged", "ReferendumCancelled", "MinionExpelled",
  "UncontrolledBloodAdded", "UncontrolledBloodRemoved", "UncontrolledChosen", "EquipmentMoved",
  "HandSizeUntilUnlock",
  "HandSizeGained",
  "DisciplineGained", "VampireTransformed", "ClanChanged", "AllyEnteredPlay",
  "VampireTokenEnteredPlay", "MinionBurned", "MinionRemovedFromGame", "RetainerLifeBurned",
  "TreatedAsAlly", "AsAllyEnded",
  "RetainerLifeGained", "ReferendumCalled", "TermsChosen", "VoteCast", "EdgeBurned",
  "ReferendumResolved", "MovedToUncontrolled", "ControlChanged", "DiablerieCommitted",
  "BloodHuntCalled", "ActingMinionChanged", "CardStoredOnMinion", "ChosenMinionSet",
  "CombatStrengthChanged", "CombatantReplaced", "CommandBleedSucceeded", "DescendedBloodGained",
  "MinionBecameInfernal", "MinionDescended", "MinionReturnedFromDescent", "MinionReturnedToCryptBottom",
  "PermanentDetached", "VampireJoinedPath", "VampiresCommanded", "NextInfluenceTransfersOwed",
  "NextInfluenceTransfersForfeited",
] as const satisfies readonly EventType[];

/** Compile-time totality: this line fails to type-check, naming the event
 *  types, when a `GameEvent` type has no role above. */
type Classified =
  | (typeof MARKERS)[number]
  | (typeof COSTS)[number]
  | (typeof MOVES)[number]
  | (typeof DRAWS)[number]
  | (typeof EFFECTS)[number];
type Unclassified = Exclude<EventType, Classified>;
const _everyTypeHasARole: [Unclassified] extends [never] ? true : Unclassified = true;
void _everyTypeHasARole;

export const EVENT_ROLE: Readonly<Record<string, EventRole>> = Object.fromEntries([
  ...MARKERS.map((t) => [t, "marker"] as const),
  ...COSTS.map((t) => [t, "cost"] as const),
  ...MOVES.map((t) => [t, "move"] as const),
  ...DRAWS.map((t) => [t, "draw"] as const),
  ...EFFECTS.map((t) => [t, "effect"] as const),
]);

/** The role of an event type; a type this build has never heard of is an effect. */
export function roleOf(type: string): EventRole {
  return EVENT_ROLE[type] ?? "effect";
}

/** The card a play started, enough to follow it through the log. */
export interface PlayedCard {
  cardId: CardInstanceId;
  name: string;
  seat: SeatId;
}

/** Does this event move the played card itself out of play? */
function isOwnMove(e: GameEvent, card: PlayedCard): boolean {
  switch (e.type) {
    case "CardToAshHeap":
    case "CardBurned":
    case "CardRemovedFromGame":
    case "PermanentBurned":
      return e.cardId === card.cardId;
    default:
      return false;
  }
}

/**
 * The effect events inside one card's life.
 *
 * `life` starts at the card's `CardPlayed` (event 0) and runs to the end of
 * its life. What is NOT an effect:
 *  - markers;
 *  - the cost, which is every cost event straight after the play, and the
 *    first draw of the playing seat in that run (the replacement draw);
 *  - the card's own move out of play;
 *  - a replacement draw that comes later, directly after the card's own
 *    move (a card that replaces itself only when it resolves).
 *
 * A draw anywhere else is an effect, and so is any event this build cannot
 * classify.
 */
export function effectEventsOf(life: readonly GameEvent[], card: PlayedCard): GameEvent[] {
  const effects: GameEvent[] = [];
  let replacementSeen = false;
  let inCostRun = true;
  let afterOwnMove = false;
  for (let i = 0; i < life.length; i++) {
    const e = life[i]!;
    if (i === 0) continue; // the play itself
    const role = roleOf(e.type);
    if (role === "marker") {
      // The cost run ends where the card's own play is announced or resolved.
      inCostRun = false;
      continue;
    }
    if (inCostRun && role === "cost") continue;
    if (inCostRun && role === "draw" && !replacementSeen && "seat" in e && e.seat === card.seat) {
      replacementSeen = true;
      continue;
    }
    inCostRun = false;
    if (role === "move" && isOwnMove(e, card)) {
      afterOwnMove = true;
      continue;
    }
    if (role === "draw" && !replacementSeen && afterOwnMove && "seat" in e && e.seat === card.seat) {
      replacementSeen = true;
      afterOwnMove = false;
      continue;
    }
    afterOwnMove = false;
    effects.push(e);
  }
  return effects;
}

/** A card's life, followed to its end. */
export interface CardLife extends PlayedCard {
  /** From the card's `CardPlayed` to the end of its life. */
  events: GameEvent[];
  resolved: boolean;
  canceled: boolean;
  /** The action the card started, when it started one. */
  actionId: string | null;
  /** The life reached its end (the card resolved, and its action resolved). */
  closed: boolean;
}

/**
 * Follows every card played in a game from the event stream, one event at a
 * time, and hands back each life when it ends. It reads events only: it never
 * touches the game.
 */
export class CardLifeTracker {
  private open: CardLife[] = [];
  /** Lives whose action resolved: waiting to see whether a referendum follows. */
  private trailing: CardLife[] = [];

  /** Feed the next event; returns the lives that ended with it. */
  feed(e: GameEvent): CardLife[] {
    const ended: CardLife[] = [];
    // A life waiting for what follows its action's end: a referendum the
    // action called is part of it, anything else ends it.
    if (this.trailing.length > 0) {
      const waiting = this.trailing;
      this.trailing = [];
      if (e.type === "MinionActionSucceeded") {
        for (const l of waiting) l.events.push(e);
        this.trailing = waiting;
        return ended;
      }
      for (const l of waiting) {
        if (e.type === "ReferendumCalled") l.events.push(e);
        l.closed = true;
        ended.push(l);
      }
      if (e.type === "ReferendumCalled") return ended;
    }

    if (e.type === "CardPlayed") {
      this.open.push({
        cardId: e.cardId,
        name: e.name,
        seat: e.seat,
        events: [e],
        resolved: false,
        canceled: false,
        actionId: null,
        closed: false,
      });
      return ended;
    }

    for (const l of this.open) l.events.push(e);

    if (e.type === "ActionAnnounced" && e.cardName !== undefined) {
      const l = this.open.find(
        (x) => !x.resolved && x.actionId === null && x.name === e.cardName && x.seat === e.seat,
      );
      if (l) l.actionId = e.actionId;
    } else if (e.type === "CardCanceled") {
      const l = this.open.find((x) => x.cardId === e.cardId);
      if (l) {
        l.canceled = true;
        this.finish(l, ended);
      }
    } else if (e.type === "CardResolved") {
      const l = this.open.find((x) => x.cardId === e.cardId);
      if (l) {
        l.resolved = true;
        if (l.actionId === null) this.finish(l, ended);
      }
    } else if (e.type === "ActionResolved") {
      for (const l of [...this.open]) {
        if (l.actionId === e.actionId && l.resolved) {
          this.open = this.open.filter((x) => x !== l);
          this.trailing.push(l);
        }
      }
    }
    return ended;
  }

  private finish(l: CardLife, ended: CardLife[]): void {
    this.open = this.open.filter((x) => x !== l);
    l.closed = true;
    ended.push(l);
  }

  /** The game ended: lives still open never reached their end. */
  flush(): CardLife[] {
    const rest = [...this.trailing.map((l) => ({ l, ok: true })), ...this.open.map((l) => ({ l, ok: false }))];
    this.open = [];
    this.trailing = [];
    return rest.map(({ l, ok }) => {
      l.closed = ok;
      return l;
    });
  }
}

/**
 * Cards whose life ended with no effect event: possible card defects.
 * A canceled card, and a life that never reached its end, are not.
 */
export function isInert(life: CardLife): boolean {
  return life.closed && life.resolved && !life.canceled && effectEventsOf(life.events, life).length === 0;
}
