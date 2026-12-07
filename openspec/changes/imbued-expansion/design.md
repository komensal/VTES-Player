# Design

> Planning only. Kernel code waits for the owner's review of
> `docs/imbued-design.md` (task group 1) and the answers to §7.

## 0. Sources and how the counts were made

**Official sources used (nothing else):**

- VEKN *Appendix: Imbued Rules* — `docs/rules-reference/vekn/VTES-Imbued-rules.pdf`
  (§1 Imbued, §2 Conviction, §3 Power, §4 Terms, §5 Incapacitated, Card
  Rulings). The Fifth Edition rulebook only points to it (p. "Requirements
  for Playing Cards" note).
- VEKN General Rulings, "Imbued Powers" [LSJ 20070403] [LSJ 20070413];
  Detailed Play Summary §6.4 (no combat action against an incapacitated
  imbued).
- `docs/rules-reference/vtes-rulings/rulings.yaml` (snapshot 3020a12) — 28
  imbued-related cards carry rulings; cited inline below.
- KRCG rules archive (`usenet-krcg/archive.json.gz`), only for rules-director
  posts: LSJ "Over-influence an Imbued" (Jan 2008), LSJ "Imbued contesting
  questions" (Apr 2006), Pascal Bertrand / Ankha "Imbued and blood costs"
  (VEKN forum, Nov 2015), Ankha "What is the Cost of an Imbued" (Aug 2022).
- Card text: `data/vtes-raw.json`.

**Counts** come from `derive-counts.cjs` in this folder
(`node openspec/changes/imbued-expansion/derive-counts.cjs`), run on
2026-12-07:

| What | Count | Supported today |
|---|---|---|
| Imbued crypt cards (all group 4) | 20 | 0 (excluded by the builder) |
| Library cards that need or name imbued | 45 | **45** (all inert) |
| Existing-pool cards named by the appendix | 22 | 22 |
| Existing-pool cards with a direct imbued ruling, not in the appendix | 5 | 5 |

Trap found while counting: KRCG writes the virtue Vision as `viz` and the
Gargoyle Discipline Visceratika as `vis` (the rulings file says so in its
header). A naive "virtue" filter that includes `vis` pulls in 17 Gargoyle
cards that have nothing to do with imbued.

## Context

What is already in the tree (scaffolding from commit `450f606`, which the
verification report says is **not evidence** of correct behaviour —
re-verify every line):

- `MinionState.imbued?: boolean` and `MinionState.incapacitated?: boolean`
  (`src/engine/state.ts` ~l.419); `canAct` already excludes incapacitated
  (`state.ts` ~l.6289).
- Card types `"conviction"` and `"power"` (`state.ts` ~l.685); registry
  keeps both library types (`scripts/build-registry.mts` `LIBRARY_TYPES`).
- `handler.isPowerCard` rides the equipment pipeline and unlocks the bearer
  (`src/engine/engine.ts` ~l.14728–14757).
- A handful of handlers in `src/cards/effects/cards.ts` (Abjure,
  Ambulance, conviction specs tagged `"conviction"`, ~l.38070, 42500,
  43261–43357) and The Fourth Cycle's conviction burn (~l.54474).
- `CLANS` / `DISCIPLINES` already exclude creeds and virtues from vampire
  vocabularies (`state.ts` ~l.205, ~l.270).
- The builder's gate "Vampire, never Imbued" (`build-registry.mts`
  ~l.158) and `config/crypt-groups.json`'s note keep imbued out.

## Goals / Non-Goals

**Goals:** every rule in the appendix and every printed clause of the 20
imbued and 45 library cards works, with scenario tests and negative space;
the 27 existing-pool cards treat imbued as ruled; AI and UI handle every
new option.

**Non-Goals:** widening any other card family; changing the crypt
admission config without the owner; Red List, clan change and other
recorded deviations stay as they are.

## 1. The rules in one page (what the engine must do)

