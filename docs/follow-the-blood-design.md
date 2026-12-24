# Follow the Blood [100757] — design

rules-judge (Opus) SURE, v0.17.09 (hard-cases queue): the ACTING hunter is
the acting side of the new combat, the reactor the opposing side (Fast
Reaction precedent, `docs/fast-reaction-design.md`); one optional
maneuver-or-press credit, the player picks when it is used.

- Window: `action.afterResolution`, new usable rule `afterResolutionByOtherSeat`
  (the reactor's seat is not the acting seat), with `onlyDuringHunt` and
  `ifActionSucceeded` (a blocked hunt fails). G00006: played after resolution.
- `requiresBlackHand` + `requiresVampire` pick the reactor.
- Effect `followTheBlood`: gate = the acting minion still exists and is ready,
  and no combat is queued [RTR 20020501]. Apply = lock the reactor, drop a
  pending `continueUnblocked`/`reopenBlocks`, `queueFollowupCombat(acting,
  reactor, { opposingManeuverOrPress: 1 })`.
- `RushRiders.opposingManeuverOrPress` feeds `cf.eitherCredits.opposing`, the
  same slot Red List / Spirit's Touch style riders use; the credit is
  optional and combat-long.
