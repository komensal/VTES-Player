# Chameleon — X-cost control change and sect change

Status: implemented in the verification batch for `weryfikacja-zasad-i-kart`.

## 1. Printed text and direct rulings

Chameleon (100320):

> +1 stealth action. Requires a baron.
> Ⓓ Take control of a younger vampire with capacity of X who entered play
> since your last minion phase. That vampire becomes Anarch.

Its blood cost is X. [LSJ 20080803-2] explicitly allows targeting one of
your own vampires to make it Anarch. [PIB 20150728] says a vampire who
merged last turn did not thereby enter play. The Require a Baron group
rulings [LSJ 20080603] and [LSJ 20050128] make the card require an Anarch.

## 2. Announcement and cost

X and the target are both chosen at announcement (rulebook p. 25). The
existing `variableBloodX` primitive pays X immediately; its option generator
now forms a cross-product with an announced target when the same mode has a
targeted effect. The existing `stealMinionOnSuccess` primitive carries the
printed filters: younger than the actor, capacity exactly X ("with capacity of X"), entered
since the actor's previous minion phase, own vampires allowed, and torpid
vampires not excluded by text that does not say "ready".

The target is delivered to the action frame for directedness, but with
`noCombat`: Chameleon takes control; it does not rush. A successful action
moves control and then changes the vampire's sect to Anarch. A target that
has left play or no longer meets a printed condition receives no effect.

## 3. Minion-phase boundary

`enteredPlayAt` already records actual entry. `VampireTokenEnteredPlay` now
records it too; `VampireMerged` deliberately does not. Game state records
`lastMinionPhaseEndedAt` per seat as the next event-log index at the end of
that seat's minion phase (including a Madness Network extra phase). An entry
at or after that boundary is "since your last minion phase". Before the
first such boundary, actual entries from the game's opening influence are
eligible; fixture minions with no entry timestamp are treated as pre-existing.

Using `lastTurnEndedAt` would be wrong: it would exclude an ordinary vampire
influenced during the preceding influence phase, even though that influence
phase followed the preceding minion phase.

## 4. Tests

`tests/cards/library-verify-wave-231.test.ts` pins X payment and capacity,
younger/older and entry-time negative space, +1 stealth, control and Anarch,
own-vampire legality and undirectedness, a torpid target, the merge ruling,
and the Baron-requires-Anarch rulings. It also carries the multi-discipline
and locked-target ruling assertions for Make the Misere and Line Brawl.
