# Wave 5 Verification — library cards 3.19–3.24

Each card is checked against its printed text and `npm run rules:lookup`.
Discrepancies are fixed immediately with positive and negative tests. The wave
will close only after all six cards are verified, followed by registry, a
0.0.1 version bump and regenerated documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.19 | 100019 | Acquired Ventrue Assets | Giovanni-count blood store, once-per-master-phase transfer including torpor recipients, burn-when-empty and non-Ventrue Ⓓ burn; `acquired-ventrue-assets.test.ts` 4/4, related stores 27/27 | **fixed** |
| 3.20 | 100020 | Acrobatics | Basic limited additional strike without dodge, superior dodge plus limited strike, second limited copy barred; `dodges.test.ts` 19/19 | correct |
| 3.21 | 100021 | Adaptability | Basic aggravated-to-normal, superior prevention, normal/empty damage negatives and Resilience interaction; `aggravated-damage.test.ts` 11/11 | correct — [LSJ 20001114] |
| 3.22 | 100022 | Adhocracy | Anarch-only ani limited bleed, chi +3 votes barred on auto-pass, pot resulting-combat strength; selected discipline logged; `adhocracy.test.ts` 5/5, related 19/19 | **fixed** — [PIB 20150105], [LSJ 19980107], [LSJ 20011204-3], [PIB 20130704] |
| 3.23 | 100023 | The Admonitions | Unique master with Sabbat discard and Black Hand two-card draw, no as-played draw, empty-library draw, counter-clockwise control retention/pass/burn; `the-admonitions.test.ts` 7/7, related 22/22 | **fixed** — [RTR 20040501], [LSJ 20031121], [LSJ 20060620] |
| 3.24 | 100024 | Agate Talisman | Capacity-4 ordinary equip, one per vampire, bearer-only +1 vote before votes, low-capacity holder barred from voting; `agate-talisman.test.ts` 4/4, related 38/38 | **fixed** — [LSJ 20030607] |

## Wave closeout

All six cards are verified. The six primary suites pass 50/50 tests, related
suites pass, and `npm run typecheck` is clean. Registry/catalog regeneration
reports 2,581/2,581 supported cards and 0 partial. Version advances from
0.11.90 to 0.11.91, with `docs/card-status-by-set.md` regenerated.

Four cards required implementation repairs: Acquired Ventrue Assets,
Adhocracy, The Admonitions and Agate Talisman. Acrobatics and Adaptability
were already correct and received missing negative scenario coverage.