| Rule | Source |
|---|---|
| Imbued = crypt card, **mortal ally**, 1 strength 1 bleed by default; cost = starting life ("like capacity"); creed (like clan); virtues (one level) | Appendix §1, §4 |
| 0 life → **incapacitated region** (controlled, not ready), not burned; "burn ally" still burns | §1, §5 |
| Effects not usable by an ally being burned are not usable by an imbued being incapacitated | §5 |
| Any minion: Ⓓ action to burn an incapacitated imbued and take its equipment; on success each ready imbued may burn 1 conviction for 1 unpreventable damage to the actor | §5 |
| No combat-entering action against an incapacitated imbued | Play Summary §6.4 |
| Unlock phase: burn 3 conviction → ready + 1 life (max starting); leaving incapacitated by any effect also gains 1 life | §5; Bond [LSJ 20091118] |
| Conviction = "unlock" card type; in your unlock phase play ≤1 on each imbued, from hand **or ash heap** | §2 |
| Entering play with no conviction: may gain 1 from library, hand or ash heap (window is before contest) | §2; LSJ Apr 2006 |
| ≤5 conviction per imbued; excess burned; spent to pay `[N CONVICTION]` | §2 |
| Power = minion card only imbued play; gained as +1 stealth action, unlocks on success; no two copies | §3 |
| Power effects with a type icon: lock the power + pay; normal window rules; reaction effects need reactions usable (On the Qui Vive enables, Blind Spot stops), and are not "playing a reaction card" | §3; General Rulings [LSJ 20070403/0413] |
| Monster = any vampire or non-mortal, non-animal ally or retainer | §4 |
| Seen crypt cards must match the effect's parameters; blind ones work as found; capacity-only checks read cost | Card Rulings |
| Imbued cannot pay blood costs; a cost reduced to 0 is payable; "blood or life" costs are payable | Pascal Bertrand / Ankha, VEKN forum Nov 2015 |
| Pool cost to recruit an imbued is 0 (Kindred Segregation keeps them free); cost to influence is starting life (Keystone Kine) | [LSJ 20060409], [ANK 20220528] |

## 2. The cards, grouped by mechanic

Build order is **by mechanic, never alphabetical** (CLAUDE.md). A card
appears under the mechanic that blocks it; cards in several are marked +.

### M1 Imbued minion core — life, influence, entering play, incapacitation
- Crypt: all 20 (kernel needed before any of their abilities).
- Library: **Bond** [inn] (move incapacitated → ready), **Ambulance**
  (+1 stealth Ⓓ burn an incapacitated imbued), **Angel of Berlin**
  (out-of-turn master: unlock an imbued / equip from hand — LSJ 20060410),
  **Moise Kasavubu** (requires a ready imbued; search equipment to an imbued).
- Imbued: Jennie "Cassie247" Orne (recover for 2 conviction in any unlock
  phase), Béatrice "Oracle171" Tremblay (unpreventable damage to another
  imbued in unlock).

### M2 Conviction resource
- **React with Conviction**, **Second Sight**, **Strike with Conviction**.
- Gain/spend clauses: Abjure+, Respire+, Inspire+, Expiate+, Edge
  Explosion+, The Rose Foundation+, Leech (burns conviction on the ally),
  The Fourth Cycle (burns all conviction cards), Din of the Damned
  (conviction cannot grant intercept).
- Imbued: Erick, Leaf, Xian (gain), Earl (burn), Liz (no entering gain),
  Lupe, Maman Boumba, Peter, John, Travis (spend).

### M3 Power card type
- 14 powers: Abjure, Champion, Discern, Donate, Foresee, Hide, Illuminate,
  Inspire, Project, Rejuvenate, Respire, Shame, Surge, Vigilance.
- **Edge Explosion** (one power without requirements; +1 conviction from
  ash heap after a successful action, once per turn).
- Imbued: Inez "Nurse216" Villagrande (search an Innocence power onto her
  on entering — LSJ 20080526 window before contest).

### M4 Creed and virtue requirements
- Virtue: Antithesis [jud], Augur [viz], Bond [inn], Cleave [ven],
  Determine [viz], Expiate [mar], Imprison [jud], Inflict [mar], Lock
  [def], Muse of Flame [ven], Punish [red], Smite [ven], + every power.
- Creed: **Living Wood Staff** [Avenger], **Unity** [Visionary], **Vigil:
  The Thin Line** [Defender].

