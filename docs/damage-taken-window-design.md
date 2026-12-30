# The damaged vampire's window (`combat.afterDamageTaken`)

Lessons in the Steel: "Only usable when damage is successfully inflicted on
this vampire." `combat.afterStrikeDamage` is the STRIKER's window, so it
cannot serve.

- After `resolveCombatDamage`, when the packet still carries damage (after
  prevention), the victim is a ready vampire and its controller holds a card
  usable now, the packet is kept in `cf.afterDamageTaken` and the step
  `afterDamageTaken` opens for that controller. Any damage source counts.
- Order: the striker's rider window first, then the victim's.
- A card declares it with the effect `lookOpposingHand` first in its mode.
- The press is an ordinary `grantPress`; "one each round" is `combatLimit`.
