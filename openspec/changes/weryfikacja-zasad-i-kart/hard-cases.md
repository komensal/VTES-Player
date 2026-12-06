# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a question only the owner can answer, or
  data that is missing. Batches never touch these. The owner answers by
  writing on the `Decision:` line and moving the entry to "Decided".
- **Decided — do next** — the next batch takes the OLDEST one here before
  any ordinary item. The `Decision:` line is the approval.
- **Resolved** — done; keep the line for the record.

Entry format:

```
### <tasks.md id> <krcg id> | <name>
Question: <the exact question, quoting the card's or rulebook's sentence>
Checked: <what was already checked>
Decision: — | build | do it — no owner decision needed (<why>) | <owner's words>
```

## Waiting for a decision

### 3.1115 101115 | Living Wood Staff — in the pool but EMPTY
Question: The entry is whole-but-empty and `supported: true`: no weapon
profile, no strength damage, no "Imbued inflict +X", no Cleave exemption,
no cost X. Printed: "Unique melee weapon. Strength damage each strike.
Imbued inflict +X damage each strike with this weapon. Using Cleave with
this weapon will not burn this weapon." Imbued are out of scope
(CLAUDE.md), but the card is in the pool. Remove it from the pool, or
build it (the Imbued clause would be inert)?
Checked: rulings ANK 20180719-3 (equip from minion), LSJ 20030502 (X can
be zero). (batch v0.13.21)
Decision: —

### 3.1240 101240 | Monocle of Clarity — in the pool but EMPTY
Question: The entry is whole-but-empty and `supported: true`: no ability
at all. Printed: "Unique equipment. During your unlock phase, if bearer is
ready, you can ask any Methuselah a yes-or-no question pertaining to the
game. He or she must answer "yes" or "no" truthfully. If the question
pertains to the future, the answer is not binding." A human-answered
question is not something the engine has, and AI seats cannot answer one.
Remove it from the pool, or design a question/answer prompt?
Checked: rulings LSJ 20021122-4, 20030908, 20021121-3, PIB 20111213,
20021121-4, 20021212. (batch v0.13.22)
Decision: —

