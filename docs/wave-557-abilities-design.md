# Wave 557: small engine additions (v0.18.28)

- **Ash-heap hunt** (Vulture's Buffet): `actionRemoveFromAshHeap` takes
  `minionCards` (crypt cards in the ash heap count as minions) and `hunt`
  (the removal pays for a hunt; "if successful, unlock"). `ashHuntRider`
  adds "+N hunt" / "gain N pool" per Discipline of a multi-Discipline card.
- **Nose of the Hound superior**: `rushRiders.anyReady` waives the rush's
  `lockedOnly`, both when targets are listed and at resolution.
- **Contracts cannot be placed** (Iliana): static `noContracts`, read by
  `refusesContracts` in every path that places a `contract`-tagged card
  (attach targets, Priority Contract, attach-on-rush-target).
- **Equip stealth for your minions** (Roderick): static
  `minionsEquipStealth`, counted from the controller's READY minions on an
  equipment card action or an equipment move.
