# Cannot gain blood (Blood Clots)

Card: Blood Clots [100197]. "The attached minion cannot gain blood or life
(instead, any blood or life this minion would gain goes to the blood bank)"
— and ANK 20221019-2: ANY effect that gives a vampire blood counts as a gain
(moves, steals), the blood goes to the bank.

- `PermanentStatics.cannotGainBlood` is read in the single `BloodGained`
  applier (`engine.ts`), for vampires and allies, on ANY attached entry
  (the card sits on the minion but belongs to another Methuselah, so the
  `card.id === m.id` test `cannotGainLife` uses does not apply). Moves are a
  `BloodBurned` at the source plus a `BloodGained` at the destination, so the
  destination's gain is simply dropped: the blood is gone to the bank.
- Attach: `putInPlayOnTarget.target: "otherMinion"` — any minion of another
  Methuselah (Ⓓ, directed).
- Burn: `permanent.vulnerableTo` (`outcome: "burn"`, `undirected: true`, the
  card prints no Ⓓ on it). The [QUI] rider is `bearerPenalty.burnBlood` gated
  by `onlyWithTag: "superior"` — the superior mode tags the entry.
- Tests: `tests/cards/library-verify-wave-374.test.ts`.
