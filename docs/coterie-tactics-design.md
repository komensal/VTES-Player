# Coterie Tactics — joint block attempt (BUILT v0.16.38, wave-421)

Built as planned: `ActionFrame.jointBlock {blocker, partner}` (summed in `blockWouldSucceed`, cleared when a failed attempt returns the action to state A) instead of a field on the attempt frame, because the attempt frame is popped before resolution. Choice key `coterieBlocker`; `jointResolved` on the attempt frame stops a second lock.

Card (100432, reaction): "Choose another ready unlocked vampire you control of
the same sect as this reacting vampire. These two vampires attempt to block,
using the sum of their intercept to see if the block succeeds. If successful,
both lock and then you choose one to be the blocking vampire (and the other
ceases to be blocking)."

Rulings: LSJ 20090309 (the one who ceases to block is still considered to have
blocked, e.g. may play Cats' Guidance); group "Forces Block attempt":
ANK 20181122-2 (usable by a vampire already attempting), LSJ 20010714-2 (not
usable if the vampire cannot attempt to block), ANK 20180623 (does not ignore
prey/predator/target restrictions).

## Plan (all pieces exist except the starred ones)

1. Spec: mode effect `jointBlockAttempt`, partner picked before play
   (`prePlayPicks`, as CrimethInc., docs/crimethinc-design.md): another ready
   unlocked vampire of the reacting vampire's controller, same sect, and
   `mayAttemptBlock` true for BOTH (LSJ 20010714-2, ANK 20180623).
2. `ActionFrame.pendingAutoBlock` gains `partner?: MinionId`; `startAutoBlock`
   (engine.ts) pays both tolls, emits BlockDeclared for both (both are in
   `blockAttemptedBy`), and pushes ONE `blockAttempt` frame with `partner`.*
   When the reacting vampire is already the blocker of the open attempt
   (ANK 20181122-2) the existing frame gets `partner` set instead.*
3. Intercept sum*: `blockWouldSucceed` (derived.ts) adds
   `currentIntercept(partner)` when the open attempt frame for the action names
   a partner. The p. 26 "only when needed" gates read the same helper.
4. Success (`resolveBlockAttempt`): lock both (`lockBlockerForBlocking`), then
   raise a choice frame* (handler-level `choiceOptions`/`applyChoice`, key
   `coterieBlocker`) for the controller; the chosen one becomes `af.blockedBy`
   and fights; the other stays locked, is still in `blockAttemptedBy`
   (LSJ 20090309).
5. Failure: both stay unlocked; each is recorded as having attempted.

Tests: wave file with a positive and a negative per ruling id, sum-of-intercept
(each alone fails, together succeed), partner filters (sect, locked, other
controller), choice of blocker, loser's lock, break-checks per condition.