### M5 Monster / mortal predicates and intercept-stealth modifiers
- **Break the Code** (imbued −1 intercept vs monsters), **Illuminate**
  (+1 intercept, not cumulative with another Illuminate nor The Unmasking),
  Discern, Hide, Project, Second Sight, **Vigil**, Lock (monster burns a
  blood or life to act/block), Din of the Damned, Lupe.
- Needs a monster classification for 173 pool allies/retainers (by type
  line: 45 say mortal, 14 animal, 114 other — see §7 Q3).

### M6 "Enter combat with a monster" actions and combat redirection
- **Break the Code** (any ready monster: Ⓓ enter combat with an imbued),
  Illuminate (same, with this imbued), Muse of Flame (random monster of
  prey), Champion (action fails, actor fights this imbued — LSJ 20070217,
  20070214-2), John O'Malley, Erick Franco.

### M7 Combat effects for imbued
- Weapons: **Living Wood Staff** (+X damage for imbued; Cleave does not
  burn it), **The Crusader Sword** (True Faith or imbued; no maneuver to
  close), **Cleave** (a conviction becomes a weapon — LSJ 20060608,
  20100211-2), Smite (aggravated ranged; burns electronic equipment).
- Others: Imprison, Inflict, Expiate (two-round self-burn), Shame
  (environmental damage — RTR 19970630), Surge (surge counters), Foresee,
  Donate, Abjure (usable while incapacitated — LSJ 20081016), Strike with
  Conviction, Punish (strike mode).
- Imbued: Pedro Cortez, Peter Rophail, Jack Harmon, Marion Perks, Maman
  Boumba (end combat between monsters), Jennifer Vidisania (weapon cost −1).

### M8 Reaction-time cancels and redirects
- **Determine** (redirect a predator's monster's bleed; cancel an action
  card as played, no cost, cannot replay that card this turn), **React
  with Conviction** (cancel control change / Discipline-gated action or
  strike — LSJ 20060425, 20070222-1, 20011023, ANK 20200813-2), Hide
  (reaction: the action fails — NRA, LSJ 20041022), Champion, Vigilance
  (reaction unlock while locked; action-modifier unlock after resolution
  — ANK 20190425).

### M9 Uncontrolled region and crypt-card movement
- **Blood Cult Awareness Network** (−1 stealth and +1 blood/life cost on
  actions that put a vampire/ghoul in play or add counters to an
  uncontrolled vampire — LSJ 20060414, ANK 20240118-2), **The Church of
  Vindicated Faith**, Inspire, Exile [PRE] (send a vampire or imbued),
  Antithesis.
- Imbued: Travis Miller (RTR 20111202: name the burned conviction in
  the terms), Paul Moreton (influence phase — RTR 20180303), Anna Suljic.
- The 22 appendix cards (OK: Bear-Baiting, Brainwash, Cairo Int'l Airport,
  Clotho's Gift [obf], Effective Management, Gemini, Gisela Harden,
  Goodnight Sweet Prince, Innocent Bystander, Kindred Intelligence, Lázár
  Dobrescu, Memory's Fading Glimpse, Petra Resonance, The Portrait, San
  Lorenzo de El Escorial, Soul Gem of Etrius, The Trick of the Danya; NOT
  compatible: Chain of Command, Clotho's Gift [tem], Dreams of the Sphinx,
  Illusions of the Kindred, Might of the Camarilla, Recruitment) and the 5
  ruled cards (Pressing Flesh, Keystone Kine, Kindred Segregation, Tension
  in the Ranks, The Book of Going Forth by Night).

### M10 Hidden information reveals
- **Augur** (look at predator's and prey's hands and own top three; actor
  unlocks), Foresee (look at a hand, may cancel combat), Anna Suljic (look
  at top three in unlock). Needs a "look at" prompt that shows cards to
  one seat only — check `docs/monocle-question-design.md` for overlap.

### M11 Politics
- **The Rose Foundation** (burn a conviction: −1 bleed or 2 votes), Maman
  Boumba (3 votes against for 1 conviction). Run `simulate:politics`.

### M12 Library / ash-heap recursion
- **Unity** (two imbued/creed/virtue cards ash heap → top of library, cut
  — LSJ 20060413), Leaf, Edge Explosion, The Fourth Cycle.

