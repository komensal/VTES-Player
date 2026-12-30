# Card status by set

> **Generated 2026-12-30 from `data/vtes-raw.json` and `src/cards/registry.json`** by
> the script in this doc's footer. Re-run it rather than editing the numbers.
> A card printed in several sets is counted in each of them; the totals row
> counts unique cards.

## Warning

**"Built" means flagged `supported`, not verified.** About 300 vampires
outside the V5 sets are flagged supported but have an empty implementation
of their printed ability, and many library cards added in bulk are empty
or wrong (see `docs/verification-report.md` and
`docs/library-bulk-audit.md`).

## States

- **Built** — in the registry and `supported`: it does everything it prints
  (`tests/cards/no-partial-cards.test.ts`). Playable now.
- **Whole, no build** — a V5 crypt card printing no ability. In the pool and
  whole; there is nothing to build. "In pool %" is Built + this column.
- **Planned** — not in the pool yet. Which wave of `docs/pool-widening-design.md`
  will take it:
  - **T1** — library, no discipline (§6 tranche 1, in progress, ~1,100 left).
  - **T2** — library, only disciplines the V5 crypt already has (§6 tranche 2).
  - **T3** — library needing a legacy discipline (§6 tranche 3).
  - **§7 gate** — legacy vampire printing no ability. Already whole; enters
    the pool the moment the owner opens its group in
    `config/crypt-groups.json` (all groups are open since 2026-12-04).
  - **§7 build** — legacy vampire printing an ability with no
    implementation. Clan-by-clan waves after the library.
- **Imbued** — a different card type (life, conviction, powers) the engine
  has no model for. Out of scope; no wave is planned.
- The **V5 product line** (`config/v5-sets.json`) is marked ★ — 100% in pool.

## By set

| Set                                          | Cards | Built |  Built % | Whole, no build | In pool % |   T1 |   T2 |   T3 | §7 gate | §7 build | Imbued |
| -------------------------------------------- | ----: | ----: | -------: | --------------: | --------: | ---: | ---: | ---: | ------: | -------: | -----: |
| Jyhad (1994)                                 |   437 |   437 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Vampire: The Eternal Struggle (1995)         |   436 |   436 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Dark Sovereigns (1995)                       |   173 |   173 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 1996 Promo (1996)                            |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Ancient Hearts (1996)                        |   179 |   179 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sabbat (1996)                                |   410 |   410 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sabbat War (2000)                            |   437 |   437 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Final Nights promo (2001)                    |     3 |     3 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Final Nights (2001)                          |   386 |   386 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Bloodlines promo (2001)                      |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Bloodlines (2001)                            |   196 |   196 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Winter 2002 Storyline promo (2002)           |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Camarilla Edition promo (2002)               |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sabbat War promo (2002)                      |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Camarilla Edition (2002)                     |   547 |   547 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Fall 2002 Storyline promo (2002)             |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2003 Tournament promo (2002)                 |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Anarchs promo (2003)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Anarchs (2003)                               |   260 |   260 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Summer 2003 Storyline promo (2003)           |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Black Hand promo (2003)                      |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Black Hand (2003)                            |   286 |   286 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Prophecies league promo (2004)               |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2004 promo (2004)                            |     3 |     3 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Gehenna promo (2004)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Gehenna (2004)                               |   150 |   150 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Fall 2004 Storyline promo (2004)             |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Tenth Anniversary (2004)                     |   190 |   190 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Kindred Most Wanted promo (2005)             |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2005 Tournament promo (2005)                 |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Kindred Most Wanted (2005)                   |   314 |   314 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Legacies of Blood promo (2005)               |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2005 Storyline promo (2005)                  |     3 |     3 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Legacies of Blood (2005)                     |   461 |   461 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2006 Tournament promo (2006)                 |     7 |     7 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Nights of Reckoning (2006)                   |    60 |    40 |  **67%** |               0 |       67% |    0 |    0 |    0 |       0 |        0 |     20 |
| 2006 Championship promo (2006)               |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Third Edition promo (2006)                   |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Third Edition (2006)                         |   537 |   537 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2006 Storyline promo (2006)                  |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2006 EC Tournament promo (2006)              |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sword of Caine promo (2007)                  |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sword of Caine (2007)                        |    60 |    60 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2007 Promo (2007)                            |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Lords of the Night (2007)                    |   295 |   295 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2008 Tournament promo (2008)                 |    16 |    16 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Blood Shadowed Court (2008)                  |   100 |   100 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Twilight Rebellion (2008)                    |    60 |    60 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2008 Storyline promo (2008)                  |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Keepers of Tradition (2008)                  |   457 |   457 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2009 Tournament / Storyline promo (2009)     |    13 |    13 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Ebony Kingdom (2009)                         |    62 |    62 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Heirs to the Blood (2010)                    |   324 |   324 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2010 Storyline promo (2010)                  |     5 |     5 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Danse Macabre (2013)                         |    34 |    34 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| The Unaligned (2014)                         |    76 |    76 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2015 Storyline Rewards (2015)                |    13 |    13 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Anarch Unbound (2016)                        |    42 |    42 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Anthology (2017)                             |    65 |    65 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Keepers of Tradition Reprint (2018)          |   166 |   166 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Lost Kindred (2018)                          |    41 |    41 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Heirs to the Blood Reprint (2018)            |   134 |   134 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2018 Humble Bundle (2018)                    |     5 |     5 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Sabbat Preconstructed (2019)                 |   125 |   125 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 Promo Pack 1 (2019)                     |    11 |    11 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 SAC Promo (2019)                        |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 Promo (2019)                            |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 NAC Promo (2019)                        |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 Grand Prix Promo (2019)                 |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 DriveThruCards Promo (2019)             |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Twenty-Fifth Anniversary (2019)              |    61 |    61 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 EC Promo (2019)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| First Blood (2019)                           |   109 |   109 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 AC Promo (2019)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2019 ACC Promo (2019)                        |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2020 GP Promo (2019)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2020 Promo Pack 2 (2020)                     |    11 |    11 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| V5 Polish Edition promo (2020)               |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (2020)                       |   191 |   191 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2021 Resellers Promo (2021)                  |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2021 Mind’s Eye Theatre Promo (2021)         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2021 Kickstarter Promo (2021)                |     7 |     7 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2021 Promo Pack 3 (2021)                     |    11 |    11 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2021 SAC Promo (2021)                        |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (Anarch) (2021)              |   135 |   135 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ New Blood (2022)                           |   130 |   130 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2022 European GP Promo (2022)                |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ New Blood II (2022)                        |   119 |   119 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Fall of London (2022)                        |    30 |    30 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2022 Promo (2022)                            |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2022 Fee Stake Promo (2022)                  |     3 |     3 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2022 EC Promo (2022)                         |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Spanish National Promo (2023)           |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 War of the Ages Promo (2023)            |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Belgian Championship Promo (2023)       |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Chapters Promo (2023)                   |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Andalusian Open Promo (2023)            |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Echoes of Gehenna (2023)                     |    30 |    30 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Shadows of Berlin (2023)                     |     9 |     9 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Promo (2023)                                 |    24 |    24 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Ropecon Promo (2023)                    |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Zaragosa Promo (2023)                   |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2023 Mineiro Promo (2023)                    |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (Companion) (2024)           |   115 |   115 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Thirtieth Anniversary (2024)                 |    55 |    55 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ New Blood III (2025)                       |   131 |   131 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2025 CC Promo (2025)                         |     2 |     2 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Sabbat V5 (2025)                           |   146 |   146 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| 2025 European GP Promo (2025)                |     1 |     1 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (Noites Brasileiras) (2026)  |    31 |    31 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (Secrets of New York) (2026) |    32 |    32 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Print on Demand                              |   943 |   943 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| **All unique cards**                         |  4212 |  4192 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |     20 |

## Totals

|                                            |    Cards |    % |
| ------------------------------------------ | -------: | ---: |
| Built                                      |     4192 | 100% |
| Whole, no build (V5 crypt)                 |        0 |   0% |
| Planned T1 (library, no discipline)        |        0 |   0% |
| Planned T2 (library, pool disciplines)     |        0 |   0% |
| Planned T3 (library, legacy discipline)    |        0 |   0% |
| Planned §7 gate (legacy vampire, whole)    |        0 |   0% |
| Planned §7 build (legacy vampire, ability) |        0 |   0% |
| Imbued (out of scope)                      |       20 |   0% |
| **Total**                                  | **4212** | 100% |

