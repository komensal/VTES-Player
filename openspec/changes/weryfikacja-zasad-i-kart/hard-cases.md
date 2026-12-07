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

### 3.173 100173 | Blackmail / lockVampire — may a locked vampire be targeted?
Question: Card: "Lock a ready vampire." A locked vampire is still in the ready region, so it seems a legal (if pointless) target; the engine's lockVampire enumerator hides already-locked minions (compile.ts ~1952). Should the basic be offered on a locked vampire (no effect)? Edged Illusion's damage half already lets a locked minion be chosen.
Checked: compile.ts lockVampire enumerator; no ruling on record. (batch v0.13.70)
Decision: —

## Decided — do next

### 3.397-3.400 | Condemnation family (Betrayed, Doomed, Languid, Mute) — attach halves missing (split v0.13.70)
Question: none for the owner. Specs (cards.ts ~34541-34588) stop at +1 stealth and a basic lock with no "younger vampire" filter; Languid has no lock at all and a press effect its text lacks. Build from the printed text: lock a YOUNGER vampire (youngerThanActor, kind vampire); [dai] "Requires an infernal vampire" put-in-play on a ready minion (Mute: ready vampire) — Betrayed: bleed actions cost +1 blood (allies cannot pay) + [DAI] controller burns top library card in unlock; Doomed: -1 stealth + [DAI] pool burn 1 when blocked (group G00105 ordering); Languid: -1 strength + [DAI] cannot press; Mute: -3 votes (votes, not ballots; PIB 20110802; net-negative rule G00146) + [DAI] burn 1 blood after a referendum passes; all: burn other Condemnation cards on the minion; Multi-discipline G00086 (PIB 20130704). No tests exist for any of them; also check config/supported.json (flags them true) and the comment at cards.ts:34542.
Decision: do it — no owner decision needed (big: four cards, five new statics/triggers)

### 3.190 100190 | Blissful Agony [VAL] — new combat has acting/opposing reversed (external review 2026-12-07)
Question: none for the owner. Ruling: "[VAL] In the new combat, the opponent goes first. [LSJ 20011214-3] [LSJ 20031212]" — the OPPOSING vampire is acting, the chosen minion is opposing. engine.ts ~8137 and ~20434 set `{ acting: chosen, opposing: foe }`; the comment at ~8105 and docs/blissful-agony-design.md §22 invert the ruling; tests wave-157 (~171-181) and wave-162 (~130-162) assert the wrong order. Fix both sites, the doc, and the tests (assert from the ruling, not from current behaviour).
Checked: rules:lookup Blissful Agony; code at v0.13.70. Item un-ticked.
Decision: do it — no owner decision needed (ruling is explicit)

### 3.66 100066 | Anesthetic Touch — [obe] is modelled as "strike: combat ends" (external review 2026-12-07)
Question: none for the owner. Rulings: "Does not end combat as a strike; it ends combat after strike resolution. It is still just a hand strike. [LSJ 20011210-1]"; "A dodge won't prevent combat from ending after strike resolution. [LSJ 20011210-2]"; "the damage can be prevented or healed as normal. [LSJ 20011210-3]". Spec (cards.ts ~20913) uses `strikeHandBonus 0` + `strikeCombatEnds`, so no damage is dealt and a dodge cannot be played. Needs: normal hand strike that deals damage, combat ends AFTER strike resolution even against a dodge. Test wave-148 only asserts that combat ends — replace with assertions for each of the three rulings.
Checked: rules:lookup; spec at v0.13.70. Item un-ticked.
Decision: do it — no owner decision needed (rulings are explicit)

### 3.124 / 3.214 / 3.76 | Backstab, Blood to Water, Apparition — combat windows too narrow (external review 2026-12-07)
Question: none for the owner. Backstab: "Can be played at any time before strike resolution, including after both minions have selected their strikes. [LSJ 20000215]" — firstStrikeRound is offered only in combat.beforeRange. Blood to Water: "Must be played after range is chosen, can be played before or after strikes are chosen. [ANK 20200703] [LSJ 20031008]" — offered only in combat.beforeResolution. Apparition: "at any time in combat" [LSJ 20010315] — ANY_COMBAT_WINDOWS (compile.ts ~4205) lacks end-of-round and after-strike-damage windows. Widen each card's windows; one positive test per newly opened window and a negative one for a window the text excludes.
Checked: rules:lookup for all three; compile.ts at v0.13.70. Items un-ticked.
Decision: do it — no owner decision needed (rulings are explicit)

