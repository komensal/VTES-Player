# Chiram's Hold (100343)

Printed (Anarchs, rare, 1 blood): "Requires a ready vampire in combat with an
acting minion. Only usable before range is determined. Give this card to the
controller of the acting minion and move a combat card from that Methuselah's
ash heap to this card. The chosen combat card costs that Methuselah's vampires
an additional blood. That Methuselah may burn this card by discarding a copy
of the chosen combat card during his or her discard phase. A Methuselah can
have only 1 Chiram's Hold."  Ruling LSJ 20021128 (G00028): if it leaves play,
the card on it is burned.

## Shape

The nearest sibling is Regarhagan's Hold (a master that is put in play under
another Methuselah and holds a card from that Methuselah's ash heap, with a
per-card `playCostMod`). Chiram's Hold is the combat-card twin, so it is a
bespoke overlay (`chiramsHold`, `cards.ts`) over a compiled stub mode
(`onlyBeforeRange`, no effects) that supplies the cost, window and payer.

- **Options:** one per distinct combat card NAME in the acting minion's
  controller's ash heap (the choice rides in the option id, fixed at play
  time like Magazine's ammo). "Combat card" = `costTypes` contains "combat",
  so multi-type cards count. With no combat card in that ash heap the card is
  not offered (nothing to move: a futile option is not an option, same
  reading as Regarhagan's Hold). The acting minion's controller must not be
  the player (a vampire "in combat with an acting minion" is the foe's side),
  and must not already control a Chiram's Hold.
- **Resolution:** the card is put in play as a seat permanent of the acting
  minion's controller (that Methuselah controls it and may burn it), the
  chosen card is moved from their ash heap onto it face up (`storeCard`), and
  `statics.playCostMod` = +1 blood, that card name, controller-only.
- **Burn:** `abilityOptions` in `turn.discard` for the controller on their own
  turn, while a discard phase action remains, one option when a copy of the
  chosen card is in hand. `useAbility` spends the discard phase action,
  discards the copy, draws back up (an effect removing a card from hand, p. 7)
  and burns the Hold.
- **Leaves play:** the engine's `PermanentBurned` already files stored cards
  to their owner's ash heap ("burned" in this engine = to the owner's ash
  heap, p. 16).

## Readings recorded

- "Discard a copy ... during his or her discard phase" is taken to use the
  discard phase action (p. 37), since it is a discard in that phase.
- The extra blood applies to that Methuselah's vampires playing the card
  (the `playCostMod` for cards played by minions), as for Regarhagan's Hold.