### The six parked entries (`weryfikacja-zasad-i-kart/hard-cases.md`)
| Card | Mechanic | Card's sentence |
|---|---|---|
| Blood Cult Awareness Network | M9 | "Whenever there are any ready imbued in play, any action to put a vampire or ghoul in play or to add counters to an uncontrolled vampire gets -1 stealth and costs an additional blood or life." |
| Break the Code | M5, M6 | "Imbued get -1 intercept when attempting to block monsters. A ready monster can enter combat with an imbued as a Ⓓ action." |
| Edge Explosion | M3, M2 | "Each imbued can have (and use) one power card for which he or she doesn't meet the requirements." |
| Augur | M10 | "Look at the hands of your predator and prey and at the top three cards of your library. This acting imbued unlocks at the end of the action." |
| Living Wood Staff | M7 | "Imbued inflict +X damage each strike with this weapon. Using Cleave with this weapon will not burn this weapon." |
| Angel of Berlin | M1 | "Unlock an imbued, or equip a ready imbued you control with an equipment from your hand (requirements must be met; pay cost as normal)." |

## 3. Engine areas each mechanic touches

| Mechanic | `src/engine/` | Elsewhere |
|---|---|---|
| M1 minion core | `state.ts` MinionState (life in `blood`, `cost`, creed/virtues), UncontrolledEntry; `engine.ts` influence phase + move-to-ready, damage → zero-life path, burn/leave-play, contest window, unlock phase (recover); `derived.ts` ready/controlled reads, capacity-as-cost; `options.ts` new ids | `build-registry.mts` crypt def for imbued; `cards.ts` 20 crypt handlers |
| M2 conviction | `state.ts` conviction as attached card instances; `engine.ts` unlock-phase play window, entering-play window, 5-cap, cost payment, burn → owner's ash heap; `derived.ts` `convictionOf(m)` | `spec.ts`/`compile.ts` `convictionCost` (catalog already parses it) |
| M3 powers | `handlers.ts` `isPowerCard`; `engine.ts` power-gain action + unlock on success, lock-to-use abilities, always-on statics while locked; `derived.ts` one-copy check | `compile.ts` power abilities into existing windows |
| M4 requirements | `derived.ts` requirement check (creed ≠ clan, virtue ≠ Discipline, `viz` ≠ `vis`), Edge Explosion latch | `spec.ts` requirement vocabulary |
| M5 monster/mortal | `derived.ts` `isMonster` / `isMortal` (one helper); block/intercept and stealth computation in `engine.ts` | registry tags from type line |
| M6 enter combat | `engine.ts` action → combat pipeline, Champion's "fails, combat instead" | — |
| M7 combat | `engine.ts` strike resolution, damage handling for allies, weapons, press/maneuver limits | `equipment.ts` |
| M8 cancels | reaction windows, cancel-as-played, bleed redirect (see `docs/bleed-redirects-design.md`) | `reactions.ts` |
| M9 uncontrolled | `engine.ts` uncontrolled moves, crypt search filters; `derived.ts` crypt-card predicates | `docs/uncontrolled-graduation-design.md`, `uncontrolled-attachments-design.md` |
| M10 reveals | `agent.ts` / `playerView` (`redactFor`) — a one-seat reveal | UI prompt |
| M11 politics | referendum vote sources | `referendums.ts` |
| M12 recursion | ash heap → library moves | `docs/ash-heap-design.md` |

## Decisions

**D1 — Imbued stay `kind: "ally"` plus the `imbued` flag; no third
`MinionKind`.** The appendix says an imbued "is considered a mortal ally",
so every ally rule applies by default and every vampire gate already
excludes them. A third kind would mean auditing every `kind ===` site
(dozens) and one miss reads like correct behaviour. Cost: the few ally
rules that must *not* apply (burned at 0 life) are funnelled through one
helper. *Alternative rejected:* `kind: "imbued"`.

**D2 — Incapacitated is a minion flag, like `inTorpor`, not a separate
array.** The appendix says "controlled but not ready", which is exactly
the torpor shape; the contest precedent (move out of `minions`) is for
cards *out of play*, which these are not. Every `inTorpor` read site must
be classified (grep the verb, per CLAUDE.md) and readiness funnelled
through one `isReady`.