Nothing is cut or blocked: every card not yet built is in one of the five
planned buckets, except the Imbued. No date is attached to a bucket — waves land on the owner's
"onto the next", in the order T1 → T2 → T3 → §7.

## Precon decks

The 229 preconstructed decks the registry derives from the KRCG
snapshot. **Implemented %** counts CARD COPIES whose card is in the pool and
built. **Playable as printed** is the deck importer's own verdict: a crypt of
12+, a library of 60–90, one crypt group or two
consecutive (p. 4, p. 14), and nothing unimplemented.

**They are different questions.** A deck can be 100% implemented and still not
be a legal deck on its own — which is exactly what the New Blood starters are:
half decks, sold in pairs, and not a defect in the pool.

| Deck                                                                                                                                                     | Set                                      | Crypt | Library | Implemented % | Playable as printed | Why not                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----: | ------: | ------------: | ------------------- | ----------------------------- |
| Hecata                                                                                                                                                   | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Lasombra                                                                                                                                                 | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Malkavian                                                                                                                                                | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Nosferatu                                                                                                                                                | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Toreador                                                                                                                                                 | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Tremere                                                                                                                                                  | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Ventrue                                                                                                                                                  | Fifth Edition                            |    12 |      77 |      **100%** | yes                 | —                             |
| Banu Haqim                                                                                                                                               | Fifth Edition (Anarch)                   |    12 |      77 |      **100%** | yes                 | —                             |
| Brujah                                                                                                                                                   | Fifth Edition (Anarch)                   |    12 |      77 |      **100%** | yes                 | —                             |
| Gangrel                                                                                                                                                  | Fifth Edition (Anarch)                   |    12 |      77 |      **100%** | yes                 | —                             |
| Ministry                                                                                                                                                 | Fifth Edition (Anarch)                   |    12 |      77 |      **100%** | yes                 | —                             |
| Ravnos                                                                                                                                                   | Fifth Edition (Companion)                |    12 |      77 |      **100%** | yes                 | —                             |
| Salubri                                                                                                                                                  | Fifth Edition (Companion)                |    12 |      77 |      **100%** | yes                 | —                             |
| Tzimisce                                                                                                                                                 | Fifth Edition (Companion)                |    12 |      77 |      **100%** | yes                 | —                             |
| Malkavian                                                                                                                                                | New Blood                                |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60 |
| Nosferatu                                                                                                                                                | New Blood                                |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60 |
| Toreador                                                                                                                                                 | New Blood                                |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60 |
| Tremere                                                                                                                                                  | New Blood                                |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60 |
| Ventrue                                                                                                                                                  | New Blood                                |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60 |
| Banu Haqim                                                                                                                                               | New Blood II                             |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Brujah                                                                                                                                                   | New Blood II                             |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Gangrel                                                                                                                                                  | New Blood II                             |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Ministry                                                                                                                                                 | New Blood II                             |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Hecata                                                                                                                                                   | New Blood III                            |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Lasombra                                                                                                                                                 | New Blood III                            |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Ravnos                                                                                                                                                   | New Blood III                            |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Salubri                                                                                                                                                  | New Blood III                            |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Tzimisce                                                                                                                                                 | New Blood III                            |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60 |
| Path of Caine                                                                                                                                            | Sabbat V5                                |    12 |      77 |      **100%** | yes                 | —                             |
| Path of Cathari                                                                                                                                          | Sabbat V5                                |    12 |      77 |      **100%** | yes                 | —                             |
| Path of Death                                                                                                                                            | Sabbat V5                                |    12 |      77 |      **100%** | yes                 | —                             |
| Path of Power and the Inner Voice                                                                                                                        | Sabbat V5                                |    12 |      77 |      **100%** | yes                 | —                             |
| 2025-10-19 — Shalmath Toolbox (EC Day 2, Aarhus — Nerijus Mikalajūnas, 50p)                                                                              | 🏆 Tournament Winners 2025               |    12 |      72 |      **100%** | yes                 | —                             |
| 2025-06-21 — Gangrel Death Star (NAC 2025, Columbus — Martin Weinmayer, 62p, Wall)                                                                       | 🏆 Tournament Winners 2025               |    12 |      90 |      **100%** | yes                 | —                             |
| 2024-06-22 — Govern Resistance (NAC 2024, Columbus — Bill Troxel, 54p, Tzimisce Toolbox)                                                                 | 🏆 Tournament Winners 2024               |    12 |      86 |      **100%** | yes                 | —                             |
| 2024-11-16 — Gangrel Swarm v3 (Slovak NC, Bratislava — Jakub Rypar, 22p, Wall/Swarm)                                                                     | 🏆 Tournament Winners 2024               |    12 |      84 |      **100%** | yes                 | —                             |
| 2024-02-10 — Malkavian 95 Bleed (Mexico NC — Melissa Avilés, 10p, Stealth & Bleed)                                                                       | 🏆 Tournament Winners 2024               |    12 |      68 |      **100%** | yes                 | —                             |
| 2024-07-21 — Usurper High Council (Helsinki, Martin Weinmayer, 22p, Vote)                                                                                | 🏆 Tournament Winners 2024               |    12 |      63 |      **100%** | yes                 | —                             |
| 2026-06-27 — Lasombra Potato Groove (Spanish NC, Leganés — Miquel Jorge, 158p, Vote/Bleed)                                                               | 🏆 Tournament Winners 2026               |    12 |      68 |      **100%** | yes                 | —                             |
| 2024-06-21 — The Unnamed Six Demon Bag (Origins Friday 2, Columbus — Darby Keeney, 44p, Baali Bleed)                                                     | 🏆 Tournament Winners 2024               |    12 |      71 |      **100%** | yes                 | —                             |
| 2023-10-15 — Tupdog Brick Wall (EC 2023 Finalist — Rush Wall)                                                                                            | 🏆 Tournament Winners 2023               |    12 |      77 |      **100%** | yes                 | —                             |
| 2024-03-09 — Weenie Animalism (Oceania NC, Auckland — Rush/Bleed)                                                                                        | 🏆 Tournament Winners 2024               |    12 |      60 |      **100%** | yes                 | —                             |
| Wild Hunt — Gangrel torpor rush                                                                                                                          | 🐺 House Decks                           |    12 |      81 |      **100%** | yes                 | —                             |
| Pack of Crows — Gangrel ranged Animalism                                                                                                                 | 🐺 House Decks                           |    12 |      75 |      **100%** | yes                 | —                             |
| Council of Elders — Camarilla Gangrel votes and Potence                                                                                                  | 🐺 House Decks                           |    12 |      77 |      **100%** | yes                 | —                             |
| Garou Pact — Gangrel and werewolf allies                                                                                                                 | 🐺 House Decks                           |    12 |      69 |      **100%** | yes                 | —                             |
| Gangrel Death Star — wall / intercept, 33 wins 2023–2026 (list: War of Ages 2026, Milos Krstic)                                                          | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| Goratrix High Tower — wall / intercept, 21 wins 2012–2026 (list: François Villon 2026, Mailton Silva)                                                    | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Girls — masters / few actions, 21 wins 2015–2026 (list: Liga Asturiana I 2026, Noé Grigera Fernández)                                                    | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| Ventrue! Grinder — combat wall, 18 wins 2009–2023 (list: Crusade Vitebsk 2023, Dmitriy Konstantinov)                                                     | 📜 TWDA Archetypes · Ventrue antitribu   |    12 |      86 |      **100%** | yes                 | —                             |
| Uma coisa é uma coisa, outra coisa é outra coisa. — wall / intercept, 15 wins 2023–2026 (list: Enemy at the Gates 2026, Gyula Erdős)                     | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| The Return of the Queen — stealth bleed, 14 wins 2015–2026 (list: Origins - Sunday 2026, Martin Weinmayer)                                               | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| Lobisomem america em campina 2.0 — wall / intercept, 14 wins 2023–2026 (list: Symposium Italicum MMXXVI 2026, Federico Neri)                             | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| Ventrue — combat wall, 13 wins 2012–2022 (list: Immaterium Tournament 2 2022, Thomas Morieul)                                                            | 📜 TWDA Archetypes · Ventrue             |    12 |      80 |      **100%** | yes                 | —                             |
| Stanislava — stealth bleed, 13 wins 2018–2026 (list: Gulf Coast Roast III - Leg 4 - New Orleans 2026, Logan Jameson-Hatch)                               | 📜 TWDA Archetypes · Gangrel             |    13 |      90 |      **100%** | yes                 | —                             |
| The Bleeding Vignes — stealth bleed, 12 wins 2006–2024 (list: Standard Preconstructed 2024, Ruben Feldman)                                               | 📜 TWDA Archetypes · Ventrue             |    12 |      90 |      **100%** | yes                 | —                             |
| Ventrue grinder — combat wall, 12 wins 2012–2026 (list: Italian NC 2026 2026, Federico Ferrarini)                                                        | 📜 TWDA Archetypes · Ventrue antitribu   |    12 |      90 |      **100%** | yes                 | —                             |
| Anson Gun with Brujah — rush / combat, 11 wins 2009–2024 (list: 3rd Game of Malkav - Helsinki, Finland 2024, Jyri Puhakka)                               | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| mINIMAL sTYLE — rush / combat, 11 wins 2009–2012 (list: NC Round 2012, Milos Krstic)                                                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Ministro chupista — wall / intercept, 11 wins 2023–2026 (list: Tchau Day e até breve! 2026, Kelno Espírito Santo)                                        | 📜 TWDA Archetypes · Ministry            |    12 |      90 |      **100%** | yes                 | —                             |
| Girls Will Find Revelations in America — masters / few actions, 10 wins 2009–2013 (list: NAC 2013 - Late-Night Last Chance Qualifier 2013, Tiago Brum)   | 📜 TWDA Archetypes · Multi-clan          |    12 |      81 |      **100%** | yes                 | —                             |
| Nephandus — masters / few actions, 10 wins 2010–2024 (list: Les anarchs ont pris Marseille 2023, Laurent Ribeyre)                                        | 📜 TWDA Archetypes · Tremere antitribu   |    12 |      80 |      **100%** | yes                 | —                             |
| Weenie DEM — stealth bleed, 10 wins 2010–2025 (list: Army of Rats 2025, Gabriel Gomes de Oliveira)                                                       | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Emerald Legionnaires — combat wall, 10 wins 2021–2026 (list: Liga GL/PT 26-27 - A New Night 2026, Luis Sancho)                                           | 📜 TWDA Archetypes · Harbinger of Skulls |    12 |      90 |      **100%** | yes                 | —                             |
| The Revenge of Ceoris — wall / intercept, 10 wins 2024–2026 (list: EC WoN 2026 - Tuesday — The Tourney of Crimson War 2026, Rodinei Teixeira de Camargo) | 📜 TWDA Archetypes · Tremere antitribu   |    12 |      90 |      **100%** | yes                 | —                             |
| Organized Bleed Resistance — combat wall, 10 wins 2024–2026 (list: Paulistão réunion 2026 2026, Filipe Bezerra)                                          | 📜 TWDA Archetypes · Tzimisce            |    12 |      90 |      **100%** | yes                 | —                             |
| Khazar's Diary — allies, 9 wins 2007–2013 (list: Show of Force Silicon Valley Qualifier 2013, Chris Shorb)                                               | 📜 TWDA Archetypes · Giovanni            |    12 |      71 |      **100%** | yes                 | —                             |
| Nana ANI tablets — rush / combat, 9 wins 2010–2019 (list: Empowering the Puppet King 2019, Jorge Delgado)                                                | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Resistência Anarch — rush / combat, 9 wins 2014–2023 (list: Bem vindos à Fortaleza 2023, Mailton Silva)                                                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Io non parlo Politichese — stealth bleed, 9 wins 2025–2026 (list: Italian Tour 2026 - SIXTH SIN - SLOTH: MILANO 2026, Damiano Ghiaroni)                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Aviary — masters / few actions, 8 wins 2011–2014 (list: Survivalist Qualifier Tour 2014, Alessandro Donati)                                              | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| TWD A Fortnight of Bad Dreams V5 — stealth bleed, 8 wins 2024–2026 (list: NAC WoN 2026 - Event 4 2026, Darby Keeney)                                     | 📜 TWDA Archetypes · Ravnos              |    12 |      77 |      **100%** | yes                 | —                             |
| Baron protean — wall / intercept, 8 wins 2024–2026 (list: League France 2026: Reims 2026, Vincent Ripoll)                                                | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| SpeedShambling — allies, 7 wins 2006–2008 (list: French NCQ 2008, Yannick Gibert)                                                                        | 📜 TWDA Archetypes · Giovanni            |    12 |      80 |      **100%** | yes                 | —                             |
| Lasombra Nocturns — stealth bleed, 7 wins 2009–2020 (list: Summer Moon 2020, Moisés Ferrer Gallegos)                                                     | 📜 TWDA Archetypes · Lasombra            |    12 |      77 |      **100%** | yes                 | —                             |
| Tremere! Claws & Mages — rush / combat, 7 wins 2019–2024 (list: Night In My Hands 2024, Roy Opitz)                                                       | 📜 TWDA Archetypes · Gargoyle            |    24 |      84 |      **100%** | yes                 | —                             |
| tito — stealth bleed, 7 wins 2020–2026 (list: Twilight Camp 4': Hyper Champion Edition Plus 2026, Roberto José Montero Quezada)                          | 📜 TWDA Archetypes · Ravnos              |    12 |      75 |      **100%** | yes                 | —                             |
| Ghedão — rush / combat, 7 wins 2021–2026 (list: Molly MacDonald 2026, Antônio Caio)                                                                      | 📜 TWDA Archetypes · Ministry            |    12 |      90 |      **100%** | yes                 | —                             |
| Fee Stake Brujah — rush / combat, 7 wins 2023–2026 (list: Open Season: Kindred restructure 2026, Edgar David Caudillo Garrido)                           | 📜 TWDA Archetypes · Brujah              |    12 |      90 |      **100%** | yes                 | —                             |
| Kalinda — rush / combat, 7 wins 2025–2026 (list: Siege of Göcsej II 2026, Donát Adorján)                                                                 | 📜 TWDA Archetypes · Banu Haqim          |    12 |      78 |      **100%** | yes                 | —                             |
| Haqim's Law: Protection — rush / combat, 7 wins 2025–2026 (list: 1º Campeonato Carioca V5 de VtES 2026, José Fontenele)                                  | 📜 TWDA Archetypes · Banu Haqim          |    12 |      90 |      **100%** | yes                 | —                             |
| Aim & Chain — stealth bleed, 6 wins 2009–2024 (list: Quickness 2024, Guilhem Marrannes)                                                                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Rebeca jost — wall / intercept, 6 wins 2015–2023 (list: Road to the Spanish Nationals 2023, Juan Luis Mejías Luna)                                       | 📜 TWDA Archetypes · Multi-clan          |    12 |      81 |      **100%** | yes                 | —                             |
| Nephandesso — allies, 6 wins 2016–2018 (list: Paulistão Raiz 2018, Desso Alastor)                                                                        | 📜 TWDA Archetypes · Tremere antitribu   |    12 |      90 |      **100%** | yes                 | —                             |
| Alpha Beta — rush / combat, 6 wins 2022–2025 (list: 1st CCB Tomahawk 2025, Tiago Guedes)                                                                 | 📜 TWDA Archetypes · Brujah              |    12 |      90 |      **100%** | yes                 | —                             |
| Gangrel Grinder — combat wall, 6 wins 2023–2025 (list: Liga Powerbase JF 2025 Fevereiro 2025, Gabriel d'Agosto)                                          | 📜 TWDA Archetypes · Gangrel             |    12 |      79 |      **100%** | yes                 | —                             |
| Defy the Edict of Worms — stealth bleed, 6 wins 2024–2026 (list: Festeggiamo Baba Yaga 2026, Diego Di Nicolantonio)                                      | 📜 TWDA Archetypes · Tzimisce            |    12 |      86 |      **100%** | yes                 | —                             |
| No me dejan jugar tupdogs ni gangrel, sadge — wall / intercept, 6 wins 2025–2026 (list: War Party - CometCon'26 2026, Jaddou Nasra)                      | 📜 TWDA Archetypes · Tzimisce            |    12 |      90 |      **100%** | yes                 | —                             |
| el amor de los feos — rush / combat, 5 wins 1999–2013 (list: Unmada te da pomada 2013, Jonatan Reino)                                                    | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Le Giovanni — stealth bleed, 5 wins 2007–2013 (list: Croatian ECQ 2013, Goran Damjanic)                                                                  | 📜 TWDA Archetypes · Giovanni            |    12 |      90 |      **100%** | yes                 | —                             |
| legacy of pander — votes, 5 wins 2007–2022 (list: Campeonato Cearense 2022 2022, Cicero Jannyson)                                                        | 📜 TWDA Archetypes · Pander              |    12 |      60 |      **100%** | yes                 | —                             |
| Death Star Pete — votes, 5 wins 2008–2012 (list: NAC 2012 Day 2 - Shadow Twin 2012, Peter Oh)                                                            | 📜 TWDA Archetypes · Banu Haqim          |    12 |      75 |      **100%** | yes                 | —                             |
| Ventrue Anti 1.1 — combat wall, 5 wins 2009–2012 (list: Jyhad to the Maxxx 2012, Gyula Erdős)                                                            | 📜 TWDA Archetypes · Ventrue antitribu   |    12 |      90 |      **100%** | yes                 | —                             |
| Howler — combat wall, 5 wins 2010–2014 (list: Marato de TV3 2014, Sergi Matalonga)                                                                       | 📜 TWDA Archetypes · Ahrimane            |    12 |      90 |      **100%** | yes                 | —                             |
| Ozempic Clown — stealth bleed, 5 wins 2012–2025 (list: Canadian NC 2025 2025, Christian Chénard)                                                         | 📜 TWDA Archetypes · Ravnos              |    12 |      60 |      **100%** | yes                 | —                             |
| Spanish Ladies AV — stealth bleed, 5 wins 2012–2019 (list: Battle for Skåne "Claiming the throne" 2019, Mårten Cederholm)                                | 📜 TWDA Archetypes · Multi-clan          |    12 |      65 |      **100%** | yes                 | —                             |
| REMELEXO — rush / combat, 5 wins 2013–2018 (list: Hungarian Grand Prix 2018, Dávid Farkas)                                                               | 📜 TWDA Archetypes · Akunanse            |    12 |      90 |      **100%** | yes                 | —                             |
| Finnish Politics — rush / combat, 5 wins 2013–2024 (list: Hostile Takeover 2024, Tiago Honorato de Castro Ramos)                                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      65 |      **100%** | yes                 | —                             |
| Six Demon Bag #2 — stealth bleed, 5 wins 2015–2024 (list: Origins - Friday 2 2024, Darby Keeney)                                                         | 📜 TWDA Archetypes · Baali               |    12 |      78 |      **100%** | yes                 | —                             |
| Adivina quien viene a verte — combat wall, 5 wins 2016–2024 (list: La vida es un bleeder y yo no deflecto II 2024, David Tomasetti)                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| (Sem título): Survivor Is Paramour — stealth bleed, 5 wins 2022–2025 (list: 10th Game of Malkav 2025, Tero Aalto)                                        | 📜 TWDA Archetypes · Baali               |    12 |      68 |      **100%** | yes                 | —                             |
| Justin Beiber in Coachella — rush / combat, 5 wins 2023–2026 (list: April 2026 Standard Tournament 2026, Ernest Andrew Ellis)                            | 📜 TWDA Archetypes · Banu Haqim          |    12 |      90 |      **100%** | yes                 | —                             |
| Capuchin the Rich — wall / intercept, 5 wins 2023–2026 (list: Silesia Nightfall 2026, Lukáš Vrbický)                                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      85 |      **100%** | yes                 | —                             |
| Rock Paper Torpor — rush / combat, 5 wins 2023–2025 (list: Rage of Apedemak (JOL) 2025, Antonio Cobo Cuenca)                                             | 📜 TWDA Archetypes · Gargoyle            |    28 |      90 |      **100%** | yes                 | —                             |
| Ravnos Thor toolbox — stealth bleed, 5 wins 2024–2026 (list: 4th Road to Pulled Fang #15 2026, Jan Kočí)                                                 | 📜 TWDA Archetypes · Ravnos              |    12 |      90 |      **100%** | yes                 | —                             |
| Dorka's Pin Puppies — wall / intercept, 5 wins 2025–2026 (list: Daring the Summer in Bratislava 2026, Máté Vaka)                                         | 📜 TWDA Archetypes · Gangrel             |    12 |      72 |      **100%** | yes                 | —                             |
| The Endless Dance — wall / intercept, 5 wins 2025–2026 (list: Coterie Tactics CG 2026, Joab Rogerio Barbosa da Silva)                                    | 📜 TWDA Archetypes · Toreador            |    12 |      90 |      **100%** | yes                 | —                             |
| Czech nationals 2025 - BarAni — rush / combat, 5 wins 2025–2025 (list: Czech NC 2025 2025, Matej Lenarth)                                                | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Just Say NO — wall / intercept, 4 wins 2005–2014 (list: Rodríguez's Day, Season 1 2014, Miguel Andrés Ripoll)                                            | 📜 TWDA Archetypes · Tzimisce            |    12 |      71 |      **100%** | yes                 | —                             |
| Ahrimanes Wall Origins 2016 — rush / combat, 4 wins 2006–2016 (list: NAC WoN 2016 - Event 4 2016, Hugh Angseesing)                                       | 📜 TWDA Archetypes · Ahrimane            |    12 |      90 |      **100%** | yes                 | —                             |
| Family Never Forget — allies, 4 wins 2008–2014 (list: Survivors - Italian European Qualifier 2014, Nicola Lonardi)                                       | 📜 TWDA Archetypes · Giovanni            |    12 |      79 |      **100%** | yes                 | —                             |
| Rose of the Devil's Garden — stealth bleed, 4 wins 2008–2016 (list: Ropecon Finnish ECQ 2016, Janne Lönnqvist)                                           | 📜 TWDA Archetypes · Gangrel             |    12 |      80 |      **100%** | yes                 | —                             |
| Deck Kiasyd — stealth bleed, 4 wins 2010–2016 (list: Belarusian NC 2016 2016, Dmitriy Belastotski)                                                       | 📜 TWDA Archetypes · Kiasyd              |    12 |      75 |      **100%** | yes                 | —                             |
| Catlike II — rush / combat, 4 wins 2011–2019 (list: Juizforano 2019 2019, Guilherme Machado)                                                             | 📜 TWDA Archetypes · Ahrimane            |    12 |      90 |      **100%** | yes                 | —                             |
| Fast Eddie — stealth bleed, 4 wins 2011–2014 (list: Last Chance Qualifier 2014, Ruben Feldman)                                                           | 📜 TWDA Archetypes · Malkavian antitribu |    12 |      74 |      **100%** | yes                 | —                             |
| Nana Buruki & Friends Ani/Pot Combat — rush / combat, 4 wins 2011–2016 (list: Constant Revolution: Lublin 2016, Tomasz Kliszewski)                       | 📜 TWDA Archetypes · Guruhi              |    12 |      77 |      **100%** | yes                 | —                             |
| Gubbarna — stealth bleed, 4 wins 2012–2014 (list: The Garou Rim Monthly VI - Year of Fortune 2014, Toni Karjalainen)                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| Khazar NACh — allies, 4 wins 2012–2023 (list: Chilean NC 2023 2023, Luis Espejo)                                                                         | 📜 TWDA Archetypes · Giovanni            |    12 |      90 |      **100%** | yes                 | —                             |
| Team Jacob — allies, 4 wins 2012–2013 (list: EC 2013 - First Chance Qualifier 2013, Marko Saari)                                                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| Helena — combat wall, 4 wins 2014–2026 (list: Taberneira, Traga o Bleed! 2026, Thiago Sousa)                                                             | 📜 TWDA Archetypes · Toreador            |    12 |      90 |      **100%** | yes                 | —                             |
| SaRod x Mistress Fanchon big caps vote and bleed — stealth bleed, 4 wins 2015–2016 (list: Spanish NC 2016 2016, Sandro Rodrigues)                        | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| Press 9 to Call the Great Beast — stealth bleed, 4 wins 2016–2025 (list: Belgian NC 2025 2025, Jesper Bøje)                                              | 📜 TWDA Archetypes · Baali               |    12 |      78 |      **100%** | yes                 | —                             |
| TITANIC — stealth bleed, 4 wins 2017–2022 (list: Galo da Madrugada 2022, Joab Rogerio Barbosa da Silva)                                                  | 📜 TWDA Archetypes · Lasombra            |    12 |      90 |      **100%** | yes                 | —                             |
| Enkidu Anarch — combat wall, 4 wins 2019–2022 (list: EC2022 LCQ 2022, Otso Saariluoma)                                                                   | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Mira mi pistola, hace PUM PUM — combat wall, 4 wins 2020–2024 (list: En vessels la vida no es como queremos II 2024, Gaspar Vaquer)                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Desso sexudo — stealth bleed, 4 wins 2021–2024 (list: Sangue, Suor e Cartas (Blood, Sweat and Cards) 2024, William Feitosa)                              | 📜 TWDA Archetypes · Ventrue             |    12 |      90 |      **100%** | yes                 | —                             |
| Khursidwall — combat wall, 4 wins 2022–2023 (list: Bloodstorm of Lublin 2023, Maciej Frankowiak)                                                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Ippal sai kkin Righetti — stealth bleed, 4 wins 2023–2026 (list: ACC2026 in Japan 2026, Joscar Gamaliel Malacaman)                                       | 📜 TWDA Archetypes · Tremere             |    12 |      80 |      **100%** | yes                 | —                             |
| Inverted Pyramid — wall / intercept, 4 wins 2023–2025 (list: Loughman’s Birthday Part 1: The Eldest Command Undeath 2025, Will Matson)                   | 📜 TWDA Archetypes · Multi-clan          |    12 |      78 |      **100%** | yes                 | —                             |
| Get to the choppa! — stealth bleed, 4 wins 2023–2026 (list: The Vics Melbourne 2026 2026, Bert Perry)                                                    | 📜 TWDA Archetypes · Malkavian           |    12 |      90 |      **100%** | yes                 | —                             |
| Malgorzata — combat wall, 4 wins 2024–2024 (list: First 30Th 2024, Mark Virsinger)                                                                       | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Protean barons — wall / intercept, 4 wins 2024–2025 (list: Fee Stake: Warsaw #21 2025, Lech Ivanov)                                                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| TWD Bram Flakes — toolbox, 4 wins 2024–2026 (list: NAC WoN 2026 - Event 8 2026, Darby Keeney)                                                            | 📜 TWDA Archetypes · Tremere antitribu   |    12 |      71 |      **100%** | yes                 | —                             |
| Perché bleddare? — allies, 4 wins 2024–2026 (list: Vambeer III 2026, Tommaso Chiodi)                                                                     | 📜 TWDA Archetypes · Tzimisce            |    12 |      60 |      **100%** | yes                 | —                             |
| H AE VE N _ 13 — rush / combat, 4 wins 2024–2025 (list: Adrino Manauara 2025, Lucas Teixeira)                                                            | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| To Protect and to Serve — rush / combat, 4 wins 2025–2026 (list: TCG Webshop Vampire League 2026 Round VI 2026, Martin Weinmayer)                        | 📜 TWDA Archetypes · Gargoyle            |    30 |      90 |      **100%** | yes                 | —                             |
| Life is Harder — stealth bleed, 4 wins 2025–2026 (list: EC WoN 2026 - Monday — The Tourney of Pestilence 2026, Norbert Flasko)                           | 📜 TWDA Archetypes · Ravnos              |    12 |      90 |      **100%** | yes                 | —                             |
| The Evil Marko Experience — wall / intercept, 4 wins 2025–2026 (list: Second Tradition: Domain 2026, Joab Rogerio Barbosa da Silva)                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      88 |      **100%** | yes                 | —                             |
| Juliette BBB — stealth bleed, 4 wins 2026–2026 (list: 3º Fortaleza V5 2026, Isaac Abel)                                                                  | 📜 TWDA Archetypes · Malkavian           |    12 |      90 |      **100%** | yes                 | —                             |
| Miss Caine wants a puppy — rush / combat, 4 wins 2026–2026 (list: 12th Game of Malkav 2026, Bram Van Stappen)                                            | 📜 TWDA Archetypes · Multi-clan          |    12 |      72 |      **100%** | yes                 | —                             |
| The Immortal — votes, 3 wins 2003–2003 (list: CCHQ Saturday Socials III 2003, Leslie William Tatel)                                                      | 📜 TWDA Archetypes · Ventrue             |    12 |      90 |      **100%** | yes                 | —                             |
| I never thought of a name for the deck — votes, 3 wins 2004–2007 (list: Dark Cellars 2007, Peter Bouwman)                                                | 📜 TWDA Archetypes · Toreador antitribu  |    12 |      90 |      **100%** | yes                 | —                             |
| Corine has a changeling tongue — combat wall, 3 wins 2004–2005 (list: Metz Tournament 2005, Sébastien Varrette)                                          | 📜 TWDA Archetypes · Tzimisce            |    12 |      90 |      **100%** | yes                 | —                             |
| The reincarnation of an ornithologist — combat wall, 3 wins 2006–2008 (list: January V:tES 2008, Erik Torstensson)                                       | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Cholinesterase Inhibition - Last Call — stealth bleed, 3 wins 2007–2010 (list: Powerbase: Los Angeles Event #2 2010, Darby Keeney)                       | 📜 TWDA Archetypes · Malkavian antitribu |    12 |      71 |      **100%** | yes                 | —                             |
| Rock cats & friends — allies, 3 wins 2007–2013 (list: Spanish ECQ 2013, Noel Giménez Infante)                                                            | 📜 TWDA Archetypes · Multi-clan          |    12 |      77 |      **100%** | yes                 | —                             |
| Le fourbe et ses amis invisible — allies, 3 wins 2007–2010 (list: The Hunt for Kemintiri - Miniqualifier Tour 2010, Patrizio Zippone)                    | 📜 TWDA Archetypes · Lasombra            |    12 |      90 |      **100%** | yes                 | —                             |
| Rafinha Osebo Wall — combat wall, 3 wins 2008–2009 (list: Tournament 2009, Rafael Pereira de Aguiar)                                                     | 📜 TWDA Archetypes · Osebo               |    12 |      90 |      **100%** | yes                 | —                             |
| KOKO I HATE YOU!!! — rush / combat, 3 wins 2008–2015 (list: 1º Campeonato extra de 2015 2015, Mailton Silva)                                             | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Canadian Mafiaoso — bleed, 3 wins 2008–2008 (list: Winnipeg MQ - Tuesday 2008, Hugh Angseesing)                                                          | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| Owain and His Merry Band of Assholes, 2018 Edition — stealth bleed, 3 wins 2008–2018 (list: NAC 2018 Day 2 2018, Bob Joseph)                             | 📜 TWDA Archetypes · Ventrue antitribu   |    12 |      90 |      **100%** | yes                 | —                             |
| Piper Ghoul — allies, 3 wins 2008–2013 (list: Fee Stake: Lublin 2013, Tomasz Kliszewski)                                                                 | 📜 TWDA Archetypes · Multi-clan          |    12 |      63 |      **100%** | yes                 | —                             |
| Los pricipes de siempre — stealth bleed, 3 wins 2008–2009 (list: Powerbase Cataluña 2009, Sergio Gracia)                                                 | 📜 TWDA Archetypes · Ventrue             |    12 |      77 |      **100%** | yes                 | —                             |
| Enkil Robin Song Deep Cog — wall / intercept, 3 wins 2009–2010 (list: Monday Mayhem XIV 2010, Otso Saariluoma)                                           | 📜 TWDA Archetypes · Nosferatu           |    12 |      83 |      **100%** | yes                 | —                             |
| Draba Jack — combat wall, 3 wins 2009–2013 (list: Jann Berger's "F" is for Flash 2013, Robert Goudie)                                                    | 📜 TWDA Archetypes · Ravnos              |    12 |      85 |      **100%** | yes                 | —                             |
| Lasombra Nocturna — stealth bleed, 3 wins 2009–2010 (list: Portuguese European Qualifier 2010, Hugh Angseesing)                                          | 📜 TWDA Archetypes · Lasombra            |    12 |      85 |      **100%** | yes                 | —                             |
| AUS Wall — wall / intercept, 3 wins 2009–2011 (list: Assamite Stage 2011, Francesco Gallareto)                                                           | 📜 TWDA Archetypes · Multi-clan          |    12 |      79 |      **100%** | yes                 | —                             |
| Presence Bleed — wall / intercept, 3 wins 2009–2011 (list: English ECQ 2011, Norbert Flasko)                                                             | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| Gorditos Power Again — votes, 3 wins 2010–2011 (list: Nuevo Principado 2011, Oriol Pubill)                                                               | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Nobody expects the Shattering Crescendo. — stealth bleed, 3 wins 2010–2019 (list: Belgrade Open 2019, Djordje Bjelajac)                                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      79 |      **100%** | yes                 | —                             |
| Unnamed_Evil Eye — stealth bleed, 3 wins 2010–2020 (list: Pulled Fang #9 - Czech NC 2020 2020, Jakub Rypar)                                              | 📜 TWDA Archetypes · Baali               |    12 |      86 |      **100%** | yes                 | —                             |
| Deranged & Unchained 2025 — masters / few actions, 3 wins 2010–2025 (list: Queensland State Championship 2025 2025, Bert Perry)                          | 📜 TWDA Archetypes · Malkavian           |    12 |      80 |      **100%** | yes                 | —                             |
| Bleed them all — stealth bleed, 3 wins 2010–2011 (list: Water to Blood 2011, Oriol Pubill)                                                               | 📜 TWDA Archetypes · Kiasyd              |    12 |      90 |      **100%** | yes                 | —                             |
| Dmitra Calls the Shots — votes, 3 wins 2010–2022 (list: Origins - Forced Awakening 2022, Adam Hulse)                                                     | 📜 TWDA Archetypes · Brujah              |    12 |      70 |      **100%** | yes                 | —                             |
| Akunanse 16 wakes — rush / combat, 3 wins 2010–2011 (list: If I Was Your Vampire 2011, Martin Varga)                                                     | 📜 TWDA Archetypes · Akunanse            |    12 |      82 |      **100%** | yes                 | —                             |
| True Power v2 — wall / intercept, 3 wins 2010–2015 (list: Breaking the Meta 2015, Péter Botos)                                                           | 📜 TWDA Archetypes · True Brujah         |    12 |      90 |      **100%** | yes                 | —                             |
| Tupdog — allies, 3 wins 2011–2013 (list: Italian ECQ 2013, Danilo Torrisi)                                                                               | 📜 TWDA Archetypes · Gargoyle            |    28 |      90 |      **100%** | yes                 | —                             |
| Ira — combat wall, 3 wins 2011–2011 (list: Helen Fairchild 2011, Matt Guinn)                                                                             | 📜 TWDA Archetypes · Toreador            |    12 |      88 |      **100%** | yes                 | —                             |
| Tremere — combat wall, 3 wins 2011–2013 (list: New Blood 2013, Moisés Ferrer Gallegos)                                                                   | 📜 TWDA Archetypes · Tremere             |    12 |      75 |      **100%** | yes                 | —                             |
| Tap And Bleed — rush / combat, 3 wins 2011–2012 (list: Polska Liga VTES 2012, Arkadiusz Modzelewski)                                                     | 📜 TWDA Archetypes · Gangrel antitribu   |    12 |      74 |      **100%** | yes                 | —                             |
| debate 1.0 — toolbox, 3 wins 2011–2012 (list: Italian Qualifier Tour 8th stage - Valerius Maior Adv 2012, Nicola Lonardi)                                | 📜 TWDA Archetypes · Brujah              |    12 |      63 |      **100%** | yes                 | —                             |
| Arika Special — stealth bleed, 3 wins 2011–2011 (list: Web of Knives Recruit IV 2011, Breno Pedretti)                                                    | 📜 TWDA Archetypes · Ventrue             |    12 |      89 |      **100%** | yes                 | —                             |
| I'll be watching you — combat wall, 3 wins 2011–2021 (list: Torneio Mineiro 2021, Tiago Honorato de Castro Ramos)                                        | 📜 TWDA Archetypes · Banu Haqim          |    12 |      90 |      **100%** | yes                 | —                             |
| Bleed by Superior Political Power — stealth bleed, 3 wins 2011–2014 (list: Genova Tournament 2014, Vincenzo Rotondo)                                     | 📜 TWDA Archetypes · Lasombra            |    12 |      90 |      **100%** | yes                 | —                             |
| Officina della Bistecca — allies, 3 wins 2012–2015 (list: Italian Qualifier Tour, Last Stand - Barga 2015, Alessandro Donati)                            | 📜 TWDA Archetypes · Tzimisce            |    12 |      60 |      **100%** | yes                 | —                             |
| Porque esto es África — stealth bleed, 3 wins 2012–2012 (list: Spanish NC 2012 2012, Soufiane Bouzouf)                                                   | 📜 TWDA Archetypes · Ishtarri            |    12 |      90 |      **100%** | yes                 | —                             |
| Unmada and Lutz — votes, 3 wins 2012–2016 (list: NAC 2016 Day 1 2016, Ivan Marin-Rivas)                                                                  | 📜 TWDA Archetypes · Malkavian           |    12 |      74 |      **100%** | yes                 | —                             |
| Enkidu PRO CEL — rush / combat, 3 wins 2012–2022 (list: Tournoi Vitrolles 2022, Orian Gissler)                                                           | 📜 TWDA Archetypes · Multi-clan          |    13 |      90 |      **100%** | yes                 | —                             |
| Schwerpunkt Principle — stealth bleed, 3 wins 2012–2020 (list: 4th Elder Library War 2020, Otso Saariluoma)                                              | 📜 TWDA Archetypes · Ventrue             |    12 |      82 |      **100%** | yes                 | —                             |
| Shalmath History — stealth bleed, 3 wins 2012–2013 (list: French ECQ 2013, Mehdi Mazni)                                                                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      85 |      **100%** | yes                 | —                             |
| weenie Animalism minimal: "Ich bin eine von wir" — rush / combat, 3 wins 2012–2016 (list: German NC 2016 2016, Bram Van Stappen)                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Panders votos con 2 Inners — votes, 3 wins 2013–2020 (list: Summer Rumble 2020, Joscha Düll)                                                             | 📜 TWDA Archetypes · Pander              |    12 |      80 |      **100%** | yes                 | —                             |
| The Tremere War Chantry — combat wall, 3 wins 2013–2018 (list: 6th Hiekkaharju Nightmare 2018, Mikko Hyvärinen)                                          | 📜 TWDA Archetypes · Tremere             |    12 |      90 |      **100%** | yes                 | —                             |
| Stanislava & Lazverinus — stealth bleed, 3 wins 2013–2015 (list: Sulamericano - SAC 2015 2015, Luís Otávio Franco Martins)                               | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| With some more little help from Giotto — stealth bleed, 3 wins 2013–2014 (list: Fanfare for Elysium 2014, Vincent Ripoll)                                | 📜 TWDA Archetypes · Multi-clan          |    12 |      75 |      **100%** | yes                 | —                             |
| Mono Auspex — wall / intercept, 3 wins 2013–2018 (list: Brazilian NC 2018 2018, Fernanda Nunes)                                                          | 📜 TWDA Archetypes · Multi-clan          |    13 |      90 |      **100%** | yes                 | —                             |
| The better Goratrix — combat wall, 3 wins 2014–2016 (list: New Hope 2016, Alain Greiner)                                                                 | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| Gastrite — combat wall, 3 wins 2014–2015 (list: Lonely Day 2015, Fernanda Nunes)                                                                         | 📜 TWDA Archetypes · Tzimisce            |    12 |      90 |      **100%** | yes                 | —                             |
| minimalism is black and you are dead — votes, 3 wins 2014–2018 (list: French CCQ 2018, Marius Iscru)                                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      60 |      **100%** | yes                 | —                             |
| Giotto con bichos gordos — stealth bleed, 3 wins 2015–2021 (list: El Despertar de los Fundadores 2021, Tomàs López Jiménez)                              | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Batman and Robin — combat wall, 3 wins 2016–2019 (list: PENTEX or Cry 2019, Fernanda Nunes)                                                              | 📜 TWDA Archetypes · Ventrue antitribu   |    12 |      89 |      **100%** | yes                 | —                             |
| Anson Gunz post-Parity Shift nerf — toolbox, 3 wins 2017–2022 (list: L'étreinte 2022, Jorge Delgado)                                                     | 📜 TWDA Archetypes · Multi-clan          |    13 |      77 |      **100%** | yes                 | —                             |
| La fin de l'époque Ashur — masters / few actions, 3 wins 2017–2024 (list: The Unacceptable Appearance Profile 2024, Marius Iscru)                        | 📜 TWDA Archetypes · Toreador            |    13 |      90 |      **100%** | yes                 | —                             |
| Saulot Towerwall Classic — wall / intercept, 3 wins 2017–2022 (list: Body of Sun 2022, Karim Baloul)                                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Black Jack — masters / few actions, 3 wins 2017–2018 (list: EC 2018 - Day 1 2018, Bram Van Stappen)                                                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Emerald Legionnaire — combat wall, 3 wins 2018–2019 (list: Aplocalypse VI 2019, Kamel Senni)                                                             | 📜 TWDA Archetypes · Harbinger of Skulls |    12 |      81 |      **100%** | yes                 | —                             |
| Hells Bells — stealth bleed, 3 wins 2018–2019 (list: Italian Grand Prix 2019/20 2019, Alessandro Donati)                                                 | 📜 TWDA Archetypes · Baali               |    12 |      90 |      **100%** | yes                 | —                             |
| Full Shift while you can — votes, 3 wins 2018–2019 (list: 2nd Great Symposium 2019, Lauri Salmi)                                                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Weenie Animalismo — rush / combat, 3 wins 2019–2020 (list: O Despertar de Fortaleza 2020, Cicero Jannyson)                                               | 📜 TWDA Archetypes · Multi-clan          |    12 |      80 |      **100%** | yes                 | —                             |
| MMPA Stealth bleed/vote — masters / few actions, 3 wins 2019–2019 (list: NAC 2019 Day 2 2019, Corey Brindley)                                            | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Wraits and hordes — allies, 3 wins 2019–2023 (list: Czech NC 2023 "Pulled fang #12" 2023, Daniel Gargulák)                                               | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Aksinya weenie PRE - Danish Nationals 2023 — masters / few actions, 3 wins 2019–2023 (list: Danish NC 2023 2023, Nikolaj Wendt)                          | 📜 TWDA Archetypes · Multi-clan          |    12 |      70 |      **100%** | yes                 | —                             |
| Lucian ponto cego — stealth bleed, 3 wins 2021–2022 (list: V Torneio Paraibano 2022, Percio Robelio)                                                     | 📜 TWDA Archetypes · Multi-clan          |    12 |      73 |      **100%** | yes                 | —                             |
| Me chame pelo meu nome (Call me by my name) — stealth bleed, 3 wins 2021–2024 (list: Valei-me! tá acabando o pool! 2024, Pedro Santana de Araújo Filho)  | 📜 TWDA Archetypes · Baali               |    12 |      90 |      **100%** | yes                 | —                             |
| Gangrel anarchs — combat wall, 3 wins 2022–2023 (list: Letter from Vienna V:tes Mini-Series part III - Wasserschloss Anif 2023, Jan Kočí)                | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| Royal with Cheese — stealth bleed, 3 wins 2022–2025 (list: Rage of Apademak 2025, Vincent Ripoll)                                                        | 📜 TWDA Archetypes · Multi-clan          |    13 |      90 |      **100%** | yes                 | —                             |
| Unspecified snakes — stealth bleed, 3 wins 2022–2024 (list: 6th Road to Pulled Fang #13 2024, Lukáš Simandl)                                             | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Reign of Lasombra — stealth bleed, 3 wins 2023–2023 (list: Granada by Night 2023, Javier Naranjo Ortiz)                                                  | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Ministry of Set — stealth bleed, 3 wins 2023–2024 (list: Purgas Haderach 2.0: ahora con más purgas 2024, Alberto Lozano)                                 | 📜 TWDA Archetypes · Ministry            |    12 |      90 |      **100%** | yes                 | —                             |
| Unforgiven Stanislava — stealth bleed, 3 wins 2023–2023 (list: December Dance Macabre 2023, Joscar Gamaliel Malacaman)                                   | 📜 TWDA Archetypes · Gangrel             |    12 |      78 |      **100%** | yes                 | —                             |
| 99 Problems — stealth bleed, 3 wins 2023–2024 (list: Tangle Hand of Los Angeles 2024, Milos Krstic)                                                      | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Matasuntha Makes it Look Easy — rush / combat, 3 wins 2024–2024 (list: Kagatanfest - Philippine NC 2024 2024, Joscar Gamaliel Malacaman)                 | 📜 TWDA Archetypes · Gangrel             |    13 |      90 |      **100%** | yes                 | —                             |
| Carthage Withering — masters / few actions, 3 wins 2024–2026 (list: Serbian NC 2026 "Reindoctrination in Belgrade" 2026, Nikica Novaković)               | 📜 TWDA Archetypes · Brujah              |    12 |      71 |      **100%** | yes                 | —                             |
| Ravnos Bleed — stealth bleed, 3 wins 2024–2025 (list: Torneio Daring the Dawn CG 2025, Maycon Alves)                                                     | 📜 TWDA Archetypes · Ravnos              |    12 |      74 |      **100%** | yes                 | —                             |
| Gangrel Grinder — combat wall, 3 wins 2024–2024 (list: Carding's Cannot ACC Tournament 2024, Boom Mendoza)                                               | 📜 TWDA Archetypes · Gangrel             |    12 |      90 |      **100%** | yes                 | —                             |
| Diana — wall / intercept, 3 wins 2024–2025 (list: Italian Tour 2025- Pordenone 2025, Giulio De Cicco)                                                    | 📜 TWDA Archetypes · Toreador            |    12 |      90 |      **100%** | yes                 | —                             |
| Gangrel No Council — wall / intercept, 3 wins 2024–2026 (list: Fee Stake: Lublin 2026 2026, Tomasz Pietkiewicz)                                          | 📜 TWDA Archetypes · Gangrel             |    12 |      80 |      **100%** | yes                 | —                             |
| Creme de Avela — stealth bleed, 3 wins 2024–2025 (list: Nada antes, longe, tchau 2025, Roberto Mautone Junior)                                           | 📜 TWDA Archetypes · Tzimisce            |    12 |      87 |      **100%** | yes                 | —                             |
| Execute Order: Unnamed — stealth bleed, 3 wins 2024–2026 (list: Grand Prix Vilnius 2026 2026, Diego Di Nicolantonio)                                     | 📜 TWDA Archetypes · Multi-clan          |    13 |      75 |      **100%** | yes                 | —                             |
| NaNeex — stealth bleed, 3 wins 2024–2025 (list: Hearts-A-Flame! 2025, Justin Bedford)                                                                    | 📜 TWDA Archetypes · Lasombra            |    12 |      90 |      **100%** | yes                 | —                             |
| Yesterday's Brutalism [72] — rush / combat, 3 wins 2025–2025 (list: EC 2025 - Day 2 2025, Nerijus Mikalajūnas)                                           | 📜 TWDA Archetypes · Multi-clan          |    12 |      72 |      **100%** | yes                 | —                             |
| HECATA FULL DAMAGE — allies, 3 wins 2025–2026 (list: On The Qui Vive 2026, Joab Rogerio Barbosa da Silva)                                                | 📜 TWDA Archetypes · Hecata              |    12 |      90 |      **100%** | yes                 | —                             |
| Anarch Auspex — combat wall, 3 wins 2025–2025 (list: Vaulderie de Novembro 2025, Lu Semprebon)                                                           | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| The Downward Spiral — wall / intercept, 3 wins 2025–2026 (list: CNPT - New Moon 2026, Eduardo Manuel Mateus)                                             | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Just a little bit crazy — stealth bleed, 3 wins 2025–2026 (list: Dutch NC 2026 "Ritual of the Bitter Rose" 2026, Erica Ferreira de Souza)                | 📜 TWDA Archetypes · Malkavian           |    12 |      83 |      **100%** | yes                 | —                             |
| New path of emerald legionnaire — wall / intercept, 3 wins 2025–2026 (list: Liga Madrileña 1 - Primer torneo Baronía Sur 2026, Julio García Martín)      | 📜 TWDA Archetypes · Harbinger of Skulls |    13 |      83 |      **100%** | yes                 | —                             |
| Romeo And Juliet — votes, 3 wins 2026–2026 (list: Liga Andaluza 2026/27 J2 Malaga 2026, Mariano Carbonero Román)                                         | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Agnieszka, The Unbreakable [Joab Version] — combat wall, 3 wins 2026–2026 (list: Eyes of Argus CG 2026, Joab Rogerio Barbosa da Silva)                   | 📜 TWDA Archetypes · Multi-clan          |    12 |      90 |      **100%** | yes                 | —                             |
| Casinha de sapê — combat wall, 3 wins 2026–2026 (list: Jogos de Guerra - Novembro da Confraternização dos Cainitas 2026, Lázaro Rodrigues)               | 📜 TWDA Archetypes · Tzimisce            |    12 |      90 |      **100%** | yes                 | —                             |

**215 of 229 playable as printed**, and **229 of
229 at 100% implemented**. Every card in every precon is a V5 card, so this
table moves only if the V5 pool does — the library waves of §6 widen the pool
AROUND these decks, not inside them.

## Precon decks outside V5

The 49 preconstructed decks the rest of the KRCG snapshot ships.
**None of these are in the pool**: `build-registry.mts` hands `collectPrecons`
the V5 sets alone, deliberately, so a widened card can never drag its legacy
set's precons in half-built. This table is a REPORT — it admits nothing and
changes no config. It is here to answer one question the V5 table cannot:
**how far is the pool from dealing a real legacy deck?**

**Implemented %** is the same rule as above — card copies whose card is in the
registry and built — so it rises only as the §6 library waves land. A deck at
40% is 40% of its CARD COPIES, not of its distinct cards; the commonest cards
in VTES are the ones already built.

**"Legal shape" is NOT the V5 table's "playable as printed".** That verdict
also requires nothing unimplemented, and by that rule every row here would
read "no" and the column would say nothing. This one asks the deck-legality
question ALONE — a crypt of 12+, a library of 60–90, one crypt group or
two consecutive (p. 4, p. 14) — and leaves implementation to the column beside
it. A deck needs BOTH columns before it can be dealt.

Two decks are left out on purpose, at the owner's word (2026-09-15):

- **Not decks.** Several `precon` entries in the snapshot are bundles, tins or
  print-on-demand singles lists rather than preconstructed decks —
  2018 Humble Bundle, Anthology, Heirs to the Blood Reprint, Keepers of Tradition Reprint, Print on Demand, Tenth Anniversary, The Unaligned. Tenth Anniversary's tins are 100 distinct cards
  at one copy each and Print on Demand is 943: a list with one copy of
  everything is not a deck list.
- **Originals of re-releases.** Where the same clan deck exists as an original
  and as a later re-release, the **re-release is listed and the original
  dropped**. Only two products qualify, confirmed by release date rather than
  by memory: **Camarilla Edition (2002) → First Blood (2019)** and
  **Final Nights (2001) → Lords of the Night (2007)**. Camarilla Edition's
  *Brujah* has no First Blood counterpart, so it is not the original OF
  anything and stays.

| Deck                            | Set                   | Year | Crypt | Library | Implemented % | Legal shape | Why not                       |
| ------------------------------- | --------------------- | ---: | ----: | ------: | ------------: | ----------- | ----------------------------- |
| Brujah antitribu                | Sabbat War            | 2000 |    12 |      77 |      **100%** | yes         | —                             |
| Lasombra                        | Sabbat War            | 2000 |    12 |      77 |      **100%** | yes         | —                             |
| Tzimisce                        | Sabbat War            | 2000 |    12 |      77 |      **100%** | yes         | —                             |
| Ventrue antitribu               | Sabbat War            | 2000 |    12 |      77 |      **100%** | yes         | —                             |
| Brujah                          | Camarilla Edition     | 2002 |    12 |      77 |      **100%** | yes         | —                             |
| Anarch Barons                   | Anarchs               | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Anarch Gang                     | Anarchs               | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Gangrel                         | Anarchs               | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Malkavian antitribu             | Black Hand            | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Nosferatu antitribu             | Black Hand            | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Toreador antitribu              | Black Hand            | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Tremere antitribu               | Black Hand            | 2003 |    12 |      77 |      **100%** | yes         | —                             |
| Alastors                        | Kindred Most Wanted   | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Anathema                        | Kindred Most Wanted   | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Baali                           | Kindred Most Wanted   | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Gangrel antitribu               | Kindred Most Wanted   | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Akunanse                        | Legacies of Blood     | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Guruhi                          | Legacies of Blood     | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Ishtarri                        | Legacies of Blood     | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Osebo                           | Legacies of Blood     | 2005 |    12 |      77 |      **100%** | yes         | —                             |
| Brujah antitribu                | Third Edition         | 2006 |    12 |      77 |      **100%** | yes         | —                             |
| Malkavian antitribu             | Third Edition         | 2006 |    12 |      77 |      **100%** | yes         | —                             |
| Starter Kit Brujah antitribu    | Third Edition         | 2006 |     6 |      44 |      **100%** | no          | crypt 6 < 12; library 44 < 60 |
| Starter Kit Malkavian antitribu | Third Edition         | 2006 |     5 |      43 |      **100%** | no          | crypt 5 < 12; library 43 < 60 |
| Starter Kit Tremere antitribu   | Third Edition         | 2006 |     6 |      44 |      **100%** | no          | crypt 6 < 12; library 44 < 60 |
| Starter Kit Tzimisce            | Third Edition         | 2006 |     6 |      44 |      **100%** | no          | crypt 6 < 12; library 44 < 60 |
| Tremere antitribu               | Third Edition         | 2006 |    12 |      77 |      **100%** | yes         | —                             |
| Tzimisce                        | Third Edition         | 2006 |    12 |      77 |      **100%** | yes         | —                             |
| Assamite                        | Lords of the Night    | 2007 |    12 |      77 |      **100%** | yes         | —                             |
| Followers of Set                | Lords of the Night    | 2007 |    12 |      77 |      **100%** | yes         | —                             |
| Giovanni                        | Lords of the Night    | 2007 |    12 |      77 |      **100%** | yes         | —                             |
| Ravnos                          | Lords of the Night    | 2007 |    12 |      77 |      **100%** | yes         | —                             |
| Brujah                          | Keepers of Tradition  | 2008 |    12 |      77 |      **100%** | yes         | —                             |
| Malkavian                       | Keepers of Tradition  | 2008 |    12 |      77 |      **100%** | yes         | —                             |
| Toreador                        | Keepers of Tradition  | 2008 |    12 |      77 |      **100%** | yes         | —                             |
| Ventrue                         | Keepers of Tradition  | 2008 |    12 |      77 |      **100%** | yes         | —                             |
| Gargoyles                       | Heirs to the Blood    | 2010 |    12 |      77 |      **100%** | yes         | —                             |
| Kiasyd                          | Heirs to the Blood    | 2010 |    12 |      77 |      **100%** | yes         | —                             |
| Salubri antitribu               | Heirs to the Blood    | 2010 |    12 |      77 |      **100%** | yes         | —                             |
| Samedi                          | Heirs to the Blood    | 2010 |    12 |      77 |      **100%** | yes         | —                             |
| Den of Fiends                   | Sabbat Preconstructed | 2019 |    12 |      77 |      **100%** | yes         | —                             |
| Libertine Ball                  | Sabbat Preconstructed | 2019 |    12 |      77 |      **100%** | yes         | —                             |
| Pact with Nephandi              | Sabbat Preconstructed | 2019 |    12 |      77 |      **100%** | yes         | —                             |
| Parliament of Shadows           | Sabbat Preconstructed | 2019 |    12 |      77 |      **100%** | yes         | —                             |
| Malkavian                       | First Blood           | 2019 |     6 |      49 |      **100%** | no          | crypt 6 < 12; library 49 < 60 |
| Nosferatu                       | First Blood           | 2019 |     6 |      49 |      **100%** | no          | crypt 6 < 12; library 49 < 60 |
| Toreador                        | First Blood           | 2019 |     6 |      49 |      **100%** | no          | crypt 6 < 12; library 49 < 60 |
| Tremere                         | First Blood           | 2019 |     6 |      49 |      **100%** | no          | crypt 6 < 12; library 49 < 60 |
| Ventrue                         | First Blood           | 2019 |     6 |      49 |      **100%** | no          | crypt 6 < 12; library 49 < 60 |

**40 of 49 are a legal deck shape.** The 9 that are not are half decks
by design, exactly as the New Blood starters are: First Blood's five are
6 crypt / 49 library and Third Edition's four Starter Kits are smaller again.
That is a fact about the product, not a defect in the pool.

## Regenerating

```
node scripts/card-status-by-set.cjs > docs/card-status-by-set.md
```
