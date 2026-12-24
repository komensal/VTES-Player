# Elder Michaelis's Hold (100621)

Printed (reaction, 1 blood): "Lock this reacting vampire. Give this card to the
controller of the acting minion and move an action modifier from that
Methuselah's ash heap to this card. The chosen action modifier costs that
Methuselah's vampires an additional blood. That Methuselah may burn this card
by discarding a copy of the chosen action modifier card during his or her
discard phase. A Methuselah can have only 1 Elder Michaelis's Hold."
Rulings: G00028 LSJ 20021128 (card on it burned if it leaves play); G00136
LSJ 20010702 / RTR 19941006 / LSJ 19991025 / LSJ 20100527.

## Shape

The reaction twin of Chiram's Hold (`docs/chiram-hold-design.md`): the
`elderMichaelisHold` overlay in `cards.ts` reuses its resolution (seat
permanent under the acting minion's controller, `storeCard` of the chosen card,
`playCostMod` +1 blood by card name) and its discard-phase burn
(`abilityOptions`/`useAbility` delegate to `chiramsHold`). It differs in:

- window: any reaction window of an action, the acting minion's controller must
  not be the reacting player; one option per distinct ACTION MODIFIER name
  (`costTypes` contains `actionModifier`) in that ash heap;
- the reacting vampire is locked on resolution (first printed clause).

## Engine change (G00136)

"If a minion who is attempting to block is locked, then that block will fail,
unless they woke earlier during the action." The block-attempt resolution
(`engine.ts`, next to `forceFail`) now fails the attempt when the blocker is
locked and not `awake`: `BlockFailed`, the failed-block burn, back to state A.
It is not a bar (a different attempt is still possible). Before this, a
blocker locked by a reaction in its own attempt still blocked.
