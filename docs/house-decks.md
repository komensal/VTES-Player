# House decks

Decks built for this platform, not printed and not published elsewhere. Owner request 2026-12-27.

- **Where:** `config/house-decks.json` (same shape as `config/tournament-decks.json`), read by
  `scripts/build-registry.mts` into the registry's precon table under the set **`🐺 House Decks`**
  (`src/cards/house-decks.ts`). Regenerate with `npm run cards:registry`.
- **Offered** at the table and in the deck builder like any precon (the picker groups by set, so they are
  their own section). Playstyle in `config/deck-playstyles.json`.
- **Kept out of** everything the bots measure or learn from: self-play tables (`DeckPool`), model trials
  (`trialPrecons`), the bots report, and the belief's public reference lists (`referenceDecks`). Those were
  built on published decks; adding a house deck must not change a run's tables or a model's prior.
  Pinned by `tests/ui/house-decks.test.ts`.
- **Rule:** supported cards only, legal (12+ crypt, 60-90 library, two consecutive groups), every library
  card playable by the crypt: its disciplines, its clan and its **Path icon** (KRCG `path_requirement`;
  only Sabbat vampires follow a Path, VEKN rulebook "Paths of Enlightenment"). The test checks all of it.

## Wild Hunt — Gangrel torpor rush

The owner's brief: Gangrel combat that **eliminates vampires**, not combat ends. Animalism to enter combat
and to block, strike bonuses, Fortitude to survive a Brujah-style brawl, Freak Drive for more actions,
Protean aggravated hand strikes to send to torpor and burn.

**Crypt (12, groups 5-6, all Gangrel).** Matasuntha (+2 strength, pool when her opponent leaves the ready
region), Art Morgan, Keegan (unlocks after a successful Gangrel action), Ragnar Nordstrom (Protean costs -1
blood, +1 strength vs younger), Talbot (discard a master to enter combat at +1 stealth), Massimiliano (+1
strength), Rowena (prevents 1 each round), André the Manipulator (+2 hand size), Lisé, Casey Snyder,
Martina Srnankova (+1 intercept vs bleeds), Rathmere.
Left out: Shiloh Marie, Vengeance — her own rush is good, but each unlock phase she deals 1 unpreventable
damage to another of your ready vampires.

**Library (81).**

| Role | Cards |
|---|---|
| Enter combat (16) | Taunt the Caged Beast ×5, Bum's Rush ×5, Big Game ×2, Deep Song ×2 ([ani] is a +1 bleed, [ANI] the rush), Harass ×2 |
| Torpor and burn (11) | Wolf Claws ×6, Claws of the Dead ×3, Bone Spur ×2 — hand damage becomes aggravated |
| Damage and strength (15) | Scorpion Sting ×4, Form of the Wolf ×4, Shadow of the Wolf ×2, Carrion Crows ×2, Wolf Companion ×3 (retainer) |
| Range and presses (4) | Form of the Ghost ×2, Dissolution ×2 (plus the superior presses on Wolf Claws, Form of the Wolf, Indomitability, Hidden Strength) |
| Survive (11) | Rolling with the Punches ×4, Hidden Strength ×3, Superior Mettle ×2, Indomitability ×2 |
| Blood (2) | Taste of Vitae ×2 |
| Block (8) | Instinctive Reaction ×2, Rat's Warning ×2, Eyes of the Wild ×2, Raven Spy ×2 (retainer) |
| More actions (5) | Freak Drive ×5 |
| Masters (9) | Gangrel Revel, Zoo Hunting Ground, Information Highway, Vessel ×2, Blood Doll ×2, Bravo ×2 |

Why aggravated rather than more damage: aggravated damage cannot be mended, so a vampire that takes any goes
to torpor, and a wounded vampire burns 1 blood per further point or is burned (rulebook p. 32-33). Amaranth
was left out: diablerie calls a blood hunt referendum on the diablerist (p. 35), and burning through
aggravated damage is "not diablerie" (p. 33).
No combat-ends card is in the deck — the test pins it, with a positive control.

