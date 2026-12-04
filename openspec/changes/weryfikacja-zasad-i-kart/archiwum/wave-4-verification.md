# Wave 4 Verification — library cards 3.13–3.18

Each card is checked against its printed text and `npm run rules:lookup`.
Discrepancies are fixed immediately with positive and negative tests. The wave
will close only after all six cards are verified, followed by registry, a
0.0.1 version bump and regenerated documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.13 | 100013 | Absorb the Mind | Superior discipline steal with legal filtering, blood steal, zero-blood case and multi-choice; `absorb-the-mind.test.ts` 3/3, basic suite 29/29 | **fixed** — [RTR 20010711], [LSJ 20011205-2] |
| 3.14 | 100014 | Abyssal Hunter | Directed and unlock environmental damage, `onPendingDamage` ranged aggravated burn before prevention; `abyssal-hunter.test.ts` 4/4 | **fixed** — [PIB 20110818], [ANK 20220507] |
| 3.15 | 100015 | Academic Hunting Ground | Ready/capacity gates, no futile feed, per-location/per-vampire limits, removed erroneous pool cost; 64/64 related tests | **fixed** |
| 3.16 | 100016 | Acheron Vortex | `modifyAllIntercept:-1`, no block required, Necromancy/Obtenebration exemptions asserted by value; 14/14 tests | correct — [LSJ 20020612] |
| 3.17 | 100017 | Achilles' Heel | Opponent-vampire attachment, named/individual circle selection, target-side +1 bleed for matching Blood Brothers during bearer's torpor, any ready minion's Ⓓ burn; `achilles-heel.test.ts` 4/4 | **fixed** — [LSJ 20020609] |
| 3.18 | 100018 | Aching Beauty | 2-pool any-Toreador attachment, cumulative pre-resolution blocker-controller toll, toll retained when Change of Target ends a would-be-successful block; `block-taxes.test.ts` 14/14, related 44/44 | **fixed** — [LSJ 19980225], [RTR 19991206], [LSJ 20091125] |

## 3.13 — Absorb the Mind (100013) FIXED

The old implementation supported only basic Mytherceria and Dominate. Superior
now composes blood steal with a master: Discipline steal instead of overwriting
the strike. A legal card moves automatically; several legal cards raise a saved
ChoiceFrame. Eligibility is checked through the original master handler plus
`notSuperiorDiscipline`, so a striker already at superior cannot receive a third
level [LSJ 20011205-2]. A zero-blood opponent is still a legal strike target
[RTR 20010711].

## Wave closeout

All six cards are verified. The combined wave selection passes 76/76 tests,
and `npm run typecheck` passes. `npm run cards:registry` reports 2,581/2,581
supported cards and 0 partial; `docs/card-status-by-set.md` and the registry
report were regenerated. Version advanced from 0.11.89 to 0.11.90.

Achilles' Heel now reads its conditional bleed from the attachment on the
bleed target's vampire, with a dedicated marker preventing the target's own
conditional bleed from leaking onto the attacker. Its burn action is limited
to ready minions of the acting Methuselah, including the card controller's
minions as required by "Any minion".

Aching Beauty's confirmed ruling discrepancy was that Change of Target
cancelled a would-be-successful block before charging the pool toll. The toll
now has one shared path for ordinary successful blocks and actions ended at
that point, so it is neither skipped nor charged twice.
