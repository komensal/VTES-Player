# TWDA crypt G3/G4: abilities that were stubs (wave 534, v0.18.04)

Kernel pieces added for these printed abilities:

- **Midget** — "While Midget is acting or is in combat, animal retainers
  lose their abilities." `syncAnimalRetainerBar` runs in `settle()`:
  while the bearer of `silencesAnimalRetainersWhileEngaged` is the actor
  of an action frame or a combatant, every `animal` retainer at the table
  is silenced (same `silenced` swap as Stanislava, marked
  `silencedByMidget` so it lifts when the condition ends).
- **Tupdog** — "Tupdogs are not unique" is the `notUnique` static, read
  off the printed card in `uniqueMinion`, so uncontrolled copies count
  too. Burn-and-draw is the `onMinionPhaseEnd` hook.
- **Antonio d'Erlette** — `putAllyInPlayFrom` (hand or library, then
  shuffle), priced with `outsideAction` so action-only cost changes do
  not apply [LSJ 20090920-2] [RTR 20070707].
- **Persia**, **Marta**, **Keith Moody** need no kernel change.
  Marta's "can gain 1 blood" is taken automatically: it has no cost.