### Measured with bots (2026-12-27): the bots cannot play a rush deck

120 paired deals, 5 seats, every seat Balanced; the seat under test plays each candidate against the same
four opponents (the promotion set) on the same seed:

| Deck in the seat under test | VP | wins | ousted |
|---|---|---|---|
| Wild Hunt | 0.225 ±0.062 | 1.7% | 98.3% |
| Fifth Edition (Anarch) Gangrel | 1.608 ±0.158 | 36.7% | 63.3% |
| 🏆 Weenie Animalism (rush/bleed) | 0.508 ±0.105 | 7.5% | 90.8% |

Wild Hunt minus the Gangrel precon: **-1.383 ±0.159 VP**. Over 10 of those games the seat chose an
enter-combat action **0 times in 213 offers** (Bum's Rush 57, Taunt 42, Abuse of Power 36, Harass 35,
Pillars Fall 30) and never discarded (68 offers). Bruiser: 1 Taunt in 47 offers. Learned (value search,
gen-6 generator): 1 Abuse of Power in 3 games. The deck's only plan is the one the bots never take.

Why, in `src/ai/heuristic.ts` `scorePlay`: a play that targets another seat's minion scores `selfOustGuard`
(-1000) unless one of its effects is tagged `deny`, `damage`, `poolDrain` or `steal`; Bum's Rush and Pillars
Fall carry only `combat`, so they are treated as gifts. The untargeted ones (Taunt, Harass) get no value for
the fight they start, and always lose to a bleed. Value search is seeded from those scores and cuts to the
top 24, so it never looks at a rush. (Taunt's [ani] mode is also summarised as `stealth 1`, which it does
not print.) This is an AI defect, not a deck one; the same cause holds back Weenie Animalism and the
Gangrel precon's Deep Song (65 offers, 0 plays).

### Correction (2026-12-27): two Path of Caine cards

The first version held Abuse of Power ×2 and Pillars Fall ×2. Both carry a **Path of Caine** icon
(KRCG `path_requirement: ["Caine"]`, beside `clan_requirement`), and only Sabbat vampires follow a Path
(VEKN rulebook, "Paths of Enlightenment"), so no vampire in this crypt can play them. The owner caught it.
They are replaced by Deep Song ×2 and Big Game ×2. The measurement above was taken with the first version.
The engine did offer both cards to these vampires: it records the icon (`requiresPaths()`) but does not
enforce it as a play requirement. That is an engine defect, tracked separately.

### Re-measured on the fixed list, and with rush pricing (2026-12-27, v0.15.46)

Same instrument (`scripts/deck-eval.mts`, 120 paired deals, seed 2027, the other four seats on the old
policy). On the `0ae6942` list with the OLD heuristic, Wild Hunt scores **0.283 ±0.154 VP** (Gangrel precon
1.608, Weenie Animalism 0.508 on the same deals) — inside the first list's margin.

The heuristic now prices an enter-combat action by its fight (`docs/ai-rush-design.md`). The bots play the
deck as a rush deck — 146 rushes in 120 games, 77 targets to torpor — but it **scores no better**
(−0.058 ±0.149 VP against the old heuristic on the same deals): a torpor does not turn into victory points
for this policy. Two of its cards are also stub specs on this branch (Taunt the Caged Beast, Harass —
`docs/ai-rush-design.md` §1.1), so the measured deck is weaker than the printed one.

Taunt the Caged Beast was rebuilt from its stub in v0.17.41 (verification batch, `library-verify-wave-517`).

## Three more Gangrel decks, three different plans (2026-12-27)

