# Fast Reaction [100705] — design

Rules-judge (Opus) SURE, logged in rules-judge-verdicts.md (v0.17.00).

- Window: `action.afterResolution`, new usable rule `afterResolutionByBlockerSeat`
  (the block combat has ended; the blocker is controlled by the reactor's
  controller). Effect-level gate `fastReaction`: reactor is not the blocker,
  the acting minion is ready, no combat is queued (RTR 20020501).
- Effect `fastReaction`: lock the reactor, clear the action's pending
  `continueUnblocked`/`reopenBlocks` (LSJ 19980109: the new combat loses a
  "continue as if unblocked"), queue a follow-up combat with the ACTING
  minion as the acting side and the reactor as the opposing side; riders:
  `actingCannotStrikeFirstRound` (round 1 `cannotStrikeRound.acting`),
  `opposingPress` for [AUS].
- Not cancelled: unlock effects and "resolved later" effects (not modelled
  as pending flags on the action).
- No independent reader: `af.blockedBy === minion.id` (the blocker is locked
  from blocking, so ordinary candidate filtering already excludes it).
