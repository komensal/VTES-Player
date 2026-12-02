# Wave 6 Verification — library cards 3.25–3.30

Each card is checked against its printed text and `npm run rules:lookup`.
Discrepancies are fixed immediately with positive and negative tests. The wave
will close only after all six cards are verified, followed by registry, a
0.0.1 version bump and regenerated documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.25 | 100025 | Agent of Power | Normal and non-normal discipline entry, discard burn, Dual Form snapshot, Shock Troops placeholder, trifle on contest; `agent-of-power.test.ts` 7/7 | **fixed** — [LSJ 20071001-1], [LSJ 20100422], [LSJ 20071005-1], [RBK contested-cards] |
| 3.26 | 100026 | Aggressive Tactics | 2-pool chosen-Methuselah hand-size reduction with controller preserved, vampire-only Ⓓ burn and restoration; `aggressive-tactics.test.ts` 1/1, related 22/22 | **fixed** |
| 3.27 | 100027 | Ahriman's Demesne | Long-range post-round-one 1R aggravated strike; superior burns instead of torpor without Undead Persistence; `ahrimans-demesne.test.ts` 2/2, related 18/18 | **fixed** — [LSJ 20040608] |
| 3.28 | 100028 | Ahrimane Protectorate | +1 stealth permanent action, optional 1-blood unlock, burn-to-fail own ally/location with negative, burn for Ahrimane intercept; `ahrimane-protectorate.test.ts` 4/4, related 49/49 | **fixed** |
| 3.29 | 100029 | Aid from Bats | 1R strike with optional maneuver, superior press in per-round pool, barred strike gives no maneuver; `strike-maneuver-cards.test.ts` 6/6, related 27/27 | correct — [LSJ 20021028], [TOM 19960521] |
| 3.30 | 100030 | The Ailing Spirit | dom/obe bleed +1, dem/mortal/mage intercept filter, superior stealth and end-of-turn control with target union and ousted-owner removal; `ailing-spirit.test.ts` 4/4, related 28/28 | **fixed** — [LSJ 20081105], [LSJ 20011204-3], [PIB 20130704] |

## Wave closeout

All six cards are verified. The six primary suites pass 24/24 tests, related
suites pass, and `npm run typecheck` is clean. Registry/catalog regeneration
reports 2,581/2,581 supported cards and 0 partial. Version advances from
0.11.91 to 0.11.92, with `docs/card-status-by-set.md` regenerated.

Dual Form and Shock Troops received only the engine behavior required by the
Agent of Power rulings; their own verification tasks remain open.
