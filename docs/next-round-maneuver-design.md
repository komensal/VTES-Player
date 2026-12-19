# Next-round maneuver credit (Telepathic Tracking)

Telepathic Tracking (101950) basic prints:

> [aus] Press, only usable to continue combat. If another round of combat occurs, this vampire gets 1 optional maneuver that round.

The compiler already emitted `maneuverNextRound`, but the engine only stored it
on an untyped frame field and no reader ever promoted it into a maneuver
credit. The printed clause was therefore dead.

## Model

Two round-scoped fields on `CombatFrame`:

- `maneuverNextRound?: { acting: number; opposing: number }` — the debt owed
  when another round occurs. Recorded by side of the playing vampire.
- `maneuverCreditsRound?: { acting: number; opposing: number }` — the credit
  actually usable in the round that has started.

At the round boundary (the one place `cf.round += 1` happens) the debt is
copied into `maneuverCreditsRound` and the debt is cleared. The offer in
`combatStepDecision` adds `maneuverCreditsRound` to the maneuver-credit sum,
and `useManeuver` spends the round-scoped bucket before the combat-long
buckets (`firstRoundCredits` -> `maneuverCreditsRound` -> `eitherCredits` ->
`maneuverCredits`, shortest-lived first). The next round boundary resets the
round bucket to 0, so an unused credit expires with that round ("that round").

If the combat ends before another round starts, the debt is simply left on
the popped frame; a new combat has a fresh frame.