### 3.189 / 3.2005 / 3.232 + [abo] REFLEX cards | Frenzy-card cancels only see COMBAT frenzy cards (external review 2026-12-07)
Question: none for the owner. Bliss "Cancel a frenzy card as it is played", Tranquility, Bollix and the 13 [abo] "[REFLEX] Cancel a frenzy card played on this vampire" cards (Devil-Channel: Back/Feet/Hands, Invoke Poison Glands, Invoking the Beast, Predator's Communion/Mastery/Transformation, Taking the Skin: Minion/Vulture, Taming the Beast, Unseen Hibernation, Whistling Up the Beast). compile.ts ~5363 `pending.isCombat !== true → continue` and ~4708 `p.isCombat === true`, and compileCombatCard returns [] with no combat frame, so a Master frenzy (Frenzy, Battle Frenzy, Brujah Frenzy) or an action frenzy (Deep Song) is never cancelable. Gate on `pending.isFrenzy`, keep the "played by the opposing minion" check only where the text says so. Tests: Bliss vs Master frenzy in combat, Bliss vs Deep Song outside combat, Tranquility vs Frenzy, one [abo] card vs Battle Frenzy, plus a non-frenzy negative.
Checked: compile.ts at v0.13.70. Ticked items among these un-ticked.
Decision: do it — no owner decision needed (text is explicit; big: ~16 cards share one gate)

### Equip from another minion — one source, all subsets, counts as an equip action (external review 2026-12-07)
Question: none for the owner. Rulebook p. ~1096 "Equip with an equipment card currently possessed by one of your other minions. More than one equipment card can be taken from a minion in a single action" — ONE source minion per action; engine.ts equipFromMinionOptions (~18985) mixes sources and, above 6 candidates, drops legal subsets (e.g. 3 of 7). The action is a plain cardEffect, so: Helicopter 3.909 "comes locked if it is equipped, even in a non-standard fashion [LSJ 20100119]" (locksOnEquip runs only in enterPermanent, ~14481); Unlicensed Taxicab 3.2075 extra stealth on equip-from-minion actions [LSJ 20060222]; Hag's Wrinkles 3.877 "Only usable during an equip action" not offered. Tests: two-source negative, subset of 7, Helicopter locked, Taxicab +2 stealth, Hag's Wrinkles offered.
Checked: rulebook-fifth-edition.md ~1081-1103; engine.ts at v0.13.70. Items un-ticked.
Decision: do it — no owner decision needed (rulebook + rulings explicit)

### 3.989 100989 | Inscription — can only go on the acting vampire (external review 2026-12-07)
Question: none for the owner. Text "Put this equipment on a ready vampire"; "The vampire receiving the card need not meet any of the requirements of the card to receive the Inscription [ANK 20230822] [LSJ 20031116]"; "The option to place the card on another minion can only be used when playing the card normally [LSJ 20090824] [LSJ 20051121]"; "The type of the action (equip/employ) does not change regardless of the target [ANK 20230408]". Spec lacks `permanent.anyBearer`. Assert each ruling.
Checked: rules:lookup Inscription. Item un-ticked.
Decision: do it — no owner decision needed

### 3.1020 / 3.656 | Slave table incomplete; stored cards on burn (external review 2026-12-07)
Question: none for the owner. slaves.ts lacks 7 Gargoyles whose printed text says slave: Chalcedony, Grotesque, Porphyry, Verbruch (Tremere slave); Chaundice, Fustuk, Sheela Na Gig (Tremere antitribu slave) — derive the table from vtes-raw.json text and test it against the raw data so it cannot drift. The Erciyes Fragments: spec field `removeFromGameWhenBurned` (cards.ts ~17409) has NO reader — cards held go to the ash heap instead of being removed from the game; also engine.ts ~1559 sends every stored card to the holder's ash heap — send each to its OWNER's.
Checked: grep on vtes-raw.json and the tree at v0.13.70. Jar item un-ticked.
Decision: do it — no owner decision needed

### 2.1 / 2.2 / 2.3 | Target Hand/Head/Leg — ticked although the report lists unverified rulings
Question: none for the owner. docs/verification-report.md says PIB 20121031 (extra cost after cancel) and RTR 19960221 (dodge / combat-ends scenario) are not exercised. Add the assertions, then re-tick.
Checked: external review 2026-12-07. Items un-ticked.
Decision: do it — no owner decision needed

### Ask rules-judge first: bearer conditions, weapon-nullify timing, Abandoning the Flesh, Cobra copy, barred maneuvers (external review 2026-12-07)
Question: for each, ask `rules-judge` once; if it confirms, fix + test; if not settled, move only that card to "Waiting for a decision" with its sentence. (1) Sword of the Archangel 3.2258 "this Salubri", Shilmulo Tarot 3.1767 "While this Ravnos is ready", Stolen Police Cruiser 3.1872 "This Anarch gets +1 bleed" — none checks the bearer's clan/sect after the equipment moves (Shilmulo: compile.ts ~16713 checks only isReady). (2) Blood Fury 3.201, Blood Rage 3.208, Soul Burn 3.1829: nullifyOpposingWeaponDamage fires on play; LSJ 20040928 says weapons still work after a dodge and a first-strike weapon strike is not blocked — the existing `strike.nullifyFoeWeapons` path (engine.ts ~8184) may be the right model. (3) Abandoning the Flesh 3.5 "(diablerie, if any, is canceled)": blood and equipment have already moved to the diablerist before the offer (engine.ts ~3389-3400); also delete the dead stub spec (cards.ts ~20775). (4) Blood of the Cobra 3.205 [QUI]: RTR 20010711 "the strike is ranged, but the hand or melee weapon portion … is still only effective at close range" — does a ranged-strike bonus see the copy? (5) Barred equipment removes ALL attached maneuvers, not only those "provided by the barred equipment" (RTR 20010711; engine.ts ~7388-7395). Also fix citations RTR 20010710 → 20010711 where rules:lookup gives 20010711 (wave-160, wave-140, blood-of-the-cobra-design.md, equipment-barred-disciplines-design.md).
Checked: external review 2026-12-07; partial code check at v0.13.70. Items un-ticked.
Decision: do it — no owner decision needed (rules-judge settles; only an unsettled card goes to Waiting)

## Resolved

### lockVampire re-check (v0.13.70)
Resolved: Blackmail basic lock / torpid-not-offered, Edged Illusion basic (locked target still damaged, torpid out) and superior (engine fix: untargetable minions are skipped, RTR 20080808; Secure Haven fixture) — wave-175. Jar the Soul done v0.13.64; Condemnation family split out above.

### 7162 | Blood Brother Ambush by a torpid Brujah antitribu (v0.13.69)
Resolved: new window `action.blockedTorpor` (frame `torporBlockWindow`) opened after a blocked leave-torpor, before the diablerie offer; Ambush offered to the torpid actor (clan + blood checked), playing it queues the ally-vs-blocker combat and the diablerie offer never appears; Decline opens the offer as before. wave-174. Ticked 3.195, 7162.

### 3.1479 / 3.1928 | Predator's Transformation superior + Taking the Skin: Minion skin (v0.13.62)
Resolved: burn-a-minion trigger built (creditBurn on the combat / action frame; usable rules afterBurningMinion, afterBurningPreyMinion, onlyIfNoSkin, oncePerActionByVampireAtSuperior); PT superior (combat + action halves), Skin (attach+unlock, extra bleed, +1 bleed/+1 stealth when bleeding, burn at discard phase); PT basic now "only as announced, even if not needed". docs/burn-a-minion-design.md; wave-167.

### [REFLEX] frenzy cancel on Predator's Transformation / Taking the Skin: Minion (v0.13.61)
Resolved: both cards moved to modifierOrCombat and got the [abo] [REFLEX] frenzy cancel (cost still paid); wave-166 tests (positive, negative without Abomination).

### 3.5 / 3.29 / 3.40 / 3.180 (v0.13.59)
Resolved: wave 164 — Abandoning the Flesh (Soul Gem not triggered, torpor use), Aid from Bats (press not carried to round 2), Alpha Glint (Taste of Vitae playable after combat ends), Blessed Blade (engine: card strike with the weapon committed by its maneuver, ANK 20180704; reflex cancel keeps the grapple's cost). docs/committed-weapon-card-strike-design.md.

### 3.138 / 3.153 | Basilisk's Touch, Bestial Vengeance (v0.13.56)
Resolved: wave-161 — weapon-strike negative; Bestial Vengeance at long range (LSJ 20090610); engine fix: retainer readiness is snapshotted when strikes begin (`CombatFrame.blowsReady`), so a retainer burned by the foe's strike still delivers its blow (LSJ 20090616).


### 3.205 100205 | Blood of the Cobra (v0.13.55)
Resolved: rebuilt; [qui] 1R strike, [QUI] arms `strikeAsRanged`, the next strike must be a non-ranged Quietus strike card (Dagon's Call, Scorpion's Touch, Vascular Explosion, Weakness) converted to ranged / non-hand (hand and melee-weapon portion stay close-only, RTR 20010710). docs/blood-of-the-cobra-design.md; wave-160.

### 3.203 100203 | Blood of Acid (v0.13.54)
Resolved: rebuilt; reflectDamage{aggravated} armed per round (CombatFrame.acid), fired in resolveCombatDamage as a queued environmental packet after the strikes; close-range + before-strikes gates, combatLimit round. docs/blood-of-acid-design.md; wave-159.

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

### 3.189 / 3.190 | Bliss, Blissful Agony — both-play-it choice — resolved v0.13.57 (wave-162)
Built: engine-owned choice frame `blissfulOrder` (docs/blissful-agony-design.md).
