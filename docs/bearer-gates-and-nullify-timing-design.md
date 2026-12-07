# Bearer gates, weapon-nullify timing, Abandoning the Flesh (v0.13.87)

Verdicts: rules-judge, 2026-12-07 (citations in hard-cases.md history).

1. **"this <clan/sect>" clauses.** Equipment may be moved to a minion that does
   not meet its requirement (ANK 20180719-3: requirements govern playing).
   Only clauses that NAME the clan/sect stop working: Sword of the Archangel's
   cancel (`cancelKeywordCard.bearerClans`), Shilmulo Tarot's draw redirect
   (`store.requiresBearerClans`), Stolen Police Cruiser's +1 bleed
   (conditional `bearerSect`), its -1 intercept
   (`opposingInterceptPenalty.bearerSect`) and its burn penalty (lock + skip
   unlock; checked against `requiresSect`). "The bearer" clauses stay (Sword's
   unlock, Shilmulo's unlock-phase store).
2. **Blood Fury / Blood Rage / Soul Burn.** Nullification starts when the
   card's strike RESOLVES, not when played (LSJ 20040928, ANK 20170519). The
   op marks the chosen strike `nullifyFoeWeapons`; `resolveStrikes` raises the
   round flag, and a foe weapon strike resolving in the same step (simultaneous,
   possibly earlier in the loop) is skipped via `foeStrikeNow`. A dodged strike
   never raises it; a first-strike foe's weapon (earlier step) is unaffected.
3. **Abandoning the Flesh vs diablerie.** Diablerie is one unit (p. 34); a
   "would be burned" effect comes before ALL of it (LSJ 20020311). The offer
   is made before blood/equipment move (like Reform Body); declining resumes
   at step 1 (`commitDiablerie(..., reformDeclined, abandonDeclined)`).
4. **Barred equipment** loses only its OWN maneuver (RTR 20010711):
   `equipmentManeuvers` counts equipment entries only.
5. Open: Blood of the Cobra vs "+damage to ranged strikes" (hard-cases.md).
