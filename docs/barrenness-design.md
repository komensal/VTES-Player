# Barrenness (wave 371, v0.15.79)

- `makesBearerSterile` static on the attached card; `isSterile(m)` (derived.ts)
  = printed sterile OR such a card attached. Derived on every read, so burning
  the card lifts it (unlike `becomesSterile`, permanent with a clan change).
- `capacityOf` applies the minimum of 1 LAST (add/subtract first) [ANK 20180719-1].
- `actionBurnVampireWithCapacity {capacity}`: directed, any vampire (torpid too)
  whose current `capacityOf` equals N, re-checked at resolution.
- Burn option (LSJ 20091203, rules-judge opus SURE): bespoke
  `burnOptionDiscardable` = no READY vampire with [mal].
