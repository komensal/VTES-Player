# Pseudo-minion blockers — Unleash Hell's Fury

## Printed behaviour and evidence

Unleash Hell's Fury (102076) is a +1 stealth action requiring an infernal
vampire. At [dai] it puts itself in play; at [DAI] it also unlocks the actor.
The card in play may block an action directed at its controller or a card they
control. During that attempt it is a 9-capacity infernal vampire with 0 blood
and +2 intercept. A successful block inflicts 1 unpreventable environmental
aggravated damage on the acting minion and burns this card, without combat.

Rulings ANK 20210627 / 20211207 / 20220116, LSJ 20100301 / 20100210 /
20091203, ANK 20211112-2 / 20230226 / 20230317 and ANK 20190501 settle the
interactions tested in `library-verify-wave-226.test.ts`. In particular the
card is a vampire only during the attempt, never locks, can attempt while its
permanent is locked, remains the same minion across attempts, and is not a
minion when it burns.

## Model

`PermanentStatics.pseudoBlocker` is data, not a card-name branch. It records
capacity, intercept, infernal status and the successful-block payoff.

- `ActionFrame.pseudoMinions` holds the transient `MinionState`, keyed by the
  permanent's card-instance id. It is deliberately NOT in `SeatState.minions`:
  outside an attempt the card cannot be targeted, act, vote, play cards or be
  counted as a ready minion. `findMinion` also reads this frame-local record,
  so existing derived reads (capacity, intercept, tolls, block restrictions,
  `BloodBurned`) work without a parallel blocker API.
- `blockOptions` enumerates these permanents beside ordinary minions only for
  an action directed at their controller. Lock state is ignored. The ordinary
  `mayAttemptBlock` predicate therefore applies Signet's capacity bar, Elder
  Impersonation's same-minion bar and the ordinary blood tolls. The transient
  vampire starts with 0 blood; it cannot pay full blood prices, while the
  LSJ 19970707 Camarilla Exemplary / Archon toll burns what it can.
- A successful pseudo-block opens a mandatory payoff step before the ordinary
  post-block effects. It marks the action blocked, applies the common blocked
  triggers, inflicts the environmental damage and burns the permanent. It
  never locks the blocker and never pushes combat. The attempt frame then
  reopens for later effects such as Change of Target. Mirror Walk is a
  simultaneous effect and remains legal before the payoff; The Kiss of Ra and
  Elder Impersonation make the attempt fail and produce no payoff.
- Burning the permanent is `burnPermanent`, never `burnMinion`, so Tension in
  the Ranks does not trigger [ANK 20230317].

The burn-option icon uses the card-specific ruling LSJ 20091203: the discard is
available when the controller has no READY infernal vampire, even if another
copy of this unique card is already in play. A ready infernal vampire disables
it [LSJ 20100203-2].