The owner's critique of Wild Hunt: its combat could rest on Animalism alone at long range with small
vampires; it mixes Camarilla and Anarch with no sect plan and so has nothing to do with bleeds; and if
Potence matters, many Gangrel carry it. Each deck below answers one of those, and each is a different way
to win, not a variant of the rush. All three pass the same checks as Wild Hunt, plus one more: every
printed "Requires ..." in the library is met by the crypt, and the list of such cards is complete
(`tests/ui/house-decks.test.ts`). Not measured with bots: house decks stay out of every bot run.

### Pack of Crows — Gangrel ranged Animalism (G5-G6, stalker)

**Idea:** small Anarch Gangrel that never fight at close range. Aid from Bats strikes 1R with a maneuver,
Terror Frenzy forbids the opponent to maneuver to close range, Carrion Crows and Murder of Crows add 1R
each round, Voracious Vermin dodges whatever reaches them. A big vampire that blocks or is rushed keeps
losing blood at long range and cannot hit back.

**Crypt (12, average capacity 4.6, all Animalism):** Kuyén ×2 (Anarch baron: animals cost her 1 less),
Crow ×2 (superior Animalism), Kamile Paukstys ×2 (+1 bleed), Nathan Turner, Hanna Nokelainen, Dario
Ziggler, Mickey Wheeler, Lillian, Malcolm. Nine are Anarchs; Lillian and Malcolm are Independent and
cannot play Monkey Wrench or Deep Ecology.

**Library (75).**

| Role | Cards |
|---|---|
| Ranged combat (24) | Aid from Bats ×7, Carrion Crows ×4, Terror Frenzy ×4, Voracious Vermin ×3, Canine Horde ×2, Song of Serenity ×2, Pack Alpha ×2 |
| Animals (11) | Murder of Crows ×4, Raven Spy ×3, Owl Companion ×2 (retainers), Underbridge Stray ×2 (ally: a press or an unlock) |
| Bleed (19) | Deep Song ×6 (+1 bleed), Tier of Souls ×4, Monkey Wrench ×4, Army of Rats ×2 (prey burns 1 pool every unlock), Earth Control ×3 (stealth) |
| Defence (9) | Deep Ecology ×3, Instinctive Reaction ×2, Cats' Guidance ×2, Rat's Warning ×2 |
| Masters (12) | Anarch Revolt ×2, Carfax Abbey, Anarch Railroad, Club Illusion, Information Highway, Blood Doll ×2, Vessel ×2, Villein ×2 |

**Why it wins:** many cheap minions bleeding with +1 (Deep Song, Kamile, Monkey Wrench), Army of Rats and
Anarch Revolt draining pool without an action, and a combat no blocker wants to enter.

### Council of Elders — Camarilla Gangrel votes and Potence (G1-G2, politician)

**Idea:** one sect, all titled where possible, and pool damage from the vote instead of the bleed. The
Gangrel elders of groups 1-2 are Camarilla princes, primogen, a justicar and an Inner Circle member, and
seven of the twelve have Potence. They take the table's pool with referendums and punish anyone who
comes for them in combat.

**Crypt (12, average capacity 9):** Angus the Unruled (Gangrel Justicar, +1 strength), Basilia (primogen,
aggravated hand strikes), Wynn ×2 (primogen, enters combat with predator or prey at +1 stealth), Gitane
St. Claire (primogen), Quinton McDonnell (primogen), Badger, Katarina ×2 (Prince of Glasgow), Ingrid
Rossler ×2 (Prince of Geneva, +2 transfers), Stanislava (Inner Circle, +2 bleed).

**Library (77).**

