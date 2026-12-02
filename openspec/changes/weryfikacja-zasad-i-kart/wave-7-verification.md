# Wave 7 Verification — library cards 3.31–3.36

Each card is checked against its printed text and `npm run rules:lookup`.
Discrepancies are fixed immediately with positive and negative tests. The wave
will close only after all six cards are verified, followed by registry, a
0.0.1 version bump and regenerated documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.31 | 100031 | Aire of Elation | Basic/superior limited bleed with Toreador bonus, second limited copy and non-bleed negatives; `conditional-modifiers.test.ts` 7/7 | correct |
| 3.32 | 100032 | AK-47 | 5-pool 2R gun, optional maneuver, gun-only limited additional strike, Blur/Quickness ordering; 56/56 related tests | correct — [LSJ 20021028], [LSJ 20001206] |
| 3.33 | 100033 | Akhenaten, The Sun Pharaoh | Independent Necromancy vampire role, aggravated vs Ministry, directed burn, burn-not-discard shuffle, no diablerie and torpor burn; `akhenaten.test.ts` 4/4, related 75/75 | **fixed** — [ANK 20200813], [LSJ 20020503], [LSJ 20060126], [LSJ 20060409] |
| 3.34 | 100034 | Akunanse Kholo | Locked-vampire referendum title with 2 votes, auto-pass bar and settle-driven oldest ready untitled movement; `akunanse-kholo.test.ts` 3/3, related 22/22 | **fixed** — [PIB 20150105], [LSJ 19980107] |
| 3.35 | 100035 | Al's Army Apparatus | Brujah unique location, minion-phase lock, weapon-only search with find-nothing and shuffle; `als-army-apparatus.test.ts` 3/3, related 34/34 | **fixed** |
| 3.36 | 100036 | Alacrity | 2-blood basic/superior +1 stealth, superior first-round actor maneuver after block; `alacrity.test.ts` 2/2, audit 2/2, related 14/14 | **fixed** |

## Wave closeout

All six cards are verified. The primary and audit selection passes 55/55
tests, related suites pass, and `npm run typecheck` is clean. Registry/catalog
regeneration reports 2,581/2,581 supported cards and 0 partial. Version
advances from 0.11.92 to 0.11.93, with `docs/card-status-by-set.md`
regenerated.
