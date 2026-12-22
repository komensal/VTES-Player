# Enkil Cog — "lock this card to take an action"

Printed: "…This vampire gets +1 bleed. During any Methuselah's minion phase, this
vampire can lock this card to take an action." Rulings: LSJ 20081213-1 /
ANK 20210124 (an action canceled AS IT IS PLAYED leaves the effect available;
canceled after, e.g. Tangle Atropos' Hand, the effect is spent).

## What was wrong
The Cog carried an invented `grantedAction` (a +1 stealth bleed that unlocked
the actor) offered only in the bearer's own minion phase. The printed text
grants no such action, and nothing was offered in other Methuselahs' phases.

## Model
- `PermanentStatics.lockToTakeAction` marks the card (set on the spec and on
  the attached entry).
- The out-of-turn queue built for Madness Network (`TurnFrame.networkQueue`)
  now also admits any seat with an unlocked Cog on a vampire that can act.
  Timing is the same simplification: after the turn seat's own minion phase.
  In the bearer's OWN turn the Cog adds nothing (a normal action needs no
  lock), so nothing is offered there.
- `networkOptions` adds `act:Enkil Cog:<id>:lock:<minion>`. Choosing it locks
  the card and records `TurnFrame.cogPermits {seat, minion, cardId}`; the
  bearer's ordinary menu (bleed, hunt, action cards…) is then offered for that
  minion only.
- The permit is dropped when an action by that minion resolves
  (`resolveActionInner`, after `ActionResolved`). An action canceled as played
  never reaches that point, so the permit survives; one ended by
  `endAction({cancel})` after announcement does reach it and is spent.
- "End" (or an unused permit) simply lets the effect be lost.

## Also fixed
`announceAction` used `tf.seat` for the prey, the acting seat and the
sequencing cycle, so a Madness Network / Cog action in another seat's phase
bled the TURN seat's prey and recorded the wrong acting seat. It now uses the
queue head (`actSeat`).

Tests: `tests/cards/library-verify-wave-348.test.ts`.
