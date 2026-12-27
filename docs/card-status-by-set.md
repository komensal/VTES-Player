# Card status by set

> **Generated 2026-12-27 from `data/vtes-raw.json` and `src/cards/registry.json`** by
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
| ★ Fifth Edition (Brazil) (2026)              |    31 |    22 |  **71%** |               9 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| ★ Fifth Edition (Secrets of New York) (2026) |    32 |    21 |  **66%** |              11 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| Print on Demand                              |   943 |   943 | **100%** |               0 |      100% |    0 |    0 |    0 |       0 |        0 |      0 |
| **All unique cards**                         |  4212 |  4172 |  **99%** |              20 |      100% |    0 |    0 |    0 |       0 |        0 |     20 |

## Totals

|                                            |    Cards |    % |
| ------------------------------------------ | -------: | ---: |
| Built                                      |     4172 |  99% |
| Whole, no build (V5 crypt)                 |       20 |   0% |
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

The 45 preconstructed decks the registry derives from the KRCG
snapshot. **Implemented %** counts CARD COPIES whose card is in the pool and
built. **Playable as printed** is the deck importer's own verdict: a crypt of
12+, a library of 60–90, one crypt group or two
consecutive (p. 4, p. 14), and nothing unimplemented.

**They are different questions.** A deck can be 100% implemented and still not
be a legal deck on its own — which is exactly what the New Blood starters are:
half decks, sold in pairs, and not a defect in the pool.

| Deck                                                                                                 | Set                                 | Crypt | Library | Implemented % | Playable as printed | Why not                             |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------- | ----: | ------: | ------------: | ------------------- | ----------------------------------- |
| Hecata                                                                                               | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Lasombra                                                                                             | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Malkavian                                                                                            | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Nosferatu                                                                                            | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Toreador                                                                                             | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Tremere                                                                                              | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Ventrue                                                                                              | Fifth Edition                       |    12 |      77 |      **100%** | yes                 | —                                   |
| Banu Haqim                                                                                           | Fifth Edition (Anarch)              |    12 |      77 |      **100%** | yes                 | —                                   |
| Brujah                                                                                               | Fifth Edition (Anarch)              |    12 |      77 |      **100%** | yes                 | —                                   |
| Gangrel                                                                                              | Fifth Edition (Anarch)              |    12 |      77 |      **100%** | yes                 | —                                   |
| Ministry                                                                                             | Fifth Edition (Anarch)              |    12 |      77 |      **100%** | yes                 | —                                   |
| NBr                                                                                                  | Fifth Edition (Brazil)              |    32 |      22 |       **80%** | no                  | library 22 < 60; 9 not implemented  |
| Ravnos                                                                                               | Fifth Edition (Companion)           |    12 |      77 |      **100%** | yes                 | —                                   |
| Salubri                                                                                              | Fifth Edition (Companion)           |    12 |      77 |      **100%** | yes                 | —                                   |
| Tzimisce                                                                                             | Fifth Edition (Companion)           |    12 |      77 |      **100%** | yes                 | —                                   |
| SoNY                                                                                                 | Fifth Edition (Secrets of New York) |    29 |      25 |       **61%** | no                  | library 25 < 60; 10 not implemented |
| Malkavian                                                                                            | New Blood                           |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60       |
| Nosferatu                                                                                            | New Blood                           |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60       |
| Toreador                                                                                             | New Blood                           |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60       |
| Tremere                                                                                              | New Blood                           |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60       |
| Ventrue                                                                                              | New Blood                           |     6 |      49 |      **100%** | no                  | crypt 6 < 12; library 49 < 60       |
| Banu Haqim                                                                                           | New Blood II                        |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Brujah                                                                                               | New Blood II                        |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Gangrel                                                                                              | New Blood II                        |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Ministry                                                                                             | New Blood II                        |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Hecata                                                                                               | New Blood III                       |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Lasombra                                                                                             | New Blood III                       |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Ravnos                                                                                               | New Blood III                       |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Salubri                                                                                              | New Blood III                       |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Tzimisce                                                                                             | New Blood III                       |     6 |      48 |      **100%** | no                  | crypt 6 < 12; library 48 < 60       |
| Path of Caine                                                                                        | Sabbat V5                           |    12 |      77 |      **100%** | yes                 | —                                   |
| Path of Cathari                                                                                      | Sabbat V5                           |    12 |      77 |      **100%** | yes                 | —                                   |
| Path of Death                                                                                        | Sabbat V5                           |    12 |      77 |      **100%** | yes                 | —                                   |
| Path of Power and the Inner Voice                                                                    | Sabbat V5                           |    12 |      77 |      **100%** | yes                 | —                                   |
| 2025-10-19 — Shalmath Toolbox (EC Day 2, Aarhus — Nerijus Mikalajūnas, 50p)                          | 🏆 Tournament Winners 2025          |    12 |      72 |      **100%** | yes                 | —                                   |
| 2025-06-21 — Gangrel Death Star (NAC 2025, Columbus — Martin Weinmayer, 62p, Wall)                   | 🏆 Tournament Winners 2025          |    12 |      90 |      **100%** | yes                 | —                                   |
| 2024-06-22 — Govern Resistance (NAC 2024, Columbus — Bill Troxel, 54p, Tzimisce Toolbox)             | 🏆 Tournament Winners 2024          |    12 |      86 |      **100%** | yes                 | —                                   |
| 2024-11-16 — Gangrel Swarm v3 (Slovak NC, Bratislava — Jakub Rypar, 22p, Wall/Swarm)                 | 🏆 Tournament Winners 2024          |    12 |      84 |      **100%** | yes                 | —                                   |
| 2024-02-10 — Malkavian 95 Bleed (Mexico NC — Melissa Avilés, 10p, Stealth & Bleed)                   | 🏆 Tournament Winners 2024          |    12 |      68 |      **100%** | yes                 | —                                   |
| 2024-07-21 — Usurper High Council (Helsinki, Martin Weinmayer, 22p, Vote)                            | 🏆 Tournament Winners 2024          |    12 |      63 |      **100%** | yes                 | —                                   |
| 2026-06-27 — Lasombra Potato Groove (Spanish NC, Leganés — Miquel Jorge, 158p, Vote/Bleed)           | 🏆 Tournament Winners 2026          |    12 |      68 |      **100%** | yes                 | —                                   |
| 2024-06-21 — The Unnamed Six Demon Bag (Origins Friday 2, Columbus — Darby Keeney, 44p, Baali Bleed) | 🏆 Tournament Winners 2024          |    12 |      71 |      **100%** | yes                 | —                                   |
| 2023-10-15 — Tupdog Brick Wall (EC 2023 Finalist — Rush Wall)                                        | 🏆 Tournament Winners 2023          |    12 |      77 |      **100%** | yes                 | —                                   |
| 2024-03-09 — Weenie Animalism (Oceania NC, Auckland — Rush/Bleed)                                    | 🏆 Tournament Winners 2024          |    12 |      60 |      **100%** | yes                 | —                                   |
| Wild Hunt — Gangrel torpor rush                                                                      | 🐺 House Decks                      |    12 |      81 |      **100%** | yes                 | —                                   |

**29 of 45 playable as printed**, and **43 of
45 at 100% implemented**. Every card in every precon is a V5 card, so this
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
