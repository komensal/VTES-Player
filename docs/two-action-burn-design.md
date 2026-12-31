# Two-action burns and the training card (wave 549)

## 1. "with two Ⓓ actions" (Quincy, The Trapper)

`grantedAction.twoActions`: the first successful action against a target only
marks it (`PermanentInPlay.halfDone[target] = turnNumber`); the same action
against the same target in a later turn burns it. ANK 20170202: two different
turns, tokens allowed. The second half is not offered on the turn of the first.
A blocked action marks nothing. Marks are per target, so two allies can be in
progress at once; the mark dies with the Quincy card.

## 2. A library card that waits in the uncontrolled region (Web of Knives)

The uncontrolled region of the engine holds vampires only (influence moves
blood onto them). The Recruit card is not a vampire while it waits
(LSJ 20060616-2: playing it is not an action to put a vampire in play), so it
is a seat permanent with 3 counters: no transfers can be spent on it.
`unlockCountdown.mandatory` makes the tick an automatic unlock effect the
Methuselah must take before passing, at most `maxCardsPerPhase` copies a
turn. At zero `seatCardBecomesVampire` turns the card into a ready unlocked
vampire that carries its own card (as token vampires do,
`token-vampire-design.md`), so burning it files the card in the ash heap.