### 200871 | Lucian, the Perfect (G4) — printed clauses missing
Question: Card text: "Strikes against Lucian cost an additional blood or life. A minion opposing Lucian may choose not to strike. +3 bleed." The handler (`flatCrypt(200871 …{ bleed: 3 })`) carries only the bleed. Found while verifying Sniper Rifle (LSJ 20071017 names Lucian). The mechanic exists (`foeStrikeTax`, used for Dam the Heart's River) but is not on Lucian; Lucian is a widened vampire (CLAUDE.md: ~590 print an empty ability).
Checked: cards.ts:39625; crypt-printed-statics-audit.test.ts:62.
Decision: —

### 200984 | Mictlantecuhtli (G5) — weapon immunity missing (blocks the Talbot's Chainsaw ruling)
Question: Card text: "Mictlantecuhtli is immune to damage from weapons. Each of your other ready vampires gains 1 blood after he commits diablerie (before the blood hunt is called). +1 strength." The handler carries only `{ strength: 1 }`. LSJ 20090304-1 / LSJ 20100514 say Talbot's Chainsaw's unlock-phase damage is weapon damage ("neither inflicted by the wearer nor environmental"), so he takes none of it; the engine applies it as source-less environmental damage and has no weapon-damage immunity at all. Fixing needs a "damage from weapons" immunity static plus the diablerie clause on a widened vampire (CLAUDE.md: never widen without the owner).
Checked: cards.ts:39715; compile.ts unlockPhaseDamage (applyEnvironmentalDamage); limitDamage has only immuneMeleeWeapons.
Decision: —

### 3.678 100678 | Eye of Hazimel — is its 5 damage subject to damage reduction/immunity?
Question: "If this equipment is burned, it inflicts 5 UNPREVENTABLE environmental
damage on the bearer." The death hook (cards.ts ~40287) calls
applyEnvironmentalDamage(bearer, 5, false), which runs limitDamage(): a bearer with
a damageReduction static or immuneNonAggravated takes less than 5 (or 0). Is
"unpreventable" meant to bypass those printed limits, or only prevention cards?
Also untested: combat cards cost the bearer 1 fewer blood, the Ⓓ combat-entering
rush, the G00139 fizzle, and "cannot be moved" on the equipment-move path.
Checked: (batch v0.13.33 card-checker report; no ruling on record)
Decision: —

### 3.743 100743 | Flaming Candle — RTR 20020501 "not burned if another effect makes the vampire burn 1 blood"
Question: Card: "This vampire can burn 1 blood and the Flaming Candle as they announce an action to make that action unblockable by vampires." Ruling RTR 20020501: "Is not burned if another effect make the vampire burn 1 blood upon action declaration." Which other effect is meant, and what exactly is spared: the Candle's own burn only (the 1 blood still goes once), or is the unblockable effect also granted with no Candle cost? The engine has no second "burn 1 blood on declaration" effect to exercise it against.
Checked: compile.ts announceUnblockable (~21251, ~21563); tests last-equipment-modifiers + wave-141/145 (LSJ 20060209 and uniqueness done). (batch v0.13.39)
Decision: —

## Decided — do next

### 3.203 100203 | Blood of Acid — spec is a stub, rebuild
Question: Printed: "Only usable at close range before strikes are chosen. A vampire can play only one Blood of Acid each round. [vic] During each strike resolution this round, the opposing minion takes environmental damage equal to the amount of damage they successfully inflict on this vampire. [VIC] As above, but the damage is aggravated." Spec has only basic, `usable: []`, `reflectDamage` fixed amount 1 (reader compile.ts ~9422 needs a `target` param nobody sets), `oncePerRound` is an empty case; no superior, no close-range/before-strikes gate. Rulings: RTR 19970630/LSJ 20020708 (environmental), PIB 20150426, ANK 20170427/LSJ 20040805 (prevention order), ANK 20200517-2. Zero behavioural tests.
Decision: do it — no owner decision needed (needs a new per-round reflect-damage mechanic + multi-window test)

### 3.205 100205 | Blood of the Cobra — spec is a stub, rebuild
Question: Printed: "[qui] Strike: 1R damage. [QUI] Strike: ranged. Play a non-ranged strike that requires Quietus [qui] from your hand and use that strike as if it were ranged (if the chosen strike is a hand strike, the hand strike's damage is not ranged and this strike is not a hand strike)." Spec has only `maneuver` + `chooseStrikeAsRanged` (empty case in compile.ts ~9433); basic 1R strike absent, superior's second-card clause absent. Ruling RTR 20010710.
Decision: do it — no owner decision needed (needs a play-a-strike-from-hand-as-ranged mechanic + tests)

### 3.138 / 3.153 / 3.189 / 3.190 | Basilisk's Touch, Bestial Vengeance, Bliss, Blissful Agony — ticked with known gaps, re-opened
Question: batch-log says these were ticked although: Basilisk's Touch — "weapon-strike negative not asserted" (v0.13.47); Bestial Vengeance — "long-range and burned-by-strike cases not asserted" (v0.13.48, LSJ 20090610 says it works at long range); Bliss / Blissful Agony — "both-play-it ordering approximated (acting first)" (v0.13.50). Add the missing positive+negative assertions; for the ordering, ask `rules-judge` once (impulse order when both combatants play it) and implement the verdict — if it cannot settle it, move only that part to "Waiting for a decision" with the card's sentence.
Checked: owner re-opened them (2026-12-06), tasks.md lines un-ticked.
Decision: do it — no owner decision needed (finishing tests; one sequencing question for rules-judge)

### 3.5 / 3.29 / 3.40 / 3.180 / 3.183 | Abandoning the Flesh, Aid from Bats, Alpha Glint, Blessed Blade, Blessing of Durga Syn — left unticked by combat batches B–F
Question: batches v0.13.41–v0.13.49 skipped these without filing them: Abandoning the Flesh — torpor clause / Soul Gem / per-seat untested; Aid from Bats — Hidden Lurker ruling (TOM 19960521) unexercised; Alpha Glint — end-of-combat ruling RTR 20001020 not asserted, and "is a superior a strike?"; Blessed Blade — superior not asserted; Blessing of Durga Syn — cost unchecked. Finish each (assertions, fix if wrong). A genuinely ambiguous ruling → `rules-judge` once, then "Waiting for a decision" for that card only.
Checked: batch-log lines v0.13.41, .42, .46, .49.
Decision: do it — no owner decision needed (unfinished verification, filed so later batches stop re-examining them)

## Resolved

### 3.105 / 3.113 / 3.117 / 3.121 / 3.124 (+3.123, 3.125) | Ashes to Ashes, Aura Reading, Autonomic Mastery, Baal's Bloody Talons, Backstab (v0.13.45)
Resolved: specs rebuilt from the printed text; new primitives weaponTalons, strikeBurnAllyOrRetainer, endsCombatUnlessDodged, openOpposingHand/selfTorporEndingCombat readers, usable rules oncePerCombatByVampireAtSuperior / onlyByBlocker / onlyAgainstNonWraithAllyOrYounger; Ashes [for] joins Reform Body's burn frame. docs/talons-and-autonomic-design.md; wave-152.

### 3.76 100076 | Apparition — any time in combat (v0.13.44)
Resolved: UsabilityRule anyCombatWindow; docs/anytime-in-combat-design.md; wave-151.

### 3.1767 101767 | Shilmulo Tarot — rival copy, no store limit (v0.13.39)
Resolved: tests only, wave-145 (copy takes 2 cards then contests; 8th card stored).

### 3.989 100989 | Inscription — built (v0.13.38)
Resolved: store + paysCost fill, free burn-to-use via storePlay.inscription; docs/inscription-design.md; wave-144.

### 3.175 100175 | Blade of Bellona — the basic "equip from another minion" action
Question: The engine has no basic "equip from another minion you control"
action (rulebook, Equip: "Effect when equipping from another minion you
control: Equip with an equipment card currently possessed by one of your
other minions…"); it only has `equipFromHand`. So ANK 20180719-3 ("once in
play, can be equipped from the minion it is on by another minion that does
not meet the requirements") cannot be exercised.
Checked: everything else on Blade of Bellona is tested in
`library-verify-wave-126.test.ts`.
Decision: build (owner, 2026-12-06). This is a BASIC RULE, not a card: read
the Equip section of `docs/rules-reference/rulebook-fifth-edition.md` and
its rulings, write `docs/equip-from-minion-design.md`, then add the action
to the legal-move generator for every equipment card, with scenario tests
(positive and negative: cost, who can equip, ready/locked, stealth,
requirements per ANK 20180719-3). Then finish Blade of Bellona's ruling.
Resolved: v0.13.23 — `docs/equip-from-minion-design.md`, `tests/cards/equip-from-minion.test.ts`.
- 3.1816 Sniper Rifle — done v0.13.24 (wave-132; fixed: snipe only if equipped when blocking, LSJ 20021028). Psyche!/Slave/Neutral Guard rulings are gate-level tests (fromBlock/skipRangeNextRound); no Slave mechanic exists in the engine.
- 3.1032 Kali's Fang — done v0.13.25 (wave-133: strength+1 aggravated, melee, clan icon, pool 2, equip-from-minion ignoring requirements). No code change needed.
- 3.1931 Talbot's Chainsaw — done v0.13.26 (wave-134; fixed RTR 19960221 fizzle, docs/equipment-action-fizzle-design.md). Mictlantecuhtli part of LSJ 20090304-1 not exercisable: see Waiting.

### 3.2258 102261 | Sword of the Archangel — many clauses untested
Question: Untested: the once-each-combat limit of the cancel, the
once-each-turn unlock, "bearer remains ready", Salubri requirement, "cost
is not paid", and the five Cancel rulings (LSJ 20061207, 20080630/20011023,
ANK 20190104, LSJ 20030224, LSJ 20060106). Stale comment cards.ts:1418-1420.
Checked: (batch v0.13.21)
Decision: do it — no owner decision needed (only big: a dedicated batch).
Resolved: v0.13.27 — tests only (tests/cards/library-verify-wave-135.test.ts), stale comment fixed.

### 3.1040 101040 | Kevlar Vest — multi-strike rulings
Question: "A minion can have only one Kevlar Vest" was FIXED in v0.13.22
(exclusiveKey, test in wave-131). Still untested: LSJ 20081210 ("Can be
used to prevent the damage from two separated gun strikes doing one damage
each"), RTR 20041202 (fewer points than 2 → prevents all), ANK 20200318 /
LSJ 20001114 (unused prevention points do not carry over). Not ticked.
Checked: (batch v0.13.22)
Decision: do it — no owner decision needed (only big: a multi-strike scenario).
Resolved: v0.13.28 — gun-strike pool (docs/damage-prevention-pool-design.md, wave-136).

### 3.45 100045 | Ambulance — two rulings still unexercised
Question: FIXED in v0.13.30: the burn action now locks the Ambulance (and a
locked one is not offered); continuing locks it; ash-heap-only continuation,
no new block for earlier decliners and the not-incapacitated negative are
tested (ambulance.test.ts). STILL UNTESTED: reactions still in effect after
continuing, even ones for a successful block (RTR 19941109 / ANK 20190116),
and "if blocked again the burn is applied before any other card or effect"
(group G00105 "Triggered by block"). Not ticked.
Checked: (batch v0.13.30)
Decision: do it — no owner decision needed (only big: a reaction fixture that needs a played reaction card across the continue).
Resolved: v0.13.31 — reaction survives the continue and the G00105 burn ordering tested (ambulance.test.ts); lock fix was v0.13.30.

### 3.520 100520 | Delivery Truck — nothing tested
Question: Master-phase store from hand (non-location equipment, max 1,
face down), owner may look any time, any minion you control may equip it
face up as a +1 stealth action; Equip-action group rulings (ANK 20180817,
LSJ 20100303, LSJ 20100725, LSJ 20080803, TOM 19960130). Only the
one-vehicle exclusivity is tested (vehicles-and-havens.test.ts).
Checked: (batch v0.13.29 card-checker report)
Decision: do it — no owner decision needed (only big: store + equip-from-store fixture).
Resolved: v0.13.32 — tests only (library-verify-wave-139.test.ts); handler was right.

### 3.591 100591 | Drum of Xipe Totec — granted Celerity still usable while equipment is barred
Question: "The minion cannot use the discipline nor the maneuver provided if some
effect prevents him to use the equipment (eg. Drawing Out the Beast)" [RTR 20010710].
The MANEUVER half is FIXED in v0.13.33 (CombatFrame.equipmentManeuvers, wave-140).
The DISCIPLINE half is not: with cf.restrict[side].equipment set, a superior [cel]
card (Blur) is still offered to the bearer, because disciplinesOf() reads the
equipment grant with no combat context. Same likely for every disciplineGrant
equipment (Changeling Skin Mask, Book of Going Forth...). Needs a combat-aware
discipline read. Not ticked.
Checked: (batch v0.13.33)
Decision: do it — no owner decision needed (only big: a combat-aware disciplinesOf touching every discipline reader).
Resolved: v0.13.34 — MinionState.barredEquipment mirrored from the combat each settle (docs/equipment-barred-disciplines-design.md); Drum ticked.

### 3.1020 101020 | Jar of Skin Eaters — only the Gargoyle blood-move clause is left
Question: Built in v0.13.36 (docs/jar-of-skin-eaters-design.md): clan requirement, blood-gated
3R aggravated strike with burn-after-use, the Ⓓ 3-aggravated action with burn-after-use
(wave-142). LEFT: "Any Gargoyle enslaved to this vampire may move 1 blood to this card as a
+1 stealth action." Needs (a) a slave trait: each Gargoyle's master clan from its printed text
("Tremere slave", "Camarilla Tremere slave", "Sabbat Tremere antitribu slave"; 8 of 23 have none),
carried to MinionState (a name-keyed map checked against the catalog text is enough); (b) an
action announced by a DIFFERENT minion than the one the card is on (the Gargoyle moves its own
blood onto the Jar of another vampire), +1 stealth, undirected. Test: slave Gargoyle offered,
non-slave Gargoyle / other-clan master not, blood moves from Gargoyle (needs ≥1) to the Jar,
which then enables the strike. Then tick 3.1020. Not ticked.
Checked: (batch v0.13.36)
Decision: do it — no owner decision needed (only big: slave data + a non-bearer actor).
Resolved: v0.13.37 — slave table + `slaveBloodGrant` (wave-143); 3.1020 ticked.

### 3.138 Basilisk's Touch (100138) — rebuild
Card: "Only usable in combat with an ally or younger vampire. Only usable before range is determined. [pot] +1 strength for the remainder of combat. [myt] If any damage is successfully inflicted from this vampire's hand strikes this round, send the opposing vampire to torpor or burn the opposing ally. [MYT] As [myt] above, and the opposing vampire burns 1 blood if any damage is successfully inflicted."
Found: spec at cards.ts ~21083 is a stub (myt = +1 strength; no MYT mode; no ally/younger or before-range gate). Rulings LSJ 20011204-3, PIB 20130704 (multi-discipline counting).
Decision: do it — no owner decision needed (needs a new "damage from hand strikes this round" trigger primitive plus tests)
Resolved: v0.13.47 — docs/basilisk-touch-design.md, wave-154.

### 3.153 Bestial Vengeance (100153) — rebuild
Card: "Requires a Laibon. [ani] Only usable before range is determined. Choose a retainer on this Laibon. This combat, this Laibon is immune to frenzy cards and the opposing minion takes 1 damage during strike resolution if the retainer is ready. A vampire can play only one Bestial Vengeance each combat. [ANI] As above, but for 2 damage."
Found: spec at cards.ts ~21095 is only `maneuver`; no retainer choice, frenzy immunity, damage or superior. Rulings RTR 19970630 (environmental), LSJ 20090616, LSJ 20090610 (works at long range).
Decision: do it — no owner decision needed (needs a retainer-choice + ready-retainer environmental damage primitive)
Resolved: v0.13.48 (docs/bestial-vengeance-design.md, wave-155)