| Role | Cards |
|---|---|
| Votes (17) | Kine Resources Contested ×4, Parity Shift ×4, Conservative Agitation ×3, Archon ×2 (a +1 stealth rush for a Camarilla vampire), Political Stranglehold (3 pool per vampire of capacity 8+), Might of the Camarilla, Imperator, Praxis Seizure: Chicago |
| Vote support (6) | Closed Session ×2, Will of the Council ×2, Of Noble Blood, Elysium: The Palace of Versailles |
| Blood (4) | Fifth Tradition: Hospitality ×3, Zoo Hunting Ground |
| Potence and claws (16) | Undead Strength ×4, Torn Signpost ×3, Immortal Grapple ×3, Fists of Death ×2, Thrown Sewer Lid ×2, Wolf Claws ×2 |
| Survive (9) | Hidden Strength ×3, Rolling with the Punches ×3, Indomitability ×2, Superior Mettle |
| Block (8) | Sense the Savage Way ×4 (capacity 7+), Second Tradition: Domain ×2, Eyes of the Wild ×2 |
| Actions (5) | Bum's Rush ×2, Freak Drive ×3 |
| Against combat ends (3) | Dog Pack ×3 (retainer: minions in combat with its employer cannot strike: combat ends; ANK 20190412). Added at the owner's request after asking how the decks fare against stealth bleed with combat ends: a block still stops the bleed, but without Dog Pack the Potence never lands. It protects only the vampire that employs it, so it is not in Garou Pact, whose fighters are allies. |
| Masters (9) | Information Highway, Blood Doll ×2, Vessel, Gangrel Revel, Ennoia's Theater, Dreams of the Sphinx, Sudden Reversal ×2 |

**Why it wins:** a justicar, two princes, four primogen and the Palace mean most referendums pass, and
Kine Resources Contested and Conservative Agitation are pool damage that no intercept stops. The big
vampires block with Sense the Savage Way and hit back with Potence. Weakness: slow to start (average
capacity 9); Ingrid's transfers and Fifth Tradition are there for that.

### Garou Pact — Gangrel and werewolf allies (G4-G5, builder)

**Idea:** the Gangrel do not fight; their werewolves do. Renegade Garou enters combat at +1 stealth with
an extra strike and heals itself, and Art Morgan unlocks a werewolf every minion phase, so one Garou can
attack twice a turn. Jacob Fermor gives every werewolf +1 bleed, so the same allies also bleed. Inyanga
recruits the Gangrel allies for 1 pool less.

**Crypt (12):** Art Morgan ×3 (the engine of the deck), Inyanga ×2, Jacob Fermor ×2, Rosa Hernández
(+1 stealth employing retainers), Randall (prevents damage to another minion in combat: the allies),
Ariadne (+1 hunt), André the Manipulator (+2 hand size), Ryder.

**Library (69).**

| Role | Cards |
|---|---|
| Werewolves and allies (13) | Renegade Garou ×8, Werewolf Pack, Double Deuce (+1 stealth bleeder), Ossian (rush any vampire), Samuel Haight, Gypsies |
| Retainers (7) | Wolf Companion ×2, Raven Spy ×2, Murder of Crows ×2, Owl Companion |
| Actions (15) | Freak Drive ×5, Deep Song ×4, Earth Control ×3, Thing ×3 (blood for a Gangrel in the uncontrolled region) |
| Block (8) | Sense the Savage Way ×3, Instinctive Reaction ×2, Eyes of the Wild ×2, Rat's Warning |
| Vampire combat (11) | Hidden Strength ×3, Rolling with the Punches ×2, Wolf Claws ×3, Aid from Bats ×3 |
| Votes (2) | Kine Resources Contested ×2 |
| Pool and masters (13) | Blood Doll ×3, Vessel ×2, Villein ×2, Zoo Hunting Ground, Information Highway, Ecoterrorists, Dreams of the Sphinx, Sudden Reversal ×2 |

**Why it wins:** the fighting is done by allies paid in pool, so a lost fight burns a replaceable card,
not a vampire's blood or a vampire sent to torpor; with Art Morgan the table faces two rushes a turn
and, with Jacob, bleeding werewolves. Blood Doll, Vessel and Villein turn the vampires' blood into the pool the allies cost.
Weakness: pool-hungry — recruit when Inyanga can, and keep Art Morgan safe.