**D3 — Conviction is a card attached to the imbued, not a counter.**
Cards burn conviction cards (Leech, The Fourth Cycle), conviction cards
have their own effects, and burned conviction goes to the owner's ash heap
from where it can be replayed. A counter would lose all three.

**D4 — A power is an attached permanent with its own lock state**, reusing
the equip pipeline that already exists. Lock-to-use effects register as
abilities into the window of their icon; reaction effects use the same
"can react" predicate as reaction cards (ready + unlocked, or awake) but
do not count as playing a reaction card.

**D5 — Monster/mortal is one derived predicate**, fed by tags the registry
derives from the card's type line ("Unique mortal with 1 life", "Werewolf
with 3 life", "animal"). One helper, so the 16 monster-reading cards ask
one question.

**D6 — Imbued are influenced through the existing uncontrolled region.**
Counters become life on entering; cost reads come from one
`capacityOrCost` helper (Keystone Kine, Petra Resonance, The Portrait,
Bear-Baiting, Exile [PRE]).

**D7 — New option ids** (to be fixed in `docs/imbued-design.md`):
`conviction:<cardId>:<imbued>` (unlock-phase play), `recover:<imbued>`,
`burnincap:<actor>:<target>`; power gain reuses `play:`, power effects
reuse `ability:`.

**D8 — Owner gate last.** `config/crypt-groups.json` and the builder's
"never Imbued" gate change only after every crypt imbued is whole and the
owner approves (tasks group 9).

## Risks / Trade-offs

- [Scaffolding from `450f606` looks finished but is unverified] → task 2.1
  audits it line by line before anything builds on it.
- [An ally rule silently applies to imbued (burn at 0 life, ally-only
  damage paths)] → one zero-life helper; a test per path that lowers ally
  life (strike, environmental, unpreventable, steal blood).
- [An `inTorpor` site forgets incapacitated] → classify every site in the
  design doc; fuzz invariant: an incapacitated imbued never acts, blocks,
  or is offered a combat action.
- [Monster tags wrong for odd type lines] → Q3 to the owner; a test that
  pins every pool ally/retainer's classification.
- [AI misuses conviction (burns the last 3 when not incapacitated)] →
  heuristic value for conviction stock; measure on two decks with a
  negative control.
- [The verify loop edits the same files] → this change starts after the
  loop's current batch, or in its own branch the owner chooses.

## Migration Plan

All new state fields are optional, so saved games and command logs load
unchanged. Imbued reach players only when the owner approves admission
(D8); rolling back is reverting that one config change.

## 7. Questions for the owner (answer before kernel code)

**Q1 — May one crypt mix imbued and vampires, and does the group rule
apply?** Appendix §1: "Imbued are new crypt cards." All 20 are group 4.
*Recommendation:* yes, mixing is legal and the normal group rule applies
(group 4 imbued with group 3 or group 5 vampires).

**Q2 — Influencing an imbued: same as a vampire, counters become life,
extra counters return to the bank?** Appendix §1: "Their cost is also their
starting life, and it is specified on each card individually (like
capacity)." LSJ (Jan 2008, "Over-influence an Imbued") says over-influence
counters are returned to the bank. *Recommendation:* yes, as stated.

**Q3 — Which allies and retainers are monsters?** Appendix §4: "Monster:
any vampire or non-mortal, non-animal ally or retainer." Pool type lines
that say neither mortal nor animal nor a supernatural race: Camarilla
Vitae Slave, Hatch the Viper, Homunculus ("Retainer with 1 life"),
Gargoyle Slave, Hexaped ("Ally with 3 life"), Razor Bat, Rock Cat, Stone
Dog ("Gargoyle creature"). Ghouls are not labelled mortal either.
*Recommendation:* literal reading — a monster unless the card says mortal
or animal (so ghouls and these eight are monsters).

**Q4 — What happens to the 45 supported-but-inert library cards while this
change is built?** They do nothing today, which breaks "No partial cards".
(a) flip them to unsupported now and back card by card as each lands, or
(b) leave them listed until built. *Recommendation:* (a), done by this
change's first wave, not by the verify loop.

**Q5 — AI decks with imbued.** No V5 preconstructed deck has imbued.
*Recommendation:* add two hand-built imbued decks to the fuzz set (needed
for tests anyway) and one to the decks AI seats can pick; the owner
chooses the list.
