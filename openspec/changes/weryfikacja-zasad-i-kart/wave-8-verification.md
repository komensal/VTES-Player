# Wave 8 Verification — library cards 3.37–3.42

Each card is checked against its printed text and `npm run rules:lookup`.
Discrepancies are fixed immediately with positive and negative tests. The wave
will close only after all six cards are verified, followed by registry, a
0.0.1 version bump and regenerated documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.37 | 100037 | Alamut | Banu Haqim bleed counters, polling X votes capped by counters, clan/X/zero negatives; `alamut.test.ts` 4/4, related 22/22 | correct |
| 3.38 | 100038 | Alastor | Justicar/Inner Circle legal Camarilla terms, optional basic equipment at half blood/pool, attach on none, rush and diablerie bar; `alastor.test.ts` 4/4, related 32/32 | **fixed** — [LSJ 20040518], [LSJ 20050331-2], [LSJ 20100129] |
| 3.39 | 100039 | Alia, God's Messenger | Gehenna-gated dhampir, basic Aus/Obe independent role, +1 stealth rescue and +1 targeted pool tax with affordability; `alia.test.ts` 3/3, related 60/60 | **fixed** |
| 3.40 | 100040 | Alpha Glint | ani+for combat-end strike, no ally/older vampire, superior before range with after-range negative; `alpha-glint.test.ts` 3/3, related 45/45 | **fixed** — [RTR 20001020], [LSJ 20001024] |
| 3.41 | 100041 | Alvusia | counter ledger, influence-phase replenishment and slave-Gargoyle bleed/strength abilities; added event-sourced slave status, Create Gargoyle token identity and Reindoctrination control/status transfer; `tests/cards/alvusia.test.ts` plus `tests/cards/gargoyle-enslavement.test.ts` cover implemented paths. Raw Recruit and Create Gargoyle's optional master search/blood transfer remain open; runtime validation pending | **partial; open** |
| 3.42 | 100042 | Amam the Devourer | shuffle-to-owner-library on burn and optional 1-life gain when the opposing vampire is burned in combat; 4 scenarios cover accept/decline/full-life/shuffle. Runtime validation pending | **implemented; validation pending** |
