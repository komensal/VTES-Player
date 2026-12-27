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
