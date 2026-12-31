# Hard cases — resolved

Entries moved here from `hard-cases.md` when done (newest at the end
since 2026-12-07; older ones above are newest first). Batches never need
to read this file.


### 3.241 100241 | Botched Move — rebuilt (v0.14.20, wave-215)
Done: cancelCombatCard + needsDiscipline + revealCopy (top two, copy cancels, cost paid, 1 env damage, copies burned), replacement held until the as-played window closes, Dark Influences exempt, once per combat; docs/botched-move-design.md.

### 3.238 100238 | Bonecraft — rebuilt (v0.14.19, wave-214)
Done: strikeAttachToVictim damage 1, strength -1/-2, vulnerableTo bearer-only vampire +1 stealth for 2 blood; LSJ 19990106-2 dodge/prevent tests.

### 3.146 100146 | Beast Meld — ruling tests (v0.14.16, wave-211)
Done: LSJ 20010813/20010819-2 (no credit in a Psyche! follow-up; none without a block), LSJ 20010814-2 (credit again after Form of Mist second block) named; ANK ids covered by wave-167. Engine was already right.

### 3.144 100144 | Bear-Baiting window — moved to the block-attempt window (v0.14.15, wave-210)
Done: offered in the block attempt (blocker older non-anarch, block would succeed, both crypts non-empty); older branch sets `cancelCombatKeepLocked` (block succeeds, blocker locked, no combat, fresh cycle); LSJ 20040312 CoT tests, Mask barred, Crypt's Sons continues; the stealth edge case was re-filed under Waiting.

### 3.97 100097 | The Art of Memory — rebuilt (v0.14.13, wave-209)
Done: removeFromGameWhenPlayed, as-announced gate, post-resolution ash-heap retrieval + discard down; docs/art-of-memory-design.md.

### 3.158 100158 | Beyond Reproach — referendum votes and burn (v0.14.04, wave-203)
Done: primogen vote -1 asserted in a real referendum, any-vampire +1 stealth burn asserted.

### 3.12+3.18 100012+100018 | Absolution of the Diabolist, Aching Beauty — missing assertions
Missing: Absolution: no test pins "playable during your minion phase" (negative: not offered outside own turn). Aching Beauty: LSJ 20091125 Obedience and Horrific Countenance cases (pool still burns), group ruling ordering of all "if blocked" effects (Crypt's Sons / Change of Target) unasserted.
Decision: do it — no owner decision needed (needs multi-card fixtures)
Resolved: v0.14.00 (wave-199; Crypt's Sons now pays Aching Beauty's toll).

### 3.85 100085 | Archon Investigation — ruling tests (resolved v0.13.98: wave-198; Secure Haven surcharge + Mimir ability built)
Question: none for the owner. Missing named tests: LSJ 19980105 (before any "as the action would be successful" modifier, e.g. Spying Mission), LSJ 20010817 / PIB 20131013 (targets the bleeding vampire: Secure Haven costs one more; not playable on Mimir). Existing: cross-table-masters.test.ts:200.
Checked: card-checker v0.13.96.
Decision: do it — no owner decision needed (needs Spying Mission / Secure Haven / Mimir fixtures; big)


### 3.33 100033 / 3.39 100039 / 3.44 100044 | Akhenaten, Alia, Ambrosius — ruling tests missing (big, not a question)
Question: none — handlers match the printed text; the work is named ruling tests.
Checked: card-checker report (batch v0.13.92). Missing named tests:
- Akhenaten + Alia ("allies who can play as a vampire" group): ANK 20180928-1 (last life: action modifier fails, strike ends before resolution), LSJ 20060409 (Burst of Sunlight aggravated = lose 1 life, not torpor), LSJ 20080512 (last life paying for an action still resolves), RTR 19970630 / LSJ 20080717 (no diablerie). Akhenaten also: LSJ 20010710/RTR 20010711 discard name. Alia also: ANK 20180111, LSJ 19980303, LSJ 20020218, LSJ 20080205-2, LSJ 20060417 (requirement-via-effect rulings), LSJ 20020503/LSJ 20060126 (independent, name the test).
- Ambrosius: RBK equip / recruit-ally / employ-retainer (retainer retrieved needing a discipline comes in at the inferior version — pin with a discipline-requiring retainer), LSJ 20100204, LSJ 20040518-2, LSJ 20100302-1 (requirements ignored, X zero, moved minion can act this turn), LSJ 20010627/20010629/20090304-1 named in the immunity test.
PROGRESS v0.13.93 (wave-194, Akhenaten + shared allies group, DONE and named): ANK 20180928-1 (modifier fails the action / strike ends combat before resolution, +negative), LSJ 20060409 (aggravated = lose life, no torpor; torpor burns), LSJ 20080512 action resolves, RTR 19970630/LSJ 20080717 no diablerie, LSJ 20020503/20060126 independent. STILL OPEN:
- ENGINE GAP (found by wave-194 probe): LSJ 20080512 second sentence "If that leads to an oust, the oust is resolved before resolving effects triggered by the fact that they burn." An ally that pays its last life for an action burns at announcement, so Akhenaten's shuffle (`shuffleIntoLibraryOnBurn`, compile.ts addAllyBurnRules → onLeaveReady) fires BEFORE the Ousted event (probe: Akhenaten life 1 plays Legal Manipulations [pre] on Bob at pool 2 → PermanentShuffledIntoLibrary index 14, Ousted index 12 expected earlier). Fix idea: when the burned ally is the acting minion of a live action frame, queue its burn-triggered effects and flush them after the action resolves + oust check; then add the probe test.
- Akhenaten only: LSJ 20010710 / RTR 20010711 discard name.
- Alia: ANK 20180111, LSJ 19980303, LSJ 20020218, LSJ 20080205-2, LSJ 20060417 (requirement-via-effect rulings), plus the shared-group ids above under her own name (ANK 20180928-1, LSJ 20060409, LSJ 20080512, RTR 19970630/LSJ 20080717, LSJ 20020503/20060126).
- Ambrosius: DONE v0.13.94 (wave-195; engine fix: retrieved retainer now gets its basic-version life). 3.44 ticked.
Decision: do it — no owner decision needed (many ruling fixtures across three cards; too big for the batch that found them)
Resolved in v0.13.95 (wave-196): engine - an ally burned for lack of life waits for the pending oust (LSJ 20080512, burnDepleted); Akhenaten RTR 20010711 / ANK 20200813 and the whole shared group named under Alia; 3.33 and 3.39 ticked.


### 3.57 100057 | Anarch Secession — spec has only the +1 stealth clause
Question: none for the owner. Printed text: "+1 stealth action. Requires a ready, non-anarch, titled vampire. This vampire becomes Anarch. If he or she had a city title, put this card on him or her as a title card to represent the title of baron of the same city. Minions without titles cannot block this action." The spec (src/cards/effects/cards.ts, krcgId 100057) only has actionStealth 1: missing (1) requirement ready non-Anarch titled vampire, (2) permanent sect change to Anarch, (3) city-title -> baron title card attached, (4) only titled minions may block. No rulings in the snapshot. The cards.ts comment "fala 49 wierna" is no evidence; config/supported.json lists it as supported although it is partial.
Checked: card-checker 2026-12-07: grep for secession in src/ and tests/ finds only the spec.
Decision: do it — no owner decision needed (needs a permanent sect-change mechanic + title-card attach + block restriction; big)
Resolved in v0.13.91 (wave-192, docs/anarch-secession-design.md): gate, permanent sect change, baron title card for a city title, untitled minions barred from blocking.

### Blood Fury 3.201 / Blood Rage 3.208 / Soul Burn 3.1829 / Shilmulo Tarot 3.1767 — ruling tests still missing (rest of the external review 2026-12-07)
Question: none for the owner. Engine fixed in v0.13.87 (nullify at strike resolution; rules-judge verdict LSJ 20040928, ANK 20170519). Still missing, each as a test whose name starts with the ruling id: Blood Fury/Rage/Soul Burn — TOM 19960225 (additional damage inherits properties), LSJ 19980216 (no protection from self-inflicted weapon damage), LSJ 20040928 first-strike half (foe's FIRST-STRIKE weapon strike is unaffected unless Soul Burn also has first strike; foe's later weapon strike IS), ANK 20170519 (Ivory Bow / Rötschreck: nullified only at resolution), LSJ 20050628 (opponent cannot play prevention of that discipline, incl. for cycling); the dodge half is done (wave-188). Shilmulo Tarot — PIB 20110712-2, ANK 20221028, LSJ 20090428-1, LSJ 20090506, ANK 20180719-3, LSJ 20021128 named tests (bearer-clan gate done, wave-188).
Checked: wave-188 asserts Abandoning the Flesh, bearer gates, timing; no engine gap known for the remaining ids.
Decision: do it — no owner decision needed (many ruling fixtures; big, not ambiguous)
Resolved in v0.13.88 (wave-189 + renamed Shilmulo tests in waves 141/145/library-search): all ids named; engine already right.


### 2.1 / 2.2 / 2.3 | Target Hand/Head/Leg — ticked although the report lists unverified rulings
Question: none for the owner. docs/verification-report.md says PIB 20121031 (extra cost after cancel) and RTR 19960221 (dodge / combat-ends scenario) are not exercised. Add the assertions, then re-tick.
Checked: external review 2026-12-07. Items un-ticked.
Decision: do it — no owner decision needed
Resolved in v0.13.86 (wave-187): PIB 20121031 + RTR 19960221 asserted; engine was already right.

### 3.1020 / 3.656 | Slave table incomplete; stored cards on burn (external review 2026-12-07)
Question: none for the owner. slaves.ts lacks 7 Gargoyles whose printed text says slave: Chalcedony, Grotesque, Porphyry, Verbruch (Tremere slave); Chaundice, Fustuk, Sheela Na Gig (Tremere antitribu slave) — derive the table from vtes-raw.json text and test it against the raw data so it cannot drift. The Erciyes Fragments: spec field `removeFromGameWhenBurned` (cards.ts ~17409) has NO reader — cards held go to the ash heap instead of being removed from the game; also engine.ts ~1559 sends every stored card to the holder's ash heap — send each to its OWNER's.
Checked: grep on vtes-raw.json and the tree at v0.13.70. Jar item un-ticked.
Decision: do it — no owner decision needed
Resolved in v0.13.85 (wave-186).

### 3.989 100989 | Inscription (v0.13.84)
Resolved: wave-185 asserts every ruling; engine fix: a card put on a holder from hand now draws up to hand size at once (p. 7, ANK 20180627-1, rules-judge); "Do not replace" ignored on fill and use; hand copy stays playable; stored Rutor's Hand works (suspected bug did not reproduce — earlier trace was wrong); Hunger of Marduk spec now onlyBeforeRange.

### 3.189 / 3.2005 / 3.232 / 7193 | Frenzy cancels — Bliss, Tranquility, Bollix ruling assertions (v0.13.80)
Resolved: wave-182 — G00155 cost paid (Bliss), ANK 20190104 canceled card still played, immediacy LSJ 20061207, Tranquility TOM 19960521 round-only press, Bollix [tha] TOM 19960225 one packet + Fortitude not offered, [cel] maneuver/press effects, [pre] cancel cost not paid; remaining ids recorded as not applicable in the test header. No engine change.

### 3.66 100066 | Anesthetic Touch — [obe] hand strike, combat ends after resolution (v0.13.76)
Resolved: new strike flag `endsCombatAfterStrike` (spec/compile/state/engine); the [obe] modes are now a real hand strike (damage, preventable) and combat ends after resolution even when dodged; wave-178 asserts LSJ 20011210-1/-2/-3.

### 3.397-3.400 | Condemnation family (Betrayed, Doomed, Languid, Mute) — attach halves missing (split v0.13.70) (v0.13.73)
Resolved: all four built (lock half younger-vampire, per-mode requiresInfernal, attachSelf burnsOthersWithTag, statics bleedActionBloodTax/unlockBurnLibrary/blockedOwnPoolBurn/cannotPress/burnBloodAfterReferendumPass incl. blood hunt per rules-judge); wave-176; docs/condemnation-design.md.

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

### 3.124 / 3.214 / 3.76 | Backstab, Blood to Water, Apparition — combat windows too narrow (external review 2026-12-07)
Question: none for the owner. Backstab: "Can be played at any time before strike resolution, including after both minions have selected their strikes. [LSJ 20000215]" — firstStrikeRound is offered only in combat.beforeRange. Blood to Water: "Must be played after range is chosen, can be played before or after strikes are chosen. [ANK 20200703] [LSJ 20031008]" — offered only in combat.beforeResolution. Apparition: "at any time in combat" [LSJ 20010315] — ANY_COMBAT_WINDOWS (compile.ts ~4205) lacks end-of-round and after-strike-damage windows. Widen each card's windows; one positive test per newly opened window and a negative one for a window the text excludes.
Checked: rules:lookup for all three; compile.ts at v0.13.70. Items un-ticked.
Decision: do it — no owner decision needed (rulings are explicit)
Resolved in v0.13.77 (wave-179, docs/combat-windows-design.md).


- Equip from another minion (v0.13.81): one source per action, all subsets, Helicopter locked, Taxicab +1 stealth, Hag's Wrinkles offered — wave-183; docs/equip-from-minion-design.md §3.

### 3.2075 102078 | Unlicensed Taxicab — G00105 "if blocked" ordering (v0.13.82)
Resolved: wave-184 — burn applied at the block with Rebel's if-blocked gain, before any decision/combat; archbishop, any action kind, untitled/other-minion negatives. Ordering choice is unobservable between independent effects (recorded in the test header).

### 3.131 / 3.262 | Banishment, Brujah Justicar — resolved v0.14.03
Banishment lands in last permanent controller's region (ANK 20200408-2), attached cards unlocked, no-younger-vampire gate (LSJ 20100129); Justicars now require a Camarilla target (LSJ 20041026) and any title grant without a target is unplayable. Tests: wave-202.

### 3.4 + 3.10 + 3.28 100004 + 100010 + 100028 | Abactor, Abomination, Ahrimane Protectorate — missing ruling tests / assertions
Decision: do it — no owner decision needed (needs multi-card fixtures: blood-hunt referendum, werewolf ally, location target)
Missing: Abactor — tests named LSJ 20100112 (Lay Low / Trophy: Diablerie), PIB 20121028 (referendum is part of resolution, no after-resolution cards before it), RBK once-per-turn special hunt (existing test at abactor-audit:183 has no id). Abomination — tests named RTR 20180303 (burn same-turn werewolf), LSJ 20020115, RTR 19990712, LSJ 20041201-2 (crypt -> burned), PIB 20121028 (mandatory additional strike). Ahrimane Protectorate — no rulings, but missing assertions: fail an action directed at a LOCATION you control, Unique, intercept only for an Ahrimane, declining the 1-blood unlock.
Resolved in v0.14.06: tests wave-204 + engine fix (action-created vampires are plain action cards in the ash heap / burned instead of returning to crypt).

### 3.68+3.72 100068+100072 | Anima Gathering, Anonymous Freight — inert specs (v0.14.09, wave-206)
Done: onActor putInPlayOnTarget, chosen intercept/bleed, burn-on-unlock, stay-locked choice, playFromHand equip with excludeTags, isEquipAction. docs/anima-freight-design.md.

### 3.100 100100 | Art's Traumatic Essence — handler has only the +1 stealth
Missing: [aus] Ⓓ lock an unlocked minion; [mel] same plus the target burns 1 blood or life; [MEL] Ⓓ put on a ready unlocked minion and lock them, attached minion burns 1 blood or life each time they announce an action or attempt to block, master-phase "lock and burn 1 pool to burn this card", one per minion. Rulings: group "Action targeting unlocked minion" (ANK 20210124 fizzle on locked target), group "Multi-discipline" (LSJ 20011204-3, PIB 20130704). No tests exist.
Decision: do it — no owner decision needed (needs a new attach-with-triggers spec and several fixtures; big)
Resolved: v0.14.11 — wave-208, docs/arts-traumatic-essence-design.md

### 3.178 100178 | Bleeding the Vine — unlock-phase "lock this card or burn 1 pool" missing; ruling tests missing
Question: Printed: "During your unlock phase, lock this card or burn 1 pool." Handler (cards.ts ~43883, outOfTurnCancel) has only the cancel; no unlock-phase upkeep (a choice: lock it, or burn 1 pool). Rulings LSJ 20061207/20061013/20080630/20011023/ANK 20190104/LSJ 19980212/LSJ 20030224/LSJ 20060106 have no named tests.
Checked: card-checker 2026-12-07; retainer upkeep prompt pattern at cards.ts ~54992 (key "upkeep" choice).
Decision: do it — no owner decision needed (a printed clause is missing; add the permanent unlock upkeep choice + ruling tests)
Resolved: v0.14.23 (wave-217)

### 3.303 100303 | Carver's Meat Packing — once-per-turn hostage burn (ANK 20200729) has no latch/test
Question: ANK 20200729: the effect to burn a hostage counter can be done only once per turn. abilityOptions (cards.ts ~52346) has no latch, and one use burns ALL counters on the target.
Checked: card-checker 2026-12-07; tests/cards/carvers-meat-packing.test.ts.
Decision: do it — no owner decision needed (add a once-per-turn latch + test; ruling wording is explicit)
Resolved: v0.14.23 (wave-217)

### 3.172 100172 + 3.327 100327 | Black Throne payout when chosen Assamite is gone; Channel 10 cancel rulings; ruling-named tests for Barrens, Black Forest Base, Cave of Apples
Question: Black Throne PIB 20150512 "can be used even if the target is burned" — code returns no payout when the chosen Assamite is no longer in play (findMinion null); ANK 20180129-2 (contracted minion leaves because controller ousted) untested. Channel 10 LSJ 20100505/ANK 20210124: unusable if first action cancelled "as played", usable if cancelled after being played. Missing named tests: Barrens RTR 20040501 / ANK 20200616, Black Forest Base LSJ 20091224 / ANK 20180719-4 / LSJ 20080604, Cave of Apples LSJ 20080604.
Checked: card-checker 2026-12-07.
Decision: do it — no owner decision needed (work is rulings-to-tests; judge only if PIB 20150512 'target' is ambiguous after reading it)
Resolved: v0.14.23 (wave-217)

### 3.11 + 3.163 + 3.217 + 3.695 | Absimiliard's Army, Bitter and Sweet Story, Blood Weakens, Fall of the Camarilla (batch v0.14.24)
Question: (a) Absimiliard's Army 100011: engine whole, but no test names LSJ 20040531 (top card put in play is not "playing"), LSJ 20040623/20071003 (name ignored, does not contest), LSJ 20090920, PIB 20121031 (Gehenna check at play only), ANK 20200203-2 / LSJ 20060515 (ghouls are monsters, not mortal) — write those tests. (b) Bitter and Sweet Story 100163: ANK 20230527-2 "When the controller is ousted, their predator does not draw cards" — no ousted-controller path/test exists; check and pin. (c) Blood Weakens 100217: handler EMPTY — "Do not replace until a vampire commits diablerie. During an action, cards minions play requiring 1+ Disciplines are not replaced until the end of that action or until a Methuselah's hand is empty. Vampires who commit diablerie ignore this effect until a Gehenna event is played." ANK 20201015, LSJ 20080805. (d) Fall of the Camarilla 100695: handler has no clause — "Requires 3 or more other Gehenna events in play. Do not replace as long as this card is in play. There is no Camarilla. Instead, Camarilla vampires are considered Independent." LSJ 20040519, 20080510, 20100811, ANK 20190619, LSJ 20060904 (Camarilla titles lost), LSJ 20050124/ANK 20230503, PIB 20121031. Needs a sect-override static (cf. noSabbat, engine.ts ~18530).
Checked: card-checker 2026-12-07; wave-218 (Becoming, Conquest) and Blood Trade are done.
Decision: do it — no owner decision needed (empty handlers / missing mechanic, big)
Resolved: v0.14.25 (wave-219; Blood Weakens + Fall of the Camarilla built).

### 3.245 + 3.269 + 3.41 | Brainwash target filter + burn clause; Bureaucratic Overload burn test; Alvusia ruling ids
Decision: do it — no owner decision needed (Brainwash needs a new target filter and a burn-as-action grant; the others are test-only)
- Brainwash (100245): spec targets `anyMinion`; text: "uncontrolled minion in your prey's uncontrolled region". Add the filter (compare Blood Bond targetFilter ~cards.ts:27818) and verify "Any minion may burn this card as a +1 stealth Ⓓ action" (no vulnerableTo in the spec). Tests for LSJ 20010211, LSJ 20040728, LSJ 20030422 (all three missing; no Brainwash test exists).
- Bureaucratic Overload (100269): add a test for the "any vampire calls a referendum to burn it as a +1 stealth political action" clause (pattern: tests/cards/fee-stake.test.ts "the referendum that burns it").
- Alvusia (100041): add ANK 20231124 / LSJ 19970718 named tests to alvusia.test.ts (bleed boost only during a bleed action before Action Resolution; ids currently only in abandoning-the-flesh.test.ts).
Resolved: v0.14.27 (wave-221: Bureaucratic Overload burn test, Alvusia ids, Capitalist ANK 20190113). Brainwash split out to Waiting (needs uncontrolled-attachment mechanic).
(Note v0.14.27: Alvusia 3.41 stays UNTICKED — its separate "Waiting for a decision" entry about action steps is still open; only the ruling-id tests were added.)

### 3.1114 + 3.1670 | Living Manse, Sacré-Cœur Cathedral (locquipments)
Decision: do it — no owner decision needed (control-change handling for attached locquipments is a multi-card mechanic)
Resolved: v0.14.29 (wave-223): `relocatesOnControlChange` static + `relocateLocquipments` (engine) + `locquipment()` choice handler; RTR 19960112 and LSJ 20080114 tests. docs/locquipments-design.md. (Signet/Unleash Hell's Fury half of the pair moved to Waiting.)

### 3.219 100219 | Bloodform — superior [VIC] "only before range is determined" not modelled; spec has an unprinted [qui] mode
Question: card text "[VIC] Only usable before range is determined. This round, this vampire is immune to non-aggravated damage, cannot strike and gets 1 optional press, only usable to end combat." The spec has no timing restriction on the superior [vic] mode and a `chooseStrikeAsRanged` [qui] mode that the raw record does not print. Checked: data/vtes-raw.json record, rules:lookup (LSJ 20010627/20010629/20090304-1, group G00093/G00096), tests in kotm-rigor-etc / frenzy-direction-audit. Is the [qui] mode a legitimate printing omitted by the raw data, or stray (and should be removed)?
Decision: do it — settled by the data, no owner decision needed: data/vtes-raw.json prints only [vic] and [VIC]; remove the unprinted [qui] mode and add the superior's "only usable before range is determined" timing, with tests for both.
Resolved: v0.14.36 (wave-224): superior is before-range-only, only [vic]/[VIC] disciplines remain, the press uses the round-scoped ending-only credit, and immunity also covers direct non-aggravated environmental packets; all six direct/group ruling ids have named tests.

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
Decision: owner 2026-12-07: design AND build a question/answer prompt — write docs/monocle-question-design.md (how a human asks; how human and AI seats answer truthfully, e.g. a menu of questions the engine can answer from state), then implement and test it without waiting for review.
Resolved: v0.14.36 (wave-224): docs/monocle-question-design.md plus structured target/question/answer prompts, state-checked truthful factual answers, inexact deck and non-binding future answers, once-per-unlock-phase latch and public `MonocleAnswered` log; all six ruling ids have named tests.

### 200871 | Lucian, the Perfect (G4) — printed clauses missing
Question: Card text: "Strikes against Lucian cost an additional blood or life. A minion opposing Lucian may choose not to strike. +3 bleed." The handler (`flatCrypt(200871 …{ bleed: 3 })`) carries only the bleed. Found while verifying Sniper Rifle (LSJ 20071017 names Lucian). The mechanic exists (`foeStrikeTax`, used for Dam the Heart's River) but is not on Lucian; Lucian is a widened vampire (CLAUDE.md: ~590 print an empty ability).
Checked: cards.ts:39625; crypt-printed-statics-audit.test.ts:62.
Decision: do it — no owner decision needed: the vampire is already in the pool, so building its printed text is not widening (CLAUDE.md "No partial cards"). Build every printed clause (a "damage from weapons" immunity static for Mictlantecuhtli) with tests.
Resolved: v0.14.37 (wave-225): persistent bearer strike surcharge, declining except committed strikes, attached-card strike exemption, cost-reduction integration, ally-last-life timing and +3 bleed; all direct/group ruling ids tested.

### 200984 | Mictlantecuhtli (G5) — weapon immunity missing (blocks the Talbot's Chainsaw ruling)
Question: Card text: "Mictlantecuhtli is immune to damage from weapons. Each of your other ready vampires gains 1 blood after he commits diablerie (before the blood hunt is called). +1 strength." The handler carries only `{ strength: 1 }`. LSJ 20090304-1 / LSJ 20100514 say Talbot's Chainsaw's unlock-phase damage is weapon damage ("neither inflicted by the wearer nor environmental"), so he takes none of it; the engine applies it as source-less environmental damage and has no weapon-damage immunity at all. Fixing needs a "damage from weapons" immunity static plus the diablerie clause on a widened vampire (CLAUDE.md: never widen without the owner).
Checked: cards.ts:39715; compile.ts unlockPhaseDamage (applyEnvironmentalDamage); limitDamage has only immuneMeleeWeapons.
Decision: do it — no owner decision needed: the vampire is already in the pool, so building its printed text is not widening (CLAUDE.md "No partial cards"). Build every printed clause (a "damage from weapons" immunity static for Mictlantecuhtli) with tests.
Resolved: v0.14.37 (wave-225): `immuneWeapons` works for strikes and Talbot's unlock packet, with hand/ordinary-vampire negative controls; the controller's other ready vampires gain 1 blood before the hunt; +1 strength pinned. Task 8435 also ticked.

### 3.245 + 3.275 | Brainwash, Cadet — attachment to a minion in the UNCONTROLLED region (batch v0.14.27)
Question: Brainwash: "Put this card on an uncontrolled minion in your prey's uncontrolled region. This card remains in play. No transfers can be used to move blood to or from that card. Any minion may burn this card as a +1 stealth Ⓓ action." Cadet: "Put this card on a Sabbat vampire in your uncontrolled region who is not Black Hand. While this Sabbat vampire is controlled, he or she is Black Hand. This card remains in play, even when the vampire is in the uncontrolled region." Both are effect-less shells today: `blockTransfers` and `makeBlackHand` are no-ops in compile.ts, Brainwash's target is `anyMinion` (no uncontrolled filter), Cadet's spec has no Sabbat / not-Black-Hand / uncontrolled restriction, and getMinion/findMinion/allEntries ignore uncontrolled crypt cards (verification-report 0.13.08). Building this needs a new mechanic: a card attached by crypt POSITION to an uncontrolled vampire (target by position, LSJ 20040728; follows the vampire when it becomes controlled, LSJ 20010211; merge with advanced version, LSJ 20030422), transfers barred to/from that card, the burn-as-action grant, and Black Hand while controlled. Owner rule: design doc before kernel code. May I write `docs/uncontrolled-attachments-design.md` and build it?
Checked: batch v0.14.27 read both specs and compile.ts:9995/10001/10067; tests/cards has no Brainwash or Cadet test; docs/transfer-currency-design.md:133 already flags Brainwash as needing this. Second return of this item from "Decided" (first queued v0.14.26).
Decision: owner 2026-12-07: yes — write docs/uncontrolled-attachments-design.md, then build and test it without waiting for review.
Resolved: v0.14.37 (wave-225): attachments live on the uncontrolled MinionState and travel through graduation/Banishment; Brainwash targets by position, bars only transfers and grants its +1-stealth burn action; Cadet filters targets and grants Black Hand only while controlled Sabbat. Advanced merging added with uncontrolled cards/counters burned and base text retained; all three Brainwash rulings and Cadet's ruling tested.

### 3.144 100144 | Bear-Baiting — does it stand if stealth added AFTER it resolves makes the block fail?
Question: Card: "Only usable when an older non-Anarch vampire successfully blocks. Compare the costs of the top cards … If yours is younger, this anarch takes 1 unpreventable damage (and combat occurs as normal). Otherwise, cancel the combat and place this card on the acting anarch." Built in the block-attempt window (v0.14.15, wave-210): it is offered while the block would succeed and resolves at once. Older branch: further stealth (Mask of a Thousand Faces) is barred per LSJ 20090322/ANK 20181003/LSJ 20010803. Younger branch: nothing stops another stealth card played afterwards in the same attempt from making the block fail, after the 1 damage and shuffles already happened — no ruling found. May stealth still be added after Bear-Baiting resolved (damage/attachment stand), or must the block be treated as already succeeded in both branches?
Checked: rules:lookup Bear-Baiting; rules-judge (window); tests/cards/library-verify-wave-210.test.ts. Everything else of the card is asserted; only this edge is open.
Decision: owner 2026-12-07: yes — stealth may still be added after Bear-Baiting resolved: the 1 damage / attachment stand and the block fails. Build and test both branches.
Resolved: v0.14.37 (wave-210 additions): Lost in Crowds after the younger branch fails the block while damage and both shuffles stand; the older branch bars further stealth and keeps the block/attachment. All ruling ids named or explicitly marked not applicable.

### 3.94 100094 | Arson — may it burn the actor's OWN location?
Question: Card: "Ⓓ Burn a location." No controller restriction is printed, yet with only the acting Methuselah's own Elder Library in play `play:Arson` is not offered at all (actionOnPermanent enumerator seems to list only other Methuselahs' permanents). Should a Methuselah be able to Arson their own location (an action directed at one's own card is not directed at another Methuselah, so nobody may block)? Replacement timing (LSJ 20001120, LSJ 20101021) and block ruling (LSJ 20090324) are pinned in wave-207.
Checked: tests/cards/library-verify-wave-207.test.ts; handler cards.ts:1907.
Decision: owner 2026-12-07: yes — Arson may burn the actor's OWN location (nothing printed forbids it; not directed at another Methuselah, so it cannot be blocked). Offer it and test.
Resolved: v0.14.37 (wave-207 addition): `actionOnPermanent.own` includes the actor's locations and marks the own-card action no-blocks; the location burns with no block option.

### 3.678 100678 | Eye of Hazimel — is its 5 damage subject to damage reduction/immunity?
Question: "If this equipment is burned, it inflicts 5 UNPREVENTABLE environmental
damage on the bearer." The death hook (cards.ts ~40287) calls
applyEnvironmentalDamage(bearer, 5, false), which runs limitDamage(): a bearer with
a damageReduction static or immuneNonAggravated takes less than 5 (or 0). Is
"unpreventable" meant to bypass those printed limits, or only prevention cards?
Also untested: combat cards cost the bearer 1 fewer blood, the Ⓓ combat-entering
rush, the G00139 fizzle, and "cannot be moved" on the equipment-move path.
Checked: (batch v0.13.33 card-checker report; no ruling on record)
Decision: owner 2026-12-07: yes — "unpreventable" bypasses damage reduction and immunity too: the bearer always takes the full 5. Also finish the untested clauses listed above.
Resolved: v0.14.37 (wave-225 + audit): burn damage bypasses reduction and non-aggravated immunity for all 5; combat discount, rush and G00139 fizzle, equip-from-minion block while ready, stats, cost/uniqueness and unlock upkeep all tested.

### 3.743 100743 | Flaming Candle — RTR 20020501 "not burned if another effect makes the vampire burn 1 blood"
Question: Card: "This vampire can burn 1 blood and the Flaming Candle as they announce an action to make that action unblockable by vampires." Ruling RTR 20020501: "Is not burned if another effect make the vampire burn 1 blood upon action declaration." Which other effect is meant, and what exactly is spared: the Candle's own burn only (the 1 blood still goes once), or is the unblockable effect also granted with no Candle cost? The engine has no second "burn 1 blood on declaration" effect to exercise it against.
Checked: compile.ts announceUnblockable (~21251, ~21563); tests last-equipment-modifiers + wave-141/145 (LSJ 20060209 and uniqueness done). (batch v0.13.39)
Decision: owner 2026-12-07: yes — RTR 20020501 is not applicable: the pool has no other effect that burns 1 blood on action declaration. Pin it with a `// RTR 20020501: not applicable — …` comment and tick if the rest is done.
Resolved: v0.14.37: RTR 20020501 marked not applicable as decided; LSJ 20060209 effect entry and ANK 20221103 move/equip-from-minion paths have named tests.

### 3.173 100173 | Blackmail / lockVampire — may a locked vampire be targeted?
Question: Card: "Lock a ready vampire." A locked vampire is still in the ready region, so it seems a legal (if pointless) target; the engine's lockVampire enumerator hides already-locked minions (compile.ts ~1952). Should the basic be offered on a locked vampire (no effect)? Edged Illusion's damage half already lets a locked minion be chosen.
Checked: compile.ts lockVampire enumerator; no ruling on record. (batch v0.13.70)
Decision: owner 2026-12-07: yes — a locked vampire is still a legal target of "Lock a ready vampire" (no effect). Offer it and test.
Resolved: v0.14.38 (wave-175): a locked ready target is offered and resolves with no second lock event; torpor stays excluded. The shared primitive's older Jar the Soul expectation was corrected to the same ready-region rule.

### 3.205 100205 | Blood of the Cobra — does a "+N damage to ranged strikes" bonus apply to the copied hand/melee portion?
Question: Card: "(if the chosen strike is a hand strike, the hand strike's damage is not ranged and this strike is not a hand strike)". RTR 20010711: "the strike is ranged, but the hand or melee weapon portion of the strike is still only effective at close range." Should a bonus that adds damage to RANGED strikes (e.g. Noluthando's rangedDamageBonus) add to that hand / melee damage? The card's words point to no; no ruling covers it. Engine: engine.ts pushPendingDamage reads cf.strikes[side].ranged.
Checked: rules-judge 2026-12-07 (settled: the strike is ranged for range checks; hand-strike bonuses do not apply; only the hand/melee damage part is ineffective at long range).
Decision: owner 2026-12-07: yes — the rules-judge verdict stands: the strike is ranged for range checks; ranged-damage bonuses do NOT add to the copied hand/melee damage. Build and test.
Resolved: v0.14.38 (wave-160): `rangedDamageBonus` skips only the copied hand/melee packets; both portions have no-bonus controls and an ordinary ranged strike keeps its bonus. docs/blood-of-the-cobra-design.md updated; 7177 ticked.

### 3.37 100037 | Alamut — may a LOCKED vampire receive the votes?
Question: "you can burn X counters from this card to give a vampire you control +X votes." The handler offers only ready vampires (`isReady`); the card does not say ready. Should locked vampires be offered? Also the handler's `pool <= 1` guard on the gain is not printed.
Checked: card-checker v0.13.96; no ruling on the card.
Decision: owner 2026-12-07: yes — a LOCKED vampire you control may receive the votes; remove the unprinted `pool <= 1` guard. Test both.
Resolved: v0.14.38: polling burns counters for a locked vampire's votes and the master is offered at 1 pool with the requirement met. (`isReady` already included locked ready-region vampires; the unprinted pool guard was removed.)

### 3.41 100041 | Alvusia — in which action steps may the +1 bleed be burned?
Question: Group ruling G00117 (ANK 20231124, LSJ 19970718): "can only be used during a bleed action before Action Resolution." The handler allows every step except afterResolution, including "blocked" and steps A-C. Are all of those "before Action Resolution"?
Checked: card-checker v0.13.96.
Decision: owner 2026-12-07: yes — usable during a bleed action before the block resolves (steps before a block succeeds); NOT once the action is blocked, and not after resolution. Test each step.
Resolved: v0.14.38 (wave-221): +1 bleed is asserted at announce, A, B and C, excluded once blocked and after resolution, with non-bleed and +1-strength controls.

### 3.285-ish + 3.84 100284 + 100084 | Camarilla Exemplary AND Archon (3.84 stays unticked for this alone) — LSJ 19970707 "a vampire with no blood can still block, they burn what they can"
Question: Card: "any vampire attempting to block that vampire burns 1 blood." The engine's block enumeration (tollAffordable) hides `block:` for a vampire whose blood is below the toll (and blood 0 = not ready), so a blocker with 0 blood (or 1 blood facing two copies) cannot block. Ruling LSJ 19970707 says it can block and burns what it can. Is that 1997 ruling still valid under current torpor rules (0 blood = torpor), or must a short-blooded blocker be allowed to block?
Checked: wave-203 pins every other Archon ruling (RTR 20030519 per-copy rush, LSJ 19980225, LSJ 20100909; LSJ 20080604 n/a); only the no-blood block is missing. wave-201 pins one copy, LSJ 19980225 cumulative, same-vampire-twice; the no-blood clause fails against the engine. Also affects Archon (same blockToll).
Decision: owner 2026-12-07: yes — LSJ 19970707 still applies: a vampire with too little blood (0 blood is still ready, p. 21) may block and burns what it can. Fix blockToll / tollAffordable for both Exemplary and Archon, test, then tick 3.84.
Resolved: v0.14.38 (waves-201/203): marked `burnWhatYouCan` tolls are clamped after ordinary must-pay tolls; zero-blood and one-blood/two-copy blocks succeed and burn only what is present. docs/block-taxes-design.md §7; 3.84, 3.284 and their six ruling items ticked.

### 3.1781 101781 | The Signet of King Saul + Unleash Hell's Fury (102076) — UHF needs a pseudo-minion blocker: design review before kernel code
Question: UHF text: "[dai] Put this card in play. This card can attempt to block an action directed at you (or a card you control) and is considered a 9-capacity infernal vampire with +2 intercept during that attempt; if successful, the acting minion takes 1 unpreventable environmental aggravated damage and this card is burned." The spec in supported.json is `prevent 2 + actionStealth`, which is not the printed text. Building it means a blocker that is NOT a MinionState: `blockOptions`/`mayAttemptBlock`/`currentIntercept`/`declareBlock`/`BlockAttemptFrame.blocker` and every cancel/fail card are keyed by minion id. Rulings to honour: 0 blood while attempting (cannot pay blood costs, cannot "burn X blood to attempt to block" but CAN be blocked-by "any vampire attempting to block burns 1 blood"), can block even if locked, never locks, same minion for every attempt (ANK 20210627/20211207/20220116, LSJ 20100210/20100301/20091203, ANK 20230226/20211112-2/20230317), plus ANK 20190501 "cannot block the Signet's bearer" (9 capacity >= 8). Options: (a) a transient synthetic MinionState pushed for the attempt (touches every minion-array reader), (b) a `blocker: { pseudo: cardId }` variant on the frame, with derived reads taught the id. Or remove UHF from supported.json until built. Which, and may it be done as a design doc first (CLAUDE.md: design before kernel code)?
Checked: v0.14.29 (second pass of this item — first queued v0.14.28): cards.ts:37534 spec; engine.ts blockOptions ~16700 / declareBlock ~17845 / startAutoBlock ~6280; derived.ts mayAttemptBlock ~2420; rules:lookup 102076. Signet's `cannotBeBlockedBy.minCapacity` clause itself is right and tested.
Decision: owner 2026-12-07: yes — design the pseudo-minion blocker in a design doc, then build and test it without waiting for review.
Resolved: v0.14.38 (wave-226): docs/pseudo-minion-blockers-design.md and frame-local pseudo-minions implement the printed basic/superior action, directed blocking, zero blood, capacity/intercept, mandatory aggravated payoff without combat or minion burn, later/simultaneous effect timing, burn option and every direct/group ruling. ANK 20190501 bars Fury from the Signet bearer.

### 3.698 + 7546.100698 100698 | Fame — acting Methuselah orders unlock effects
Question: Printed: "During each Methuselah's unlock phase, if this vampire is in torpor, that Methuselah burns 1 pool." [LSJ 20110121]: "Paying a pool during the unlock phase can be ordered with other unlock effects by the acting Methuselah, but must be handled before another Methuselah has the opportunity to use an unlock effect." The engine applies `onAnyUnlock` automatically in table order and offers no acting-player ordering choice. Build a general, serializable unlock-effect sequencer and test Fame with multiple effects, including the cross-seat boundary.
Checked: raw text 100698; `npm run rules:lookup -- "Fame"`; `pool-drain.test.ts`; `compile.ts` unlockDrain; `engine.ts` unlock sweep and `nextUnlockAbilitySeat`; `docs/pool-drain-design.md`. The basic torpor and on-torpor drains are already tested, but the ordering clause is not implemented and this item stays unticked.
Decision: do it — no owner decision needed (general unlock-phase effect sequencer plus multi-card fixtures; too big for this batch).
Resolved: v0.14.40 (wave-228): serializable pending automatic effects are legal unlock options; the acting Methuselah can interleave Vessel/Hunting Ground and order Fame against Augury in either direction, cannot pass with a mandatory effect pending, and finishes before Homunculus passes to another seat. Save/load and ready-bearer negative space are asserted; docs/pool-drain-design.md §10.

### 3.2277 + 8664.102280 102280 | Shadow Cast
Question: Superior says "During an action directed at the same Methuselah or same set of Methuselahs, this vampire can burn this card to get +1 stealth." LSJ 20100527 says that when the set includes the vampire's controller, the controller is ignored in the set comparison. The engine has only one `ActionFrame.target` and one `PermanentInPlay.againstSeat`, so the multi-target sentence and ruling are not modelled.
Checked: Official raw text and rules lookup; the LSJ 20100527 thread's Marked Path example explicitly allows an original {A,B} target set to match a later {B} set; `shadowCast.abilityOptions` currently compares only `af.target === entry.againstSeat`. Existing and wave-239 tests cover single-target positive/negative cases, basic stealth and blocked/undirected exclusion, not a multi-target set.
Decision: do it — no owner decision needed (a real directed-target-set model touches action announcement, target records, block eligibility and permanent serialization; it is an engine-wide mechanic, not a Shadow Cast-only string comparison).
Resolved: v0.14.52 (wave-240): serializable action target-seat/permanent sets, multi-defender eligibility, saved `againstSeats`, LSJ 20100527 normalization for Shadow Cast and Marked Path, and real multi-target Celestial Harmony / Poison / Vaticination actions. Ordinary successful rushes and Psyche follow-ups now finish before G00006 after-resolution cards; 16 wave tests plus updated regression coverage. docs/directed-target-sets-design.md.

### 3.515 + 7395.100515 + 7396.100515 | Deep Song — Obedience and Nar-Sheptha combat-role timing
Question: Printed: "[ani] Ⓓ Bleed with +1 bleed. [ANI] Frenzy. Ⓓ Enter combat with and lock a vampire. The target vampire is considered the acting minion during that combat." Finish the card and both ruling assertions: ANK 20200702 requires the simultaneous lock/combat effects to be lost when Obedience ends the action; ANK 20211022 requires a later acting-minion change, specifically Nar-Sheptha, to take precedence.
Checked: Official raw text and `npm run rules:lookup -- "Deep Song"` and `"Nar-Sheptha"`; existing ordinary basic/superior scenarios in `last-buildable.test.ts` and cancellation coverage in wave 181. `src/cards/effects/cards.ts` gives Nar-Sheptha only `retainerLife: 1`, omitting its printed +2 hand size and dynamic role override; `CombatFrame.acting` has no later-effect override or burn-restoration mechanism. No named tests yet assert either Deep Song ruling.
Decision: do it — no owner decision needed (a dynamic combat-role override with burn restoration, Nar-Sheptha's hand-size and new-combat lifecycle, and multi-card kernel fixtures; write the design note first).
Resolved: v0.14.65 (wave-252): continuous role layer re-derived from the attachment; the BEARER'S OPPONENT is acting, so a blocking or Deep Song-rushing bearer changes no role; +2 hand size, burn restoration, Psyche! restart, Obedience before lock and combat; block-relative cards read `blockPair`. docs/combat-role-overrides-design.md

### 3.2271 102274 | Amici Noctis
Question: Printed: "For each vote by which the referendum passed, distribute 1 blood from the blood bank among the ready Lasombra you control and your pool. A vampire cannot gain more than 1 blood this way. You cannot gain more than 1 pool this way or more than 2 pool this way if this acting Lasombra is titled." When enough capped recipients exist, must the player distribute the full margin rather than an arbitrary smaller amount? If the margin exceeds the combined caps, is the card unusable or does the player distribute the capped maximum?
Checked: Official raw card text; `npm run rules:lookup -- "Amici Noctis"` (no direct ruling; G00006 covers ordering and G00087 covers post-effect timing/automatic passes only); rulebook pp. 28 and 35; handler `distributePerVoteMargin` currently offers every subset/pool split up to the margin. `docs/referendum-margin-design.md` §4 calls partial distribution a reading, not an official ruling. Wave 239 tests automatic-pass zero, post-oust timing and a full two-point distribution, but deliberately does not assert that a partial positive-margin distribution is legal.
Suggested answer (rules-judge Opus 2026-12-13, Confidence: UNSURE): yes — hand out min(margin, ready Lasombra + pool cap), the player choosing only WHO receives; the excess is lost and the card stays playable. "Distribute" has no "up to"/"can", unlike Erlik (200434) "can distribute up to 5 blood" and Voter Captivation (102131) "move up to 2"; the caps limit the gain, not the play. No direct ruling exists.
Earlier suggestion (kimi, UNSURE): the printed "for each vote" suggests distributing as close to the full margin as the caps permit, not freely choosing less; the excess-cap case is not settled by the checked sources. Citations: Amici Noctis printed text; G00087 RTR 19951110, LSJ 19980107 and PIB 20150105 address different questions.
Decision: owner 2026-12-13: yes — hand out everything the caps allow; the player chooses only who gains; the excess is lost and the card stays playable.
Resolved: v0.14.67 (referendum-margin.test.ts); docs/referendum-margin-design.md §4.

### 3.678 100678 | Eye of Hazimel — the recorded decision contradicts rulings
Question: Printed: "it inflicts 5 unpreventable environmental damage on the bearer." The owner decided on 2026-12-07 that this bypasses immunity and reduction, on a question that said "no ruling on record". There are rulings, and they say the opposite. Keep the decision, or follow the rulings?
Checked: G00026 "Immune means damage is not inflicted, even if non-preventable or outside combat" [LSJ 20010627, LSJ 20010629, LSJ 20090304-1]; LSJ 20100514 (reducing or being immune works on unpreventable damage, said of Talbot's Chainsaw). Talbot's Chainsaw and Gnaeus Aemilius Augustinus follow the rulings since v0.14.64; only Eye of Hazimel still bypasses them.
Suggested answer (rules-judge Opus, SURE on the rulings): follow the rulings.
Decision: owner 2026-12-13: follow the rulings — immunity and reduction apply to the unpreventable 5. Replaces the decision of 2026-12-07.
Resolved: v0.14.69 (eye-hazimel-audit.test.ts); `bypassLimits` removed; an ally bearer now takes the damage too.

### 3.1240 101240 | Monocle of Clarity — is a menu of questions enough?
Question: Printed: "you can ask any Methuselah a yes-or-no question pertaining to the game." The engine offers a fixed menu of 6 questions (docs/monocle-question-design.md), not any question. Keep the menu, or let a human type a question to a human (an AI answering only the menu)?
Checked: review of the kimi commits 2026-12-13; LSJ 20021122-4, LSJ 20030908, LSJ 20021212. The menu is correct for what it offers, but it is a subset of the card (no-partial-cards rule).
Suggested answer: free text between human seats, menu when an AI asks or answers.
Decision: owner 2026-12-13: yes — free text between human seats; the menu whenever an AI asks or answers.
Resolved: v0.14.70 (monocle-typed-question.test.ts); docs/monocle-question-design.md.

### 3.476 100476 + 100476 siblings | Crypt's Sons — "continue as if unblocked" needs the action card in the ash heap
Question: LSJ 20070808-1 (G00099): the continuation moves the action card from the ash heap back to limbo; "if the action card is not in the ash heap, then the action cannot be continued". Crypt's Sons never checks this. It can only be seen with Reinforcements (101590, removed from the game even if blocked) and Massassi's Honor (101186, takes the cards out of the ash heap); Wamukota (201463) prints the same clause and also meets Swarm (101914, goes onto the acting minion when blocked).
Checked: rules-judge Opus 2026-12-13, SURE (rulebook p. 27: the card is burned AND THEN the block is resolved); it overrules kimi's v0.14.44 verdict. Reinforcements, Massassi's Honor and Wamukota are stubs today, so the condition cannot be tested before they are built.
Decision: do it — no owner decision needed (big: build Reinforcements, Massassi's Honor and Wamukota's ability, then refuse breakBlock when the action card would not be in the ash heap; 3.476 was un-ticked for this)
Resolved: v0.14.71 (library-verify-wave-253.test.ts); Massassi's Honor itself is queued as 3.1186.

### rules — granted actions: once per turn per copy in play (v0.14.75)
Question: Rulebook: "A minion cannot perform each action via the same copy of a card in play (including from the minion's own card text) more than once each turn, even if they unlock." Today each grant enforces it itself through `grantedActionUses`; only part of the `actionOptions` handlers read it.
Checked: wave 256 (Change of Target): the engine already records every use in `announceEntryAction`; the frame now carries `grantKey` (docs/end-action-design.md §4a).
Decision: do it — no owner decision needed (touches every granted action)
Done: one central filter in the engine keyed by minion + copy + action (docs/once-per-turn-actions-design.md), tests/cards/library-verify-wave-257.test.ts.

### 3.1869 101869 + 3.2123 + 8573.102126 | Steely Tenacity and Visit from the Capuchin
Question: Steely Tenacity was a stub (three maneuvers), and nothing let the player choose between its "take this card from your ash heap" and the Capuchin's counter (ANK 20200905).
Decision: do it — no owner decision needed (a new replacement-alternative mechanic plus a full card build)
Done (v0.14.77): built all three modes and the replacement choice (docs/replacement-alternative-design.md), tests/cards/library-verify-wave-259.test.ts.

### 8354.101829 + 7171.100201 + 8220-8229.101654 | Rötschreck is offered in the wrong window
Question: Rötschreck "Can only be played after declaration of a strike, before resolution" [LSJ 19990217] and is effective against a Strike: Dodge / Combat Ends [LSJ 20011005], range rules [ANK 20211102], etc. The engine offers it only in `combat.damageResolution` with a pending aggravated packet (cards.ts `rotschreck`), so it is not offered when the weapon damage will be nullified (Soul Burn / Blood Fury vs Ivory Bow, ANK 20170519) or the strike is dodged. 3.1654 is ticked but its rulings 8220-8229 are open — verify all of them.
Checked: batch v0.14.80; handler read, tasks.md lines. 8354 and 7171 not ticked.
Decision: do it — no owner decision needed (new timing window for a master card plus ten ruling items)
Resolved: v0.14.81 (docs/declared-strike-window-design.md, wave-263)

### 3.1847 + 8371.101847 101847 | Spirit Claws — partial card, ruling group G00112
Question: Printed: "[pro] [COMBAT] Damage from this vampire's hand strikes is aggravated this round. [pro][spi] [COMBAT] Maneuver and as [pro] above. [PRO][SPI] [ACTION] +1 stealth action. Unique. Put this card on this vampire. Damage from this vampire's hand strikes is aggravated." The spec has only two maneuver modes: no aggravation, no action, and [pro] alone wrongly maneuvers. Build all three; the combat modes are playable until strike resolution [RTR 19960112] (`anyWindowBeforeResolution`); [ANK 20180629] no contest between versions.
Checked: batch v0.14.80; raw text vs cards.ts.
Decision: do it — no owner decision needed (two-discipline modes and a permanent from a combat/action card)
Resolved: v0.14.81 (docs/declared-strike-window-design.md, wave-263)

### [sonnet] 7402.100519 Delaying Tactics + Bujo — Bujo clause needs Bujo

Ruling: "Will only retrieve a political action card played from hand; a referendum from a card in play (Rumors of Gehenna, Bujo) is only cancelled, nothing is retrieved."

Decision: do it — no owner decision needed (build the missing mechanic). The Rumors of Gehenna clause is done and tested (`7402.100519` in `tests/cards/library-verify-wave-300.test.ts`). The Bujo clause cannot be exercised: Bujo (3.265, supported.json true) has a spec of only +1 stealth and calls no referendum. Implement Bujo's referendum (with 3.265 / 7227.100265), then add the Bujo case to that test and tick 7402.100519.
Done (v0.14.85): Bujo built beside Charming Lobby (chosen card removed from the game at resolution, +3 votes, no calling vote per 7225); Delaying Tactics on a Bujo referendum retrieves nothing (7227/7402). Tests: library-verify-wave-303.

### [sonnet] The Erciyes Fragments on an ACTION card — burned goes to the wrong place

Decision: do it — engine defect. A political action card played from The Erciyes Fragments (the prey's card) should be removed from the game when it is burned, instead of going to the acting seat's ash heap. Wave-186 covers masters only. Needs a scenario test with a political card and a fix where the action card is burned at resolution.
Done (v0.14.85): `removeCardFromGame` stamped on the action frame from the play frame's `removeAfterPlay`; every action-card burn site routes through `burnActionCard` (incl. the held title-card fail burn via the referendum frame). Tests: library-verify-wave-303 (successful and blocked political actions, hand-played control).

### 8269.101711 Secure Haven — only the Shattering Crescendo clause is left
Ruling: "Choosing is targeting … Actions that choose the vampire cannot be played against him (eg. Propaganda, Spirit Marionette, Shattering Crescendo)". Done and tested (waves 301, 302): the +1 pool for The Rack, Toreador Grand Ball, Piper and Tend the Flock, and the Spirit Marionette and Propaganda choices.
Decision: do it — no owner decision needed (build the card). Shattering Crescendo's spec is wrong (two "prevent" modes, not "inflict 2 unpreventable damage on each of up to two minions"). Build it with its own library item, exclude havened minions from its choice, then tick 8269.
Done (v0.14.85): Shattering Crescendo rebuilt from the printed text (3 modes, discard-a-copy gate 8307, havened minions excluded from the [mel]/[MEL] choice); 8269 ticked. Tests: library-verify-wave-303.

### 3.162 100162 | Biothaumaturgic Experiment — employer without the retainer's Discipline (ruling 7132)
Question: "[tha] Employ an animal retainer from your hand ignoring requirements (pay cost as normal)." May a vampire with no Animalism employ Raven Spy ("[ani] The employer gets +1 intercept. [ANI] As above, but Raven Spy has 2 life.") through it, and at which version?
Checked: rules-judge 2026-12-14 SURE: yes, at the basic version (1 life, +1 intercept), and a non-Ravnos may employ Feral Hound: "If you're not having to meet the requirements, then you use the basic level" [LSJ 20100302-1]. UNSURE only whether a vampire with superior Animalism may take [ANI]; suggested yes [LSJ 20080803]. The code does this (tests/cards/library-verify-wave-301.test.ts, play-from-hand.test.ts). The owner said on 2026-12-14 that a retainer with a Discipline or clan icon needs a vampire who has it — true for every normal play; not yet asked with the words "ignoring requirements" in front of them.
Decision: —

Resolved 2026-12-15 (v0.14.87), no code change: the owner pointed to the card's official rulings (ANK 20180817, LSJ 20100725, LSJ 20100303, LSJ 20080803) - not an explicit owner decision, the owner may still overrule. rules-judge 2026-12-14 SURE: an employer without the Discipline or clan may employ the retainer at the BASIC version [LSJ 20100302-1]; [ANI] with superior Animalism is covered by [LSJ 20080803]. Tested in wave 301 and play-from-hand.

### 3.2223 102226 Haqim's Law: Retribution — rulings 8638-8640 (listed under 3.2220 by a task-list parse artifact)
"Once per action (multiple...)", Mask of a Thousand Faces interaction, and "only by an acting bleeding minion": ticked as not applicable under Form of the Bat; verify them when 3.2223 is done.
Progress v0.14.91 (wave-305): printed clauses + 8638 (once per action per copy) + 8640 (acting bleeding Banu Haqim you control only) verified and break-checked; tests named 8638.102226 / 8640.102226. Still missing: 8639 — "If used by a Banu Haqim and another takes the action over with {Mask of a Thousand Faces}, they cannot use it again" — needs Mask's takeover mechanic (item 3.1179, unticked; its spec currently grants only the superior's +1 stealth, no actor swap). Build Mask takeover, then add the 8639.102226 test (used once, Mask takeover by a second Banu Haqim of the same controller, ability not offered again this action; a second copy's status per 8638 to be settled by that test's reading of ANK 20221102-2), tick 3.2223 and move this entry to hard-cases-resolved.md.
Decision: do it — no owner decision needed (blocked only on the Mask of a Thousand Faces mechanic, item 3.1179)
Resolved: v0.15.02 [kimi] — Mask now performs the full same-action actor takeover with capability and earlier-effect checks, carried modifiers, block continuity and all direct rulings tested in wave 311 (3.1179 + 7915-7926). Haqim's Law 8639 is tested in wave 305: the first copy stays used after takeover and a second copy retains its own use; 3.2223 ticked. Design: docs/action-takeover-design.md.

### 8670.102328 | Hedonism — the LSJ 20021121 test's Psyche! check needs a positive control
Question: none (test gap found in review of v0.15.29). In `tests/cards/library-verify-wave-334.test.ts` ("LSJ 20021121: blocks a second basic Hedonism…", ~l.500–502) the assertion that superior Psyche! is NOT offered while a Hedonism combat is queued may pass for the wrong reason: superior Psyche! is offered in `combat.press` only once an end-of-combat press stands (`src/cards/effects/compile.ts` ~5341–5346), and the test reads Alice's first press decision.
Checked: rules-judge (Opus) 2026-12-20 upheld the verdict itself (SURE; Psyche! 101507 prints "Not usable if there is already a combat queued").
Decision: do it — no owner decision needed (test-only): add the same fixture without the queued combat where superior Psyche! IS offered at that decision; if it is not offered there, move the assertion to the decision where it is. Item stays ticked unless the control fails.
Resolved (v0.15.33): Moved the superior Psyche! assertion in `tests/cards/library-verify-wave-334.test.ts` to `combat.endOfRound` and added the matching positive control (superior Hedonism, no queued combat) where superior Psyche! IS offered; break-checked by removing `(ctx.action?.queuedCombats.length ?? 0) > 0` in `src/cards/effects/compile.ts:6209`. Item 8670.102328 stays ticked.

### 3.2325 102328 | Hedonism — may it be played after another effect has already forced the block attempt to fail?
Question: Hedonism (102328) says: "Only usable by a ready unlocked vampire other than the acting minion if a minion attempts to block. [for] or [pre] That attempt fails and the blocking minion cannot attempt to block this action again..." After another effect has already forced that block attempt to fail (e.g. `Elder Impersonation`), may Hedonism still be played on that same attempt?
Checked: `ba.cancelled` is guarded in `src/cards/effects/compile.ts:8121-8133` (v0.15.29); `ba.forceFail` is not. rules-judge (Opus, 2026-12-20, UNSURE) suggested NO, by analogy with LSJ 20041022 (gqhND6kd2wE).
Decision: owner 2026-12-20: NO — not playable once the attempt's failure is already set. Guard `ba.forceFail` like `ba.cancelled`, test both directions (forced-fail attempt: not offered; ordinary attempt: offered), then tick 3.2325 together with its Path-icon entry once that one is decided.
Resolved (v0.15.33): Added `ba.forceFail` guard in `src/cards/effects/compile.ts:8125` (`interposeOnBlocker`), added positive (ordinary block attempt) and negative (`Elder Impersonation` [OBF] forced-fail attempt) tests in `tests/cards/library-verify-wave-334.test.ts`, and break-checked by removing `|| ba.forceFail`. Item 3.2325 stays unticked under the `V5 Sabbat printed Path icons on library cards` entry until Path-icon play legality is built.

### Paths of Enlightenment — the basic rule (joining a Path, Sabbat-only benefits)
Question: none — official text. VEKN rulebook online, "Paths of Enlightenment" (`docs/rules-reference/vekn/rulebook-online-2026-12-20.html`; Black Chantry "New Sabbat rules, terms and errata", 2025-06-12): only Sabbat vampires can follow one of four Paths (Caine, Cathari, Death and the Soul, Power and the Inner Voice); a vampire follows only one Path, and following a new one replaces the old; "A vampire must be Sabbat to receive the benefits of the above Paths"; a Sabbat vampire that changes sect loses the benefit until it is Sabbat again; "Some vampires have a Path already printed on them"; "During your influence phase, each of your Sabbat vampires not following a Path can burn 1 blood to follow a Sabbat Path"; following a Path does not change clan or clan-card requirements.
Checked (Claude 2026-12-20): `MinionState.path` exists and is read from the printed crypt record (docs/path-cards-design.md); `grep` finds no influence-phase "follow a Path" option and no Sabbat-only gate on Path benefits.
Decision: do it — build (owner 2026-12-20 asked for the Path rules from the official source; a new influence-phase option plus a sect gate on every Path reader): write `docs/paths-of-enlightenment-design.md`, then (1) influence-phase option per own ready-or-torpid? Sabbat vampire with no Path: burn 1 blood, choose one of the four Paths (check whether a torpid vampire may — the text says "each of your Sabbat vampires"); (2) every Path read (`MinionState.path` filters, `requiresPaths`, hunting grounds, Path cards) counts a Path only while the vampire is Sabbat; (3) AI/legal-move coverage, fuzz; (4) tests with negative space (non-Sabbat, already on a Path, 0 blood, opponent's vampire).
Resolved (v0.15.35): Wrote `docs/paths-of-enlightenment-design.md`. Added `SABBAT_PATHS`, `vampirePath(m)`, and `VampireJoinedPath` in `src/engine/state.ts`; routed every gameplay Path reader (`engine.ts`, `derived.ts`, `compile.ts`, `render.ts`) through `vampirePath(m)` while preserving `MinionState.path` across temporary sect changes (`Fall of the Sabbat`, sect overrides); added `followPath` (`inf:path:<minion>:<path>`) in `turn.influence` for controlled (ready or torpid) Sabbat vampires with no Path and ≥1 blood (0 transfers, burns 1 blood, clan unchanged); updated AI heuristic (`src/ai/heuristic.ts`), UI (`src/ui/render.ts`, `narrate.ts`, `rules.ts`), and fuzz (`tests/engine/fuzz.test.ts`). Verified and break-checked in `tests/cards/library-verify-wave-336.test.ts`.

### V5 Sabbat printed Path icons on library cards — 3.2308 102311, 3.2310 102313, 3.2320 102323, 3.2322 102325, 3.2325 102328, 3.2335 102338, 3.2338 102341, 3.2339 102342, 3.2340 102343
Question: Do V5 Sabbat library cards with a printed Path icon require controlling a ready vampire on that Path (Master) / the playing vampire — including the non-acting vampire on `byOtherUnlockedVampire` cards — being on that Path (Minion), and how do Path icons apply to ally/retainer/equipment actions recruited/employed by a vampire? (`Sakura, The Merciless (G6)` 201771 prints: "requiring the Path of Death and the Soul".) Affected batch cards: 3.2308 102311 Burial Site Hunting Ground, 3.2310 102313 Cursed Abattoir, 3.2320 102323 Forward Momentum, 3.2322 102325 Gifts From Hereafter, 3.2325 102328 Hedonism, 3.2335 102338 Seeds of Terror, 3.2338 102341 Subversion, 3.2339 102342 Swift Cover, 3.2340 102343 Terrifying Visage (37 library cards total carry a top-level `path` field in `data/vtes-raw.json`).
Checked: All 9 batch cards' printed text, rulings, and fixes are verified and break-checked in `tests/cards/library-verify-wave-334.test.ts`. `src/cards/effects/cards.ts:56517-56521` exposes `requiresPaths: () => [card.path!]` (queried only by Sakura-style unlock conditions at `compile.ts:20141`, not enforced as a play-legality gate). The local V5 rulebook (`docs/rules-reference/rulebook-fifth-edition.md` / PDF CreationDate 2024-02-27) predates V5 Sabbat, and `vtes-rulings/`/`usenet-krcg/` contain no Path-icon legality ruling. `rules-judge` (labelled Gemini Carbon High but actually ran on Gemini Helium Extra High, 2026-12-20, UNSURE) suggests: YES — enforce like clan icons per rulebook p. 7/8/10, `TOM 19960226`, `LSJ 19990425`, across all 37 Path-icon library cards (Master requires controlling a ready vampire on that Path; Minion requires the playing vampire — including the non-acting vampire on `byOtherUnlockedVampire` cards — on that Path).
Source found 2026-12-20 (Claude): the current VEKN rulebook online (`docs/rules-reference/vekn/rulebook-online-2026-12-20.html`, section "Paths of Enlightenment", from Black Chantry 2025-06-12) defines Paths but does NOT say in words that a Path icon is a play requirement. Its "Requirements for Playing Cards" says the attribute-bar symbols give "the clan, or Discipline (if any) required to play the card". rules-judge (Opus) 2026-12-20: UNSURE, suggests YES (like a clan icon). Owner to decide.
Decision: owner 2026-12-20: YES — a Path icon is a play requirement like a clan icon (minion card: the playing vampire; master card: a ready vampire you control). It is met by the vampire's CURRENT Path, printed or joined during the game (the icon is on the library card, not the vampire): a vampire that joined Cathari may play Cathari cards from then on. Build after the "Paths of Enlightenment — the basic rule" entry (it supplies joining and the Sabbat-only benefit rule; whether a non-Sabbat vampire on a Path meets the requirement follows that rule — rules-judge to confirm while building). Then re-run the 9 cards' tests, add requirement tests (on Path / other Path / no Path / joined Path), tick the 9 items and 3.2325 (with its Hedonism decision).
Resolved (v0.15.35): Enforced printed Path icons across all 37 V5 Sabbat Path-icon library cards (`CardSpec.requiresPath` + `withPrintedPath` + `meetsRequirements` via `vampirePath` for the 32 minion cards; `masterPathRequirements` + `controllerMeetsRequirements` gating `playCard` for the 5 master cards). Re-verified `library-verify-wave-334.test.ts` (41 tests), added full 5-way requirement matrix + all-37-cards + ally/retainer/dual-type tests in `tests/cards/library-verify-wave-336.test.ts` (20 tests), break-checked all four gates, updated 41 pre-existing test fixtures, and ticked all 9 items (`3.2308`, `3.2310`, `3.2320`, `3.2322`, `3.2325`, `3.2335`, `3.2338`, `3.2339`, `3.2340`).

### 3.1103 7853-7857.101103 8434.101931 | Life Boon, Talbot's Chainsaw — ruling-named tests (resolved v0.15.49, wave-347 + victory-points.test.ts renames)

### 4.207 201776 + rulings 9061–9294.201776 — Věnceslava, The Implacable — ruling items are mis-attached (found v0.15.51)
Decision: do it — no owner decision needed (data/tooling defect, not a rules question).
Missing: `npm run rules:lookup -- "Věnceslava"` prints only TWO rulings for the card (ANK 20220808 referendum-ousted; LSJ 20011022 G00027 ability usable in torpor), but tasks.md section 7 holds ~234 ruling items for 201776 (9061–9294) whose text is about unrelated cards (Priscii sub-referendum, hunt bonus, Heidelberg Castle, "overrides:"…). Find which script generated them (probably a group id / name-substring join), regenerate or drop the bogus items, then verify Věnceslava with its two real rulings (and her vote/ability handler).
Resolved v0.15.52: 233 bogus items dropped, Věnceslava verified.

### 3.545 3.645 3.941 + rulings 7446.100571 — Direct Intervention, Enkil Cog, Hourglass of the Mind, Domain of Evernight — remaining items (v0.15.53: Enkil Cog action built, wave-348)
Decision: do it — no owner decision needed (test work).
Missing: **Direct Intervention** — (v0.15.54, wave-349: RTR 20001020 / ANK 20200813-2 action, retainer and ally cancels done with controls; LSJ 20080630 and 20060106 already named in waves 259/254) (v0.15.55, wave-350: ANK 20190104/LSJ 19980212 [Terror Frenzy superior], LSJ 20080630/20011023 [Bum's Rush] named against DI with controls, cancels-condition break-checked; the Piper RTR 20001020 negative is weak — Piper ally play may never reach a cancel window; confirm it is not vacuous) still missing (old list, partly done): ANK 20190104/LSJ 19980212 named against Direct Intervention itself (a canceled card was still played — a same-minion once-per-turn/combat modifier cannot be replayed; use a non-Conditioning check, e.g. Domain of Evernight superior), LSJ 20011023 named against DI, RTR 20001020 'Piper allies cannot be canceled' negative; the card-level break-check of DI's own conditions. **Domain of Evernight** — remaining: [TEM] ANK 20190425/LSJ 19981028 'played after resolution' ordering (item 7446.100571). **Enkil Cog 3.645** — ruling 7500 done (wave-348, break-checked); the card item stays unticked until capacity 10, bleed-succeeded, prey-only and +1 bleed are break-checked. **Hourglass 3.941** — LSJ 20060620 test renamed; the card item still needs its other clauses break-checked.
Note: RTR 20000501 test in victory-points.test.ts — the 'beingOusted' guard in Life Boon claimsVictoryPoint is redundant with the later ousted check (breaking it keeps the test green): no separate reader.
Resolved v0.15.56 (wave-351): Direct Intervention, Enkil Cog, Hourglass, Domain TEM ordering all break-checked and ticked; Piper negative made non-vacuous (wave-350).

### 7097.201048 + 8913-8916.201048 | Nergal (G5) — LSJ 20091021-2 (b) choice at resolution still missing
Question: base ability is BUILT (v0.15.59, docs/nergal-design.md: auto-applied, latch spent at payment, wave-354 tests). Left: ruling (b) — he announced an action he could pay for, then lost blood so only the -1 lets him pay; the player CHOOSES whether to use it (declining leaves the action unpaid and the use unspent, per (c)). Also assert (a)/(c)/(d) with a real cancel/blocked action and an unpayable-even-with-it case.
DONE v0.15.60: general fizzle-on-short-cost (1) and Nergal use not spent on a fizzle (2) are built and tested (wave-355). STILL OPEN: only (3), the use/don't prompt (optional: auto-apply is never worse than declining except it spends the once-per-turn use).
Update 2026-12-22 (batch after v0.15.59, rules-judge opus SURE, RTR 20011007 + LSJ 20091021-2): (1) GENERAL ENGINE GAP, affects every action card: when the acting minion cannot pay the full blood/pool cost at resolution, he pays what he has and the action is SUCCESSFUL but has NO EFFECT (fizzles). applySuccessEffects (engine.ts ~16486) emits the full BloodBurned (reducer clamps to 0) and the card's effects still run (a 2-blood ally recruited for free). Fix: reuse the `grantedEdgeCostUnpaid` pattern (engine.ts ~16650-16694): compare net cost after counters with the actor's blood / seat pool, burn what is there, mark the frame unpaid, skip the card's effects and rush (16455, 17198), keep the action successful; test with a non-Nergal vampire that lost blood mid-action. (2) Nergal: consumeOncePlayCostMods must not spend the use when the action fizzles even with the discount. (3) The use/don't prompt: only when full price unaffordable now, discounted price affordable, full price affordable at announcement (LSJ 20091021-2 'can choose'); if he could ONLY ever pay with it, it is forced, no prompt. Declining => (1) applies. Open: where the fizzled action card goes (burned, per LSJ 20040623 'as appropriate'). Needs a suspension before effects like pendingSuccessChoices.
Decision: rules-judge (opus) SURE — ask the player "use ability / don't" at resolution ONLY in case (b) (full price unaffordable now, discounted price affordable, full price was affordable at announcement); keep auto-apply elsewhere. Do it: prompt at applySuccessEffects (engine.ts ~16505). Also check the latch is not spent when another modifier already made the cost 0.
Resolved v0.15.61: use/decline prompt built (engine-owned choice `onceCostUse`, docs/nergal-design.md "(b)"), wave-356 tests, all conditions break-checked; 7097.201048 and 8913-8916.201048 ticked.

### 3.1848 + 8372.101848 | Spirit Marionette — finish ruling tests
Decision: do it — no owner decision needed (test gaps only; src already handles the loan, must-hunt exception, ousted owner).
Missing: wave-357 covers 8372 (requirement ally), 8373, must-hunt, 8375 (weakly: the bleed is blocked, not canceled — use Deflection/real cancel), but NOT 8374 (LSJ 20021121-2: mandatory bleed performed by a card, e.g. Computer Hacking) and NOT 8376 (LSJ 20030219: after-resolution effects before the return). Name tests by ruling id; break-check the loan conditions.
Resolved: v0.15.63 (wave-358, batch 2026-12-22).

### 3.1591 + 8184.101591 | Reins of Power — Poison Pill ruling
Decision: do it — no owner decision needed (no test names ANK 20180813; gain-then-loss order and Poison Pill take only the loss).
Resolved: v0.15.63 (wave-358, batch 2026-12-22).

### 3.1108 | Lilith's Blessing — break-check only
Decision: do it — no owner decision needed (lilith-blessing.test.ts has positives/negatives; conditions not yet break-checked).
Resolved: v0.15.63 (wave-358, batch 2026-12-22).

### 3.585 + 7456/7457.100585 | Drawing Out the Beast — ruling tests
Decision: do it — no owner decision needed. Missing: RTR 19970630 (press-step damage environmental), LSJ 20010312/20001027 (press-step damage not applied if combat ends early), PIB 20121028 (not against an ally) named tests.
Resolved: v0.15.63 (wave-358, batch 2026-12-22).

### 3.475 + 7361-7363.100475 | Cry Wolf — ruling tests
Decision: do it — no owner decision needed. Missing: LSJ 20100212 (non-werewolf still bound), LSJ 20031014 (unlocked in unlock phase → not burned), ANK/RTR "if blocked" ordering group; stale header comment in cry-wolf.test.ts.
Resolved: v0.15.63 (wave-358, batch 2026-12-22).

### 3.264 + 7224 | Brute Force — ruling test missing (spec matches)
Question: LSJ 20090114 "the melee option can be used with Bundi while Immortal Grapple is in effect"; G00148 (RTR 19960221, RTR 19970630, TOM 19960225) for added damage. Wave-359 batch found the spec matches the text, but tests/cards/bigger-strikes.test.ts cites LSJ 20090114 for Undead Strength, not Brute Force.
Decision: do it — no owner decision needed (a Bundi + Immortal Grapple fixture, plus the G00148 no-damage-stays-no-damage assertion; break-check each bonus)

### 3.273 + 7233 | Burst of Sunlight — ruling tests missing (spec matches)
Question: LSJ 19970801 / ANK 20221212: the damage to the striking minion is environmental and is inflicted regardless of range. Existing tests (aggravated-damage.test.ts:223) cover only the superior 2R + 2 self-damage; no basic 1R case, no ruling-named test, no long-range assertion.
Decision: do it — no owner decision needed (add basic case, range-independence assertion, name both ruling ids; break-check amounts)

### 3.272 | Burnt Offerings — basic mode untested
Question: "[aus] This reacting vampire gets +1 intercept." Only the superior mode is covered (reading-the-outcome.test.ts:153); there is no assertion that the basic mode gives +1 intercept (positive and negative) and the superior's amount/conditions are not break-checked.
Decision: do it — no owner decision needed (add basic +1 intercept test, break-check amount and `ifBleedSucceeded`/`predatorBleedingYou`)
Resolved: v0.15.66 (wave-360, batch 2026-12-22).

### 3.174 + 7138 + 7139 | Blade Clot — spec is only "+1 stealth", none of the printed card
Question: "Requires an anarch. Only usable when this anarch diablerizes a vampire with capacity 7 or more. Put this card in play with 3 clot counters. When an anarch you control inflicts hand or melee weapon damage, you may move a clot counter from this card to the opposing minion. A minion with a clot counter goes to torpor or is burned during his or her unlock phase. If an older vampire rescues the vampire, burn the clot counter." Rulings PIB 20150122 (counters stack; a rescue burns all), LSJ 20080612-3 (controller of a clot-countered vampire in torpor chooses stay or burn; allies cannot go to torpor so they burn).
Checked: cards.ts ~21292 (modifyStealth +1 only; no diablerize gate, no counters, no unlock-phase effect); no test names it (v0.15.65 batch).
Decision: do it — build (needs a diablerize-time play window, clot counters on the card and on minions, unlock-phase trigger; write docs/blade-clot-design.md first)
Resolved: v0.15.67 (wave-361, batch 2026-12-22).

### 3.270 | Burning Touch — spec has +1 bleed in the wrong modes
Question: "[tha] [COMBAT] Strike: 1 damage. This damage cannot be prevented by cards that require Fortitude [for]. [val] [ACTION MODIFIER] If this action is blocked, the blocking minion burns one blood or life before combat begins. Any minion currently attempting to block may now choose not to block. [VAL] [ACTION MODIFIER] Only usable during a bleed action. +1 bleed (limited)."
Checked: cards.ts ~28258: both modes are basic `modifyBleed +1 limited`; the [tha] strike, the [val] blocker burn + decline-to-block, and the "only during a bleed" gate are missing; +1 bleed belongs to [VAL] superior (v0.15.65 batch). Group G00105 rulings (triggered by block) apply to [val].
Decision: do it — build (dual-type card: combat strike not preventable by [for] fortitude cards; action modifier burn-on-block + block withdrawal)
Resolved: v0.15.68 (wave-362, batch 2026-12-22): spec rebuilt (modifierOrCombat; [tha] strike 1 no-[for]-prevent; [val] blockerBurnsBloodOrLife + offerBlockerCancel anyMinion; [VAL] +1 bleed). onlyDuringBleed on the [VAL] mode is redundant to modifyBleed own bleed gate (break-check stayed green).

### 3.240 100240 | Border Skirmish — spec was a stub (resolved v0.15.70)
Built whole: +1 stealth, requires anarch, [D] othersDiscardRandom (every other non-ousted Methuselah, one random card, no replacement draw) and actionUnlockSelf when "endOfTurn". wave-363, 5 tests, count/unlock/requiresSect break-checked.

### 3.274 + 3.251 + 3.259 + 3.282 | Business Pressure rebuilt; Bribes, Bruisers, Call the Wild Hunt test gaps (resolved v0.15.71)
Business Pressure: new effect burnPoolForVotes (every Methuselah burns pool ONE at a time, round-robin, +2/+3 votes each as a per-seat vote source; political action only, not auto-passing). Wild Hunt: engine bug fixed — frenzyShield cancelled earlier frenzy effects for every card; now only Tranquility Shield / Armor of Caine's Fury (cancelPrior), per LSJ 20040210; X animals discarded then hand drawn back up (p. 7, rules-judge opus SURE). wave-364 19 tests; Bruisers test renamed with G00036/LSJ 20090324 and break-checked.

### 3.263 + 7223.100263 | Brutal Influence built whole (resolved v0.15.72)
[pot] actionBleed +1 and announce-time lock of X Orun (+X bleed, lockAttachedForBleed); [POT] +1 stealth and X Orun locked at resolution to move X blood from the bank to a younger Laibon in the uncontrolled region (addUncontrolledBlood.fromLockedX; the action enumerator now honours `sect`). Orun's own bleed-burn now requires a Laibon bearer (ANK 20221208). wave-365, docs/brutal-influence-design.md.

### draw-up audit (replace=false discards) (resolved v0.15.72)
Audited every effect discard with replace=false. Fixed: Border Skirmish, The Admonitions (discard), Path of the Void (unlock discard) now draw back up (p. 7). The Death of My Conscience (3.507) rebuilt: player picks up to four cards, replaced after combat (deferDrawAfterCombat). Correct already: discard-downs, exchanges, Nightmares upon Nightmares, Call the Wild Hunt.

### 3.256 + 3.280 | Brother in Arms, Call the Great Beast built whole (resolved v0.15.73)
Brother in Arms: becomesVampire (cap 2, Salubri antitribu of the actor's sect, basic val, 1 blood forced via bloodFromActorExact, cannot act) and the unlock-phase excess burn with player choice. Call the Great Beast: X counters on the Baali, ritual +1 stealth action, the 11th counter detaches the card (new PermanentDetached), burns the Baali and makes the 9-capacity unique infernal vampire (new token bleed field), three chosen disciplines, rush, prevent 1 each combat. Both unique:true flags removed (not printed). docs/created-vampire-design.md; tests/cards/library-verify-wave-366.test.ts. Mata Hari / Vidal Jarbeaux ruling ids moved to a new Decided entry (requirement impersonation).

### 8891.200955 + 9015.201446 | Mata Hari, Vidal Jarbeaux — requirement impersonation (Decided: build)
Question: both are empty flatCrypt vampires in the pool. Mata Hari: "You and Mata Hari can play cards requiring a sect and/or clan as if she were of that required sect and/or clan." Vidal Jarbeaux: "Camarilla: Vidal can meet the clan, sect, or non-infernal vampire trait (e.g., Black Hand) requirement to play any card. He can meet a given requirement only once each game." Their ANK 20180723 rulings on Call the Great Beast (capacity above 10: burns and the card is put into play; less: card put on her with counters = capacity, cannot add counters later) cannot be exercised until they can PLAY the Baali-only card. Groups G00068-G00073 and the rulings on both cards (LSJ 20070708, LSJ 20071109, LSJ 20050526, LSJ 20050119, LSJ 20101013, ANK 20231221 etc.) define the mechanic: impersonation applies to that card's effects only, not to in-play effects; not for cards not played normally; Vidal once per requirement per game; title requirements by sect.
Checked: v0.15.73 Call the Great Beast is built whole (capacity above 10 transforms; a holder that is not Baali gets no ritual action, tested with a non-Baali holder); no requirement-impersonation mechanism exists in src/engine or src/cards (meetsRequirements reads the minion's own clan/title only).
Decision: do it — build (new mechanic: a vampire meets requirements as another clan/sect/trait; write docs/requirement-impersonation-design.md first). Then tick 8891.200955 and 9015.201446 with tests that play Call the Great Beast with each.
Resolved: v0.15.74 — built (docs/requirement-impersonation-design.md), wave-367 tests.

### 3.7 + 3.150 (+7011.100007) | Abjure, Belonging Grants Protection — test gaps
Question: Abjure: bespoke handler (cards.ts ~43843) overrides a shadowed spec that still says cardType combat; break-check each condition (beforeRange window, unlocked, monster-vs-mortal, conviction only when mortal is not the bearer) and make the spec agree with the Power type. Belonging: the engine reads "ready" as the unlockable (locked) Laibon; confirm vs rulebook, add ruling-less break-checks (magaji title, younger, sect, amount 2).
Checked: card-checker 2026-12-22; tests abjure.test.ts and belonging-grants-protection-audit.test.ts exist, no break-checks run.
Decision: do it — no owner decision needed (test gaps only, left out of this batch for size)
Resolved: v0.15.76 — wave-368 break-checks; Belonging requiresReady/excludeActor redundant to other gates, Abjure spec type shadowed by its handler.

### 3.155 100155 | Bestow Vigor — STUB spec, built whole
Resolved: v0.15.78 — borrowedCombatDiscipline (basic, combat cards only, one missing discipline of a multi-discipline card, never superior/never actually had) + burnAtEndOfOwnNextTurn; [for] vampire / [FOR] ally; wave-370 10 tests, break-checked.

### 3.142 100142 (+7105-7107) | Bauble + the stub-card entry (Baltimore Purge, Barrenness, Bauble, The Becoming, Bestow Vigor) — all built whole
Resolved: v0.15.81 — Bauble built whole (wave-373, docs/paired-equipment-design.md): searchLibraryEquipment.otherMinion (target minion then non-unique equipment, free at basic, tagged pair:<id>), playCardFromHand free/extraTags, permanent.pairedBurn (unlock phase / minion left controlled region / [VIC] any time), cannot act/block/vote statics. Earlier cards of the entry: Becoming v0.15.77, Bestow Vigor v0.15.78, Barrenness v0.15.79, Baltimore Purge v0.15.80.

### 3.179 | Blessed Audience (STUB spec; Black Hand Emissary v0.15.85 DONE;  Blood Clots v0.15.82, Blessing of Chaos v0.15.83, Blessing of the Name + Black Hand Ritual/Blood Feast/Blood Hunt test gaps v0.15.84 DONE)
Question: five supported cards carry stub specs that do not match the printed text (card-checker 2026-12-23): Black Hand Emissary (cards.ts ~27919: no attach, no X extra votes, no Seraph move); Blessed Audience (~27960: no lock of X-1 allies/younger vampires of predator/prey, no [MEL] capacity-for-blood option, bloodCost should be X); Blessing of Chaos (~27983: only put-in-play tag, no combat card restriction, no block restriction, no [DEM] superior mode; LSJ 20080818); Blessing of the Name (~28010: no Salubri antitribu requirement, no one-in-play limit, no put-in-play, no unlock of chosen minions, no +1 intercept/+1 melee damage, no unlock-phase burn+lock); Blood Clots (~28094: wrong effect, must be an attached cannot-gain-blood card, anyone may burn it, [QUI] burns 1 blood; ANK 20221019-2).
Also: Black Hand Ritual needs a named test for the "Do not replace until" release; Blood Feast (~7543) and Blood Hunt (~14521) have no requiresReady although the text says "ready archbishop/prince..." — check the requirement helper implies ready, add assertions; none of the three has ruling-id tests or break-checks yet.
Checked: card-checker report; no rulings for most. Build each whole (docs/<mechanic>-design.md), group by mechanic (attached restriction statics: Chaos/Clots; unlock-phase cycle: Name; vote grant: Emissary).
Decision: do it — no owner decision needed (four whole-card builds, too big for an unattended run). Blood Clots built in v0.15.82 (target otherMinion, statics.cannotGainBlood read in BloodGained, vulnerableTo burn + bearerPenalty.burnBlood for [QUI]; wave-374). Blessing of Chaos built in v0.15.83 (3.182; statics barsOpposingDisciplines / barsDirectedActionDisciplines, scoped table state in canPlayMode, ActionFrame.blockAttemptedBy; docs/blessing-discipline-bar-design.md; wave-375). Blessing of the Name built in v0.15.84 (3.185; picks-before-announcement `chooseOwnMinions.upTo`, seat-level chosenMinions statics chosenMinionsIntercept/chosenMeleeDamage, unlockChosenMinions, permanent.unlockPhaseBurnLockChosen, alsoByLockedMinion for ACTION cards; docs/blessing-of-the-name-design.md; wave-376). Black Hand Ritual/Blood Feast/Blood Hunt tested (wave-376); Black Hand Ritual's burn now ends a seat-counter 'Do not replace until' wait and draws (engine.endDelayedReplacement) — before, only 'as long as in play' was released. DONE v0.15.85: Black Hand Emissary (wave-377, docs/black-hand-emissary-design.md). REMAINING: Blessed Audience ONLY. Rules-judge verdict (opus SURE, logged in rules-judge-verdicts.md): targets + [MEL] capacity gain fixed at ANNOUNCEMENT via prePlayPicks (X-1 picks, ally or vampire younger than actor's capacity+gain, controlled by predator/prey, locked/torpid allowed), action DIRECTED at every Methuselah controlling a chosen minion (targetSeats), play illegal unless >= X-1 legal targets exist, [MEL] extra blood = capacity gained (needs a handler hook for extra blood at play beside xBlood, engine.ts ~22679), modes aus basic / mel basic +1 stealth / MEL superior +1 stealth + gain; offer X>=2 only (X=1 UNSURE, locks nobody). OLD NOTE (superseded): (attach to a ready Black Hand vampire, X extra votes where X = ready Black Hand vampires you control, Seraph move action) and Blessed Audience (X blood at play, lock X-1 allies/younger vampires of predator and/or prey [aus]/[mel] +1 stealth, [MEL] capacity-for-blood option, bloodCost X) — reuse variableBloodX + a new lock-chosen-minions effect. Note: the Chaos tasks.md id was 3.182 (not 3.179).

Resolved v0.15.86: Blessed Audience built whole (wave-378, docs/blessed-audience-design.md); all five stub cards of this entry are done.

### 3.204 100204 | Blood of Sandman — stub spec (only +1 stealth and a generic attach)
Question: Printed: "[tha] +1 stealth action. Ⓓ Burn an ally. [THA] +6 stealth action. Ⓓ Put this card on a ready locked younger vampire. Reaction cards the attached vampire plays while locked are canceled as they are played (their cost must be paid still). Burn this card if the attached vampire is in torpor." Spec (cards.ts ~28182) has only actionStealth 1 + putInPlayOnTarget anyMinion.
Checked: card-checker 2026-12-23. Missing: [tha] burn-an-ally Ⓓ, [THA] +6 stealth, ready-locked-younger-vampire target, reaction-cancel static (cost still paid), torpor burn; rulings G00078 (target unlocked at resolution -> fizzles) and G00155 need named tests. No tests exist.
Decision: do it — no owner decision needed (stub card: build whole)

### 3.213 100213 | Blood Tempering — stub spec
Question: Printed: "+1 stealth action. [for][qui] Put this card on an equipment. This melee weapon inflicts +1 damage each strike. If this equipment prevents damage in combat, it can prevent 1 additional point. An equipment can have only one Blood Tempering. [FOR][QUI] As above, and unlock this vampire." Spec (cards.ts ~28251) is prevent+stealth in both modes, no attach.
Checked: card-checker 2026-12-23. Missing: attach to equipment, +1 strike damage (G00148: no effect on a strike dealing no damage; inherits base damage properties), +1 prevention, one per equipment, [FOR][QUI] unlock. No tests.
Decision: do it — no owner decision needed (stub card: build whole)

Resolved v0.15.87: Blood of Sandman built whole (wave-379, docs/blood-of-sandman-design.md: actionBurnAlly, requireLockedTarget fizzle [G00078], cancelsBearerReactionsWhileLocked [G00155]) and Blood Tempering built whole (wave-380, docs/blood-tempering-design.md: putInPlayOnTarget.target equipment, onCard:<id> tag, +1 melee strike damage, +1 prevention, burns/moves with the equipment). Engine defect fixed on the way: burnOnTorpor on an attached card burned the VAMPIRE instead of the card (Repulsion, Elemental Stoicism).

### 3.293 + 3.295 + 3.296 | Car Bomb, Cardinal Sin: Failure of Mission, Cardinal Sin: Insubordination — stub specs (stub-card entry)
Found by the section 3 audit (batch 2026-12-23). All three specs hold only a `modifyIntercept` effect that none of them prints, are listed as supported (config/supported.json) and have no test (tests/cards/fixtures/library-coverage-debt.json).
- Car Bomb (100293): "Requires a ready anarch. Only usable as the action is announced. Lock this reacting minion. If the acting minion has a vehicle, the action fails, the vehicle is burned, and the acting minion takes 2 damage (not preventable). Otherwise, the action gets -1 stealth." Rulings: PIB 20150820; groups G00147 and G00157 (fail an action).
- Failure of Mission (100295): block-timing condition, attach to the blocked vampire (you still control it), Sabbat vampires of other Methuselahs may enter combat with it as a Ⓓ action, any Sabbat vampire may burn it as a Ⓓ action. Group G00138 (LSJ 20080604).
- Insubordination (100296): usable after a combat with a non-titled Sabbat vampire, opposing vampire ready, usable by a locked vampire, opposing vampire goes to torpor.
Decision: do it — build whole, no owner decision needed (three reaction/post-combat mechanics the engine may lack). Write docs/<mechanic>-design.md first, test every clause and ruling id with break-checks.
Resolved v0.15.88: Car Bomb (carBomb effect), Insubordination (afterResolutionByCombatant + opposingToTorpor, ActionFrame.combatsEnded), Failure of Mission (attachToBlockedActor in the first combat window, rushedBy.sect, vulnerableTo othersOnly; rules-judge opus SURE). docs/cardinal-sins-car-bomb-design.md.

### 3.300 100300 | Carrion Coffin — stub card, no tests
Resolved v0.15.90: rebuilt whole — [pro] put on the acting vampire (no stealth), [PRO] +1 stealth, `vulnerableTo` any vampire (Ⓓ burn), new `unlockForBloodAtTurnEnd` + `onTurnEnding` hook (optional end-of-any-turn unlock for 1 blood, bearer's controller, locked+ready+blood). docs/carrion-coffin-design.md; wave-382 9 tests, all conditions break-checked. Also: Carlton Van Wyk ANK 20180517 / LSJ 20020429 tests named; Bloodlust/Can't Take krcgIds verified correct.

### 3.321 100321 | Chameleon's Colors — stub spec (half of the Chain of Command entry)
Resolved v0.15.93: rebuilt whole — [ani] maneuver; [spi] press OR maneuver with an optional press (two variants); [SPI] long range only, strike combat ends (no unlock), afterCombatEnds continueAction with `excludeBleed` (G00099). wave-383, 9 tests, every condition break-checked.

### Audit notes (Can't Take it with You, Bloodlust, Camarilla Threat, Camaraderie)
Resolved v0.15.93: all four break-checked. Fixed tests that passed for the wrong reason: Camaraderie's bystander test (Carol held no card — now holds one and a qualified Blood Brother), Bloodlust's in-play fixture (hand-written statics hid burnAtEndOfTurn/chosenPressPerCombat — now a real-play test), Bloodlust +1 stealth (both modes) pinned, Can't Take it with You (decoy permanents, gain-before-burn order, failed referendum), Camarilla Threat (enters play only on a pass, any vampire may call the +1 stealth burn, burn passes/fails).

### 3.316 100316 | Chain of Command — stub spec, built whole
Resolved v0.15.94: [dom]/[DOM] put X (X+1) younger uncontrolled vampires in play with 1 bank blood + counters; picks before announcement (distinct vampires, none already in play); commanded group must bleed (mandatory-bleed generator), moves to the bottom of the crypt when one bleeds successfully or none can bleed (LSJ 20040518-2); burned members not returned (LSJ 20040616); no second copy (LSJ 20040722). docs/chain-of-command-design.md; wave-384, 20 tests, every condition break-checked.

### 3.333 100333 | Charismatic Aura — the once-per-round limit covers BASIC plays only
Question: "A vampire can play only one Charismatic Aura at basic each round." The spec carries `combatLimit: "round"` on the whole card (cards.ts ~19976), so a basic play also blocks the superior "Strike: combat ends" in the same round.
Checked: rules-judge (opus) 2026-12-23 SURE: the limit covers basic plays only; basic then superior in a round is legal, basic then basic is not (a cancelled basic still counts, ANK 20200525-2). Fix: add a basic-level token (`oncePerRoundAtBasic`, beside `oncePerRoundAtSuperior`, spec.ts ~4260, compile.ts modeCombatLimit ~17029 and the gate ~5767-5775), put it on the basic mode, drop card-wide `combatLimit`; test basic→superior offered, basic→basic not; break-check. Logged in rules-judge-verdicts.md.
Decision: do it — rules-judge (opus) SURE: basic plays only (small engine change, no room left in this batch).
Resolved v0.15.96: oncePerRoundAtBasic token on the basic mode, card-wide combatLimit dropped; wave-386 4 tests (basic->basic barred with a second cancellable grapple, basic->superior offered), both break-checked.

### 3.340 100340 | Children of Stone — STUB spec, rebuilt whole
Resolved v0.15.98: [tha] = `playFromHand` equipment with new `reduceCost` (announced from hand, equip action via variant-keyed `equipActionVariants`); [vis]/[VIS] = new `searchHandOrLibraryPlay` choice at resolution (hand + library, find nothing, shuffle, gargoyle creature retainers, requirements/cost as normal, [VIS] −1); +2 stealth on all; `docs/children-of-stone-design.md`; wave-388 13 tests, all printed conditions break-checked.

### 3.341 100341 | Chill of Oblivion — stub: [NEC] superior mode missing, no tests
Question: Printed: "+1 stealth action. [nec] Put this card on a ready vampire. The attached vampire can burn this card in combat to treat aggravated damage as normal damage until the end of combat. A vampire can have only one Chill of Oblivion. [NEC] As above, and this acting vampire unlocks during your next discard phase." Spec (cards.ts ~28754) has only the basic nec mode, so the [NEC] superior mode ("unlocks during your next discard phase") is absent; putInPlayOnSelf puts it on the actor (printed: on a ready vampire — check target), one-per-vampire limit and burn-in-combat untested. No tests at all.
Checked: card-checker 2026-12-23; no direct rulings.
Decision: do it — no owner decision needed (build superior mode with deferred unlock at next discard phase, check "put on a ready vampire" target, add scenario test with negatives)
Resolved v0.16.01: rules-judge (opus) SURE — LSJ 20040126: target is any ready vampire chosen at announcement, directed iff another Methuselah's; superior unlock is the ACTOR's and independent of the card. Built (burnInCombatForNormal static, directedIfOther); tests/cards/library-verify-wave-390.test.ts.

### 3.343 100343 | Chiram's Hold — stub: only a maneuver effect
Question: Printed: "Requires a ready vampire in combat with an acting minion. Only usable before range is determined. Give this card to the controller of the acting minion and move a combat card from that Methuselah's ash heap to this card. The chosen combat card costs that Methuselah's vampires an additional blood. That Methuselah may burn this card by discarding a copy of the chosen combat card during his or her discard phase. A Methuselah can have only 1 Chiram's Hold." Spec (cards.ts ~22246) is a bare maneuver; none of the transfer, ash-heap card move, extra blood cost, burn clause or one-per-Methuselah limit exists. Ruling LSJ 20021128 (G00028: if it leaves play, the card on it is burned). No tests.
Checked: card-checker 2026-12-23.
Decision: do it — no owner decision needed (new mechanic: card given to another Methuselah holding a moved ash-heap card, per-card extra-cost; write docs/chiram-hold-design.md then build)
Resolved v0.16.02: bespoke overlay chiramsHold (given to the acting minion's controller, chosen combat card stored face up, +1 blood playCostMod for that card name, discard-phase burn by discarding a copy, one per Methuselah); docs/chiram-hold-design.md; wave-391 16 tests, all conditions break-checked (the opposing-side check was redundant with the controller check and removed).

### Audit leftovers (Carlton, Childling Muse) — resolved v0.16.05
Childling Muse clauses pinned (wave-394); Carlton break-checked, discard-phase burn made free (rules-judge opus SURE).

### Audit leftovers: Clan Loyalty 3.354, Cleansing Ritual 3.357 (v0.16.06)
Resolved: wave-395 tests named by ruling id (ANK 20180321; LSJ 20011204-3 / PIB 20130704), conditions break-checked.

### 3.346 100346 Chronicle of the Lost Tribe — rebuilt whole (v0.16.07)
+1 stealth, put in play on success, +1 hand size, steal by vampire capacity >4. wave-396 7 tests, break-checked.

- 3.359 Clio's Kiss — rebuilt whole in v0.16.08 (three modes, docs/clios-kiss-design.md, wave-397 14 tests).

- 3.352 Claiming the Body (~l.22299): handler is just +1 stealth. Missing: requires ready unlocked Blood Brother of the same circle as the blocked one, before block resolution; [san] lock blocker + end action; [SAN] also unlock acting Blood Brother. Rulings LSJ 20020609, RTR 20180719, ANK 20200207. — RESOLVED v0.16.09 (wave-398, docs/claiming-the-body-design.md)

- 3.355 Clandestine Contract — rebuilt whole in v0.16.10 (requires Assamite cap 5+, enter combat + put on target, chosen actor, granted +1 stealth rush; docs/clandestine-contract-design.md, wave-399 11 tests).

### Clan Impersonation (3.353) — clan-inappropriate title not modelled
Decision: do it — no owner decision needed (engine build). RTR 20201130 + LSJ 20060904: if the vampire changes clan to one inappropriate for his title (e.g. justicar/inner circle keyed by clan, derived.ts ~l.1819), he loses the title benefit until the clan is appropriate again and immediately yields the title if contested / receives a new one. The engine only models dormantTitle by SECT. Build clan-based dormancy, then add the test (wave-395 has the other rulings: RTR 20201130 sect, ANK 20200415, LSJ 20021209; LSJ 20030511 slave status not modelled — confirm no slave field) and break-check actionStealth/attachSelf, then tick 3.353.
Resolved v0.16.11: clan-keyed title dormancy (justicar/Inner Circle, titleClan, syncClanTitles in engine.ts); wave-395 +5 tests.

- (v0.16.13) 3.384 Command the Legion — rebuilt whole (lockChosenEnemyMinions anyMinions/oneOlder, undirected, no stealth); docs/command-the-legion-design.md, wave-400.

### 3.363 100363 | Clockwerx — rebuilt whole (v0.16.14)
moveCircleEquipment: [san] before range / [SAN] any combat window, one option per equipment on a ready same-circle Blood Brother (G00003 LSJ 20020609); docs/clockwerx-design.md; wave-401.

### 3.365 100365 | Clotho's Gift — rebuilt whole (v0.16.15)
[obf] actionDrawCrypt (legal from empty crypt, G00160), [tem] +2 blood to younger uncontrolled, [TEM] attach locked + lockCardToUnlockBearer burnBlood 1 (bearer unlocks, as Rutor's Hand); docs/clothos-gift-design.md; wave-402.

### 3.369 100369 | Coagulated Entity — rebuilt whole (v0.16.17)
choose-X same-circle picker, tribute blood before combat (cancel if a chosen cannot pay), +X strength/+X capacity during the action, [SAN] prevent up to X; docs/coagulated-entity-design.md, wave-403.

### 3.396 Condemn the Sins of the Father, 3.387 Community Justice — rebuilt whole (v0.16.19)
lockYoungerOfClan (clan fixed at announcement, directed at other controllers, [QUI] burns 1 blood); burnRecentDiablerist now a real Ⓓ target rider with per-victim-clan diablerie stamps (diablerieClanTurns). Tests: wave-405.

### 3.395 100395 | Concordance — rebuilt whole (v0.16.21)
[ser] capped bleed; [dai] infernal attach (+1 strength, -1 stealth, aggravated as normal); [DAI] flight + influence-phase unlock for 1 blood (new static influenceUnlockForBlood). docs/concordance-design.md, wave-407.

### 3.406 100406 | Confusion of the Eye — rebuilt whole (v0.16.23)
[obf] younger/ally bleed -1; [OBF] acting vampire abstains, titled-requiring referendum fails (docs/confusion-of-the-eye-design.md, wave-409).

### Cathedral 3.385 100385 — rebuild: variable blood amount and blood+equipment on one lock (rules-judge opus SURE 2026-12-23)
Decision: do it — rules-judge (opus) SURE: one lock moves 1..all of the giver's blood (not a fixed 1) and may do blood AND equipment together ("and/or"); the carryTransfer spec (`blood: 1`, compile.ts ~30002-30036 offers only a fixed amount; ~31128-31149 each half locks the card and shuts the other) must change: amount as a parameter 1..giver blood, combined option or follow-up without a second lock. Spawning Pool / Blood Trade stay fixed 1. Update docs/blood-and-gear-design.md §2 (it reads "and/or" backwards). Also check Heidelberg Castle's ruling ANK 20170804 (excess to blood bank). Open side question (not blocking): may one lock move several equipment cards? Suggested yes.
Resolved: v0.16.25 — anyBlood + bothOnOneLock, wave blood-and-gear tests.

### Conquer the Beast 3.408 100408 — counters, resets, press step, equipment bar
Resolved: v0.16.26 — cf.conquerTheBeast read at the press step (mandatory = willContinue, [ANI] = optional continue credit), reset to 3 on any card played, equipment barred; wave-411 5 tests, reset/mandatory conditions break-checked.

### Consecration Rites 3.413 100413 — title requirement, attach to a location, burn to fail
Resolved: v0.16.27 — requiresTitle archbishop/priscus/cardinal/regent, putInPlayOnTarget target "location" (onCard tag, fizzles if location gone or not yours), consecrationRites overlay burns to fail a directed action (not during/after a block); wave-412 13 tests, conditions break-checked; docs/consecration-rites-design.md.

### 3.418 Contagion (stub) — resolved v0.16.28
Rebuilt whole: card-level requiresInfernal, [dai]/[DAI] attachSelf, othersUnlockBurnPool unlock sweep, corruptionStrike granted strike (corrupt, once each combat, dodgeable, steal at capacity/cost ending combat); docs/contagion-design.md; wave-413 20 tests.

### 3.423 Coordinate Attacks (stub) — resolved v0.16.37
Rebuilt whole: outside-Blood-Brother play (same circle as a controlled combatant, foe ready, combat about to end, premature end allowed), after-combat rider locks the player and queues a follow-up combat with first-round riders (opposing cannot play strike cards; [SAN] optional maneuver); dropped if the combat continues. docs/coordinate-attacks-design.md, wave-420 (19 tests, all conditions break-checked).

### 3.432 100432 | Coterie Tactics — resolved v0.16.38
Rebuilt whole: jointBlockAttempt effect (partner picked before play, same sect/ready/unlocked/able to attempt), summed intercept via ActionFrame.jointBlock read by blockWouldSucceed, both lock on success then the controller picks the blocker (coterieBlocker choice), also usable by a vampire already attempting. wave-421, 16 tests, conditions break-checked.

### 3.417 100417 | Consume the Dead — DONE v0.16.39 (wave-422, docs/consume-the-dead-design.md)
Action modes (wraith ally combat / wraith retainer burn), reaction frame (minion, bearer's retainers, lone retainer), burn option read ready-only per ANK 20240610.

### 3.608 Echo of Harmonies — DONE v0.16.49 (wave-430): vampire-held store (MinionState.stored), afterReferendumResolved + retainCallingCard.

### 3.493 Dark Influences — DONE v0.16.52 (wave-432): ruling-named tests (G00058 ids), Dodge held-replacement release, limited-bleed limit, stored-card cancel; 3 conditions break-checked.

### 3.621 Elder Michaelis's Hold — DONE v0.16.93 (wave-472): reaction twin of Chiram's Hold (overlay elderMichaelisHold); engine fix G00136 (locked attempting blocker fails the block, not a bar); Starshell wave-81 test corrected to the ruling.

### DONE v0.17.06 (wave-483) — Stubs found by the 2026-12-24 (16:30) section 3 batch (3.733 3.735 3.746) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds). Raw text:
- 3.733 Fire Dance — STUB (cards.ts ~30533: requiresTitle + +1 stealth only). "Requires a ready archbishop, priscus, cardinal or regent. +1 stealth action. Put this card on a Sabbat vampire. Once each combat, the vampire with this card may treat 1 aggravated damage inflicted on him or her as normal damage. A vampire may have only one Fire Dance." Ruling RTR 19970425 (target chosen at announcement). No tests.
- 3.735 Fire on the Mountain — STUB (cards.ts ~36611: requirement + +1 stealth only). "+1 stealth action. Requires a ready Laibon. Ⓓ Diablerize a locked vampire in torpor. In the resulting blood hunt referendum, this vampire gets 2 additional votes." Rulings ANK 20210124, LSJ 20070411, LSJ 20090514 (G00078 locked target fizzles if unlocked; G00080 torpor target fizzles). No fizzle tests.
- 3.746 Fleecing the Gaje — STUB/WRONG (cards.ts ~30559: unprinted +1 stealth, no move effect). "Ⓓ Move a retainer, an equipment or 1 blood from a younger vampire controlled by another Methuselah to this Ravnos." Raw clans: Ravnos. No tests.
- Triaged MATCHES PRINT but not yet ticked (no break-check done): 3.731 The Final Nights, 3.734 Fire in the Blood, 3.738 Fists of Death, 3.748 Flesh Bond, 3.753 Focus the Blood, 3.736 Firebrand (torpor-burn now tested, wave-481; still needs referendum-success attach test and G00158 applicability: no terms, likely N/A).

- Rebuilt in v0.17.06: Fire Dance (attachSelf + oneAggravatedAsNormalPerCombat), Fire on the Mountain (actionDiablerize lockedOnly), Fleecing the Gaje (new actionMoveFromYounger). Still unticked from the triaged list: 3.731, 3.734, 3.736, 3.738, 3.748, 3.753.

- 3.757 Follow the Blood — DONE v0.17.10 (wave-487, docs/follow-the-blood-design.md; new usable afterResolutionByOtherSeat, effect followTheBlood, RushRiders.opposingManeuverOrPress). Was:
- 3.757 Follow the Blood [rules-judge v0.17.09 SURE: the ACTING hunter is the acting side of the new combat, reactor opposing (Fast Reaction precedent); one optional maneuver-or-press credit (single credit, player picks when used); reaction by a ready unlocked Black Hand vampire of another Methuselah; only after a SUCCESSFUL (unblocked / continued-as-unblocked) hunt, after resolution.]
- 3.757 Follow the Blood — STUB (cards.ts ~23449: +1 intercept and a press). "Requires a Black Hand vampire. Only usable when a hunt action is successful, after resolution. Lock this Black Hand vampire. He or she enters combat with the acting vampire. This reacting vampire gets an optional maneuver or press in that combat." Group G00006 (played after resolution).

- 3.730 Final Loosening — DONE v0.17.18 (wave-493: new effects replaceActorBloodGain (ActionFrame.bloodGainSwap, intercepted in the engine event path) and failActionDamageActingAlly; [dem] +4 votes, blood hunt barred by the engine (p. 35)). Was: 3.730 Final Loosening — STUB (cards.ts ~23331: all three modes are modifyIntercept +1). Print: "Requires an Anarch. [aus] only if the acting vampire would gain 1+ blood: instead the acting vampire and this reacting Anarch each gain 1. [dem] only during polling step of a political action: +4 votes. [for] only if an ally is acting: action fails, ally takes 1 environmental damage, lock this Anarch." Groups G00086, G00156, G00157. Build whole.

### 3.770 100770 | Form of Corruption — STUB (found by the 2026-12-24 18:30 batch, v0.17.11)
Decision: do it — no owner decision needed (needs a counter mechanic on a seat permanent; spec is only +1 stealth + putInPlayOnSuccess, text prints no stealth). Text: "[ser] Put this card in play. If your prey gets the Edge anew, you can add 1 counter to this card. If the number of counters on this card equals or exceeds the amount of blood on a vampire controlled by your prey during your master phase, you can burn this card to steal that vampire. A Methuselah can have only one Form of Corruption. [SER] As above, and your prey burns 1 pool after you burn this card." Missing: unprinted +1 stealth (remove), Edge-anew trigger counter, master-phase steal-by-burn (counters >= blood), [SER] mode with prey pool burn, one-per-Methuselah. No rulings.
Resolved v0.17.26 (wave-504): onePerMethuselah, [SER] mode, bespoke formOfCorruption (Edge counters, master-phase steal); unprinted +1 stealth removed.

### 3.910 100910 | Hell-for-Leather [obt] — when may it be played?
Question: "[obt] Only usable if this Anarch is ready and the opposing minion is not. The opposing minion's controller burns 2 pool." Hell-for-Leather is a combat card; in which combat window may the [obt] mode be played (the opposing minion has to have left the ready region first)?
Checked: rules-judge (opus) 2026-12-27: all three modes are BASIC; one per Discipline per combat, table-wide (SURE). [obt] timing UNSURE; suggested answer: End of Round only, both readiness conditions checked at play. Built that way (v0.17.41: `onlyIfOpposingNotReady`, window combat.endOfRound); tests tests/cards/library-verify-wave-517.test.ts (Hell-for-Leather block, break-checked). To close: confirm the window, then tick 3.910 and ruling line 7697.100910.
Decision: owner 2026-12-27 — YES, [obt] is played at the End of Round only (the build stands). 3.910 and 7697.100910 ticked (v0.17.44).

### 3.825 Gift of Bellona — DONE v0.17.94 (wave-525, docs/gift-of-bellona-design.md)
- 3.825 Gift of Bellona — still STUB (see the entry below): needs a weapon-equip-success window, hand size carried into the block combat, and for [VAL] a pre-combat equip from a blocked action with a first-round weapon ban (G00131 x5).
- Note on 3.825 Gift of Bellona (v0.17.90 batch, not built): [aus] can use `addActionCombatHandBonus` (engine, no card calls it yet; needs an only-if-blocked gate); [val] needs a post-equip window for any weapon equip (hand or `af.equipMove`, ANK 20170326); [VAL] needs a new block-success-before-combat card window plus a first-round weapon ban.
- 3.825 Gift of Bellona — STUB (cards.ts ~30847: +1 stealth in [val] and [aus]; none printed). Text: [aus] hand size +1 in the resulting combat if blocked; [val] only when a weapon-equip action succeeds, unlock the acting vampire; [VAL] when an equip-from-hand is blocked, equip before combat anyway (pay cost), weapon unusable in round 1. Rulings ANK 20170326, LSJ 20100725, LSJ 20100303, ANK 20180817, LSJ 20080815, LSJ 20090115-1, ANK 20170309, ANK 20201229, ANK 20230824, RTR 20070707.

### 6659.200616 | Ian Forestal — printed ability is not implemented
Decision: do it — no owner decision needed (a new "as though basic level" requirement mechanism touching every card requirement).
Resolved v0.17.96: built (docs/play-as-though-design.md, tests/cards/library-verify-wave-527.test.ts).

### 4.x 6234.200204 | Blackhorse Tanner (G3) — draw replacement ability not implemented
Text: "Sabbat. Black Hand: Once each turn, when you draw a card from your library, you may place that card on the bottom of your library and draw a new card."
Resolved v0.17.98 (wave-529, docs/redraw-once-design.md).

### 3.1096 101096 | Lessons in the Steel — stub, rebuild whole (found v0.18.03)
Decision: do it — no owner decision needed (needs a new combat window for the minion that was damaged).
Resolved v0.18.05 (wave-535, docs/damage-taken-window-design.md).

### 8651.102244 + 8652.102244 | The Shard, London — discount only offered at two windows
Decision: do it — no owner decision needed.
Resolved v0.18.08 (tests/cards/the-shard-london.test.ts, docs/play-cost-design.md §4; also: allies no longer pay a printed blood cost unless playing as a vampire [LSJ 20050216] [ANK 20190701]).

### 3.969 100969 | Inceptor — the play-the-stored-copies clause was missing
Decision: do it — no owner decision needed.
Resolved v0.18.08 (wave-538, docs/play-as-though-design.md).

### 3.1046 101046 | Khazar's Diary (Endless Night) — was a stub
Decision: do it — no owner decision needed.
Resolved v0.18.09 (wave-539, docs/khazars-diary-design.md; 7807/7808 ticked).

<!-- Decided queue cleared 2026-12-30: all entries done (v0.16.33-v0.17.95) -->

### Found by the 2026-12-25 (07:40) section 3 batch (3.825, 3.892-3.927) — rebuild / finish each whole
Decision: do it — no owner decision needed (specs print less than the card; separate builds).
- 3.892 Hatchling — DONE v0.17.92 (wave-523, 7679.100892 ticked).
- 3.893 Haunt — DONE v0.17.57 (wave-520).
- 3.894 The Haunting — DONE v0.17.90 (wave-521).
- 3.896 Haven Hunting — DONE v0.17.90 (wave-522).
- 3.910 Hell-for-Leather — DONE v0.17.41, decided v0.17.44 (owner). Was: PARTIAL: [obt] is a plain maneuver (print: ready anarch, opposing not ready, controller burns 2 pool); [cel]/[obt] are basic in the raw text, spec marks them superior; one per Discipline per combat.
- 3.916 Hidden Lurker — BUILT v0.17.57, moved to Waiting (acting side of the new combat).
- 3.917 Hidden Pathways — DONE v0.17.57 (wave-520).
- 3.924 High Aye (+ 7714.100924) — DONE v0.17.57 (wave-519).
- 3.927 High Orun — DONE v0.17.57 (wave-519).

### Stubs found by the 2026-12-25 (03:00) section 3 batch (3.874 3.878 3.899) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card). 3.820 Ghouled (entry below) re-confirmed STUB.
- 3.874 Guruhi Kholo — DONE v0.17.33 (wave-512; shared laibonKholoHandler, also 3.1011 Ishtarri Kholo and 3.1332 Osebo Kholo). Was: STUB (only +1 intercept). "Only usable during a referendum. Usable by a locked vampire. Title. Put this card on this Laibon Guruhi to represent the unique Laibon title of Guruhi Kholo (worth 2 votes). Not usable if there are any older ready untitled Laibon Guruhi. Whenever this vampire is not a ready Laibon Guruhi or there is an older ready untitled Laibon Guruhi, move this card to (one of) the oldest ready untitled Laibon Guruhi (if any)." Ruling G00022.
- 3.878 Hall of Hades' Court — DONE v0.17.33 (wave-512, docs/hall-of-hades-design.md). Was: STUB (both modes +1 intercept). "Only usable during the polling step. [dom] requires capacity 5+, this vampire gets +2 votes. [tem] cancel a reaction card as it is played by a younger vampire without [tem], cost not paid. [TEM] Multiplier, ready unlocked vampire other than the acting one: the acting vampire's votes are doubled when tallying; one multiplier per vampire per action." Cost 1 blood. Rulings G00022, G00058, G00062, G00086.
- 3.899 Hay Ride — still STUB; moved to Waiting (one point open).

### Stubs found by the 2026-12-25 (00:30) section 3 batch (3.849 3.851 3.854 3.861) — rebuild / finish each
Decision: do it — no owner decision needed (specs print far less than the card, or ruling tests are many).
- 3.849 The Grandest Trick — DONE v0.17.95 (wave-526). Was: STUB (only modifyStealth 1). "Only usable when an action is announced. Vampires cannot block this minion. This acting vampire is treated as a mortal ally for the duration of the action (cannot spend or burn blood, cannot use Disciplines, will burn if reduced to 0 life, etc.). This vampire's blood represents his or her life. Only usable on an action that doesn't cost blood or require a vampire, clan or Discipline." Cost 2 blood, Kiasyd. Rulings LSJ 20011214-1, LSJ 20070301, LSJ 20100527, G00052.
- 3.851 Grasp the Ghostly — DONE v0.17.33 (wave-513, docs/grasp-the-ghostly-design.md). Was: STUB (only +1 stealth, unprinted unique). "+1 stealth action. [nec] Move a non-unique non-location equipment card from another Methuselah's ash heap to this minion and put 3 pathos counters on that equipment. During your unlock phase, burn 1 pathos counter; remove the equipment from the game if it has none. [NEC] As above, but the equipment can be unique." Rulings LSJ 20060209, G00110, G00122.
- 3.854 Greater Curse — DONE v0.17.31 (wave-510). Was: STUB (both modes +1 stealth). "+1 stealth action. [dai] Ⓓ Bleed and gain 1 pool. [mal] Ⓓ Put this card on an ally or a younger vampire. Bleed actions and combat cards cost this minion an additional blood or life. A minion can have only one Greater Curse. [MAL] As [mal], but the vampire need not be younger." Cost 1 blood. G00086.
- 3.861 Groundfighting (100861) — DONE v0.17.31 (wave-509; Shape Mastery 3.1754 built with it, Thoughts Betrayed now classified as a strike bar). Was: spec looks right; only one strike-choice test (cancel-in-combat.test.ts). Missing named tests: LSJ 20050221 x5, LSJ 20050224-2 (Thoughts Betrayed / Shape Mastery), G00058/G00065/G00097/G00155, maneuver/press modes, anarch gate, do-not-replace.
- 3.815 Gestalt — DONE v0.17.30 (wave-508). 3.789 Free Fight stays queued (skipped again: combatant swap needs its own batch).

### Stubs found by the 2026-12-24 (night) section 3 triage (3.826 3.828 3.840 3.846) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; each is a separate build).
- 3.826 Gift of Experience — DONE v0.17.34 (wave-514, docs/gift-of-experience-design.md).
- 3.828 Gift of Sleep — DONE v0.17.29 (wave-507: endAction.beforeCombatWithAlly, modifier/reaction/superior modes). Was: WRONG (cards.ts ~30862: both modes have modifyStealth 1 + endAction; no [OBE] superior). Print: [obf] action modifier +1 stealth; [obe] action modifier/reaction: only when this vampire is about to enter combat with an ally, lock that ally and end the action (not locking a blocker); [OBE] +1 stealth. Rulings RTR 20180719, ANK 20200207 (action ends unsuccessfully at once, nothing more playable), G00086, G00166.
- 3.840 Go Anarch (+ 7638/7639.100840) — DONE v0.17.26 (wave-502).
- 3.846 Gramle — DONE v0.17.26 (wave-503: effect searchNamedCard, names announced, search inside the action so the delayed replacement cannot draw the target).
- 3.838 Gleam of Red Eyes, 3.844 Goth Band (+7642/7643), 3.848 Grand Temple of Set — DONE v0.17.25 (wave-501 tests, break-checked).
- 3.827 Gift of Proteus (+ 7633/7634) — DONE v0.17.27 (wave-505: fillOnEntry.announced, storeCount/storeFrom fixed at announcement).
- Verified as printed by card-checker, still need ruling-named, break-checked tests before ticking: 3.838 Gleam of Red Eyes (no rulings; positional-combat.test.ts:86-92,235), 3.827 Gift of Proteus (PIB 20150428 x2 announced number, G00095 LSJ 20081126/20050118/20060106 have no named tests), 3.844 Goth Band (RTR 19970306, RTR 19980707 unnamed), 3.848 Grand Temple of Set (no rulings; X-capacity rule and burn-as-action clause need negative tests).
- 3.819 Ghoul Retainer — DONE v0.17.93 (wave-524, docs/ghoul-retainer-design.md).

### Stubs found by the 2026-12-24 (evening) section 3 batch (3.812-3.825) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; each is a separate build).
- 3.813 Gear Up — DONE v0.17.23 (wave-498: actionRetrieveAshHeapCard, actorTurnStealth, actorStrengthUntilUnlock + MinionState.strengthUntilUnlock; library cards only for [nec]).
- 3.815 Gestalt — STUB (cards.ts ~23632: flat +1 intercept under [san]). Text: choose X ready Blood Brothers of the reacting vampire's circle (incl. it), each burns 1 blood or no effect; [san] +X intercept; [SAN] also may play cards as if having the chosen Brothers' disciplines for the rest of the action. Ruling LSJ 20020609 (circle). Needs circle membership + choose-X + [SAN] mode (shares circle machinery with Free Fight 3.789).
- 3.816 Ghost-Eater — DONE v0.17.25 (wave-500: retainer starting life of the played version recorded on the ash-heap card; clan requirement break-checked).
- 3.819 Ghoul Retainer — DONE v0.17.93 (wave-524).
- 3.820 Ghouled — DONE v0.17.56 (wave-518, docs/ghouled-design.md; 7627/7628 ticked).
- 3.812 Gather — DONE v0.17.29 (graduateChosen.anyPhase; non-turn seats asked at the end of an influence phase; 7618/7619 ticked). Was: NEEDS ENGINE: ANK 20240118 "Can be used (if unlocked) during any Methuselah's influence phase". The graduate ability is offered only when `ctx.turnSeat === controller` in window turn.influence (compile.ts ~31868) and the influence phase gives other seats no decision, so Gather cannot be used in another Methuselah's influence phase. Build an out-of-turn influence-phase window (or offer the ability to non-turn seats there), then add named tests for LSJ 20030520-1 (no rescue from torpor: only the uncontrolled region is a source) and ANK 20240118; tick 3.812, 7618.100812, 7619.100812. Rest of the spec matches print (uncontrolled-graduation.test.ts:85-150).
- 3.817 Ghoul Escort — DONE v0.17.23 (wave-499: ANK 20181122-1 named test with a block offered on leave-torpor and no escort; ANK 20200203-2/LSJ 20060515 ghoul tag).

### Stubs found by the 2026-12-24 (19:20) section 3 batch (v0.17.17) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card).
- 3.795 Frozen Object — DONE v0.17.20 (wave-495, docs/frozen-object-design.md: actionCullHand.equipment, burnForActorDamage, putsInPlayOnSuccess honours variant, G00116 endAction). Was WRONG (cards.ts ~30738: both modes carry prevent 2 + actionStealth 1 + putInPlayOnSelf; none printed). "+1 stealth action. A Methuselah can have only one Frozen Object. [ser] (D) Look at a Methuselah hand and discard all equipment cards from it. [tem] Put this card on this vampire. If this vampire blocks a directed action, you can burn this card to inflict 2 unpreventable environmental damage on the acting minion before block resolution. [TEM] Put this card in play. You can burn this card after a minion successfully bleeds you to inflict 2 unpreventable environmental damage on them." Rulings G00086, G00116.
- 3.800 Game of Malkav — DONE v0.17.21 (wave-496, docs/game-of-malkav-design.md: effect secretPoolGame, chained malkavPick frames, picks masked in redactFor). Was STUB (gainPool 1). Secret simultaneous numbers 1-5 (others) / 1-6 (caster), gain the chosen pool unless another Methuselah chose exactly 1 less, then burn it. No rulings.
- 3.801 Games of Instinct — DONE v0.17.19 (wave-494: actionEnterCombat.older + outcome readyGainsOpposingCapacity + CombatFrame.combatantCapacities; 3 conditions break-checked).
- 3.786 The Framing — DONE v0.17.22 (wave-497, docs/the-framing-design.md: putInPlayOnTarget onActor + static redirectBlockToChosen; blocker fights the chosen minion on a LATER blocked action, no combat if chosen is blocker/torpid/gone).
- 3.789 Free Fight — BUILT v0.17.35, moved to Waiting. (ANK 20200420-1 named here earlier is a ruling on Amelia, not on Free Fight.)

### Stubs found by the 2026-12-24 (17:30) section 3 batch (v0.17.08) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card). Raw text:
- 3.756 Follow the Alpha [rules-judge 2026-12-24 v0.17.09: it is an ACTION MODIFIER — only the acting Methuselah plays it, the other antitribu is on the acting side; window right after the ended combat like Fast Reaction; needs a ready unlocked antitribu other than the fought one, opposing still ready, no queued combat; new combat loses continue-as-if-unblocked. SURE. Acting side of the NEW combat UNSURE -> see Waiting.]
- 3.756 Follow the Alpha (+ 7580/7581.100756: LSJ 19980109, RTR 20020501) — STUB (cards.ts ~23438: only +1 stealth). "Only usable by a ready unlocked Gangrel antitribu when combat involving another Gangrel antitribu you control ends and the opposing minion is still ready. Lock this Gangrel antitribu. This Gangrel antitribu enters combat with the opposing minion. The first round of this new combat, the opposing minion cannot use maneuvers." Not usable if a combat is already queued (RTR 20020501).
- 3.708 Fatuus Mastery — DONE v0.17.28 (wave-506, docs/fatuus-mastery-design.md: statics countersPayRequiring, splitWithCounters for every card type).
- 3.764 Foresee — IMBUED (conviction) power, spec is a viz maneuver; goes to the Imbued change, not taken by batches.
- 3.767 Forger's Hammer — BUILT v0.17.09 (wave-486, new usable rule afterEquipNonUniqueMelee, afterResolutionAttach.onEquippedWeapon/refundWeaponCost); NOT ticked: see Waiting. Was STUB (cards.ts ~23476: +1 stealth). "Only usable when an action to equip a non-unique melee weapon from your hand is successful. [pot] Put this card on the weapon. This weapon inflicts +1 damage each strike. [POT] As above, and the cost of this weapon is reduced by 1 blood or 1 pool." G00148.
- 3.758 Force of Personality + 7582/7583.100758 — spec modes match; open: "as the action is announced" timing (ANK 20190425, ANK 20181208) and "Non-zombie allies cannot block" (no zombie exclusion seen in blockRestriction). Needs tests + fix.
- 3.753 Focus the Blood — burn-to-discount clause pinned in wave-485; still untested: "only one Focus the Blood each combat" limit and the beforeRange gate. Not ticked.
- 3.736 Firebrand — torpor burn tested; vote and the 1-blood unlock exist in pay-to-unlock.test.ts:191; still needs "additional vote" and G00158 (illegal terms) assertions.

### Triage note 2026-12-24 (16:50) — no src change
- 3.733 Fire Dance, 3.746 Fleecing the Gaje, 3.735 Fire on the Mountain re-confirmed STUBS (no tests); still queued above. Fire Dance ruling items 7566-7569.100733 open (rules:lookup shows only RTR 19970425; check the other three ids in tasks.md).
- 3.731 Final Nights (tests legacy-political.test.ts:195-220), 3.748 Flesh Bond, 3.753 Focus the Blood: no mismatch seen; still need ruling-named + break-checked tests before tick.
- 3.734 Fire in the Blood, 3.738 Fists of Death: spec has usable [] — confirm the "before range" gate is enforced elsewhere (strength-before-range.test.ts) and break-check.
- 3.736 Firebrand: spec burns when bearer leaves ready (print: torpor only) — check for a divergence.

### Leftovers of the 2026-12-24 (16:00) batch (v0.17.01)
Decision: do it — no owner decision needed. Raw text:
- 3.708 Fatuus Mastery — DONE v0.17.28 (wave-506, docs/fatuus-mastery-design.md: statics countersPayRequiring, splitWithCounters for every card type).
- 3.729 Fillip — DONE v0.17.02 (wave-480: once-per-turn per vampire pinned across two actions, break-checked; requiresReady kept: a torpid vampire is not in the ready region and cannot play cards).
- 3.725 Field Training (+ 7563/7564.100725) — DONE v0.17.05 (wave-482, docs/field-training-design.md). Was: STUB (cards.ts ~30493: only +1 stealth + unlock, unprinted bloodCost 1). Print: "+1 stealth action. Requires an Anarch. Unlock this vampire, choose a Discipline they have at superior, and put this card on another ready non-titled vampire you control. The attached vampire is considered Anarch and gets +1 level of the chosen Discipline. If the attached vampire changes sect, burn this card. A vampire can have only one Field Training." Rulings LSJ 20100811, ANK 20180731-2. Build whole.
- 3.719 Felix "Fix" Hessian — DONE v0.17.03 (destroyer-allies tests). Was: spec matches print; add negative-space tests (non-location target not offered, pool 1 only on success) and check whether Giovanni clan requirement is printed. Not ticked.

### Stubs found by the 2026-12-24 (14:30) section 3 batch (3.648 3.681 3.699 3.701) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). Raw text:
- 3.648 Ensconced — DONE v0.16.97 (wave-476, docs/ensconced-design.md: actionOrReaction, anyLocation attach, bespoke burn overlay, new failActionAndFight reaction; 7505/7506 ticked). Was (+ 7505.100648 LSJ 20070217, 7506.100648 LSJ 20070214-2) — STUB (cards.ts ~30165: only +1 stealth and unlockSelf). "[vis] [ACTION] +1 stealth action. Put this card on a location and unlock this vampire. While this vampire is ready, their controller can burn this card during an action directed at the attached location to have the action fail, and the acting minion and this vampire enter combat. [VIS] [REACTION] Only usable during an action directed at a location. This vampire unlocks, the action fails, and the acting minion and this vampire enter combat." Groups G00156/G00157 (ANK 20260316: not while a block is being attempted or has succeeded; LSJ 20070219). No tests.
- 3.681 Eyes of Blades — DONE v0.17.00 (wave-478, docs/eyes-of-blades-design.md). Was: STUB (cards.ts ~23149: both modes basic dodge+prevent 1). "Do not replace until your unlock phase. [aus][cel] Strike: dodge, and this vampire may prevent 1 damage from a retainer. [AUS][CEL] Only usable before range is determined. This round, this vampire cannot strike, and strikes and damage from retainers have no effect on this vampire and any non-retainer cards on him or her." Needs delayedReplace until unlock phase, prevent limited to retainer damage, superior mode. Rulings ANK 20200129, LSJ 20091208, RTR 19951017, LSJ 20001126, LSJ 19970814-2 (G00025, G00093). No tests.
- 3.699 Familial Bond — DONE v0.16.99 (wave-477, docs/familial-bond-design.md; new effect familialBond, failed-block fail choice, after-resolution lock-to-fight; 7547/7548 ticked). Was (+ 7547/7548.100699 ANK 20200329, PIB 20121107) — STUB (cards.ts ~36520: only +1 intercept). "Requires a Laibon. Only usable on an action directed at another Laibon you control or on a bleed against you. +1 intercept. If this block fails, the acting minion may choose to make the action fail. If the action succeeds, this Laibon may lock (after resolution) to enter combat with the acting minion." Needs the target restriction, fail-choice, after-resolution lock-to-fight.
- 3.701 Fantasy World — DONE v0.16.96 (wave-475: attachSelf lockBearer, statics cannotPlayAnyCard + payToBurnAtUnlock, burnOnCombat now read from attachSelf statics; superior-only +1 stealth; 7 conditions break-checked).
- 3.705 Fast Reaction — DONE v0.17.00 (wave-478, docs/fast-reaction-design.md, rules-judge SURE; 7551/7552 ticked). Was: STUB (cards.ts ~23270: only a press). "Only usable after a combat between a blocking minion you control other than this vampire and the acting minion. [aus] Lock this vampire. This vampire enters combat with the acting minion. The first round of this new combat, the acting minion cannot strike. [AUS] As above, with an optional press." Rulings LSJ 19980109/RTR 20020501 (not usable while another combat is queued), LSJ 20001126, LSJ 19970814-2. Needs a post-combat reaction window + new combat + first-round cannot-strike (model on failActionAndFight, compile.ts ~9692); superior mode missing.
- 3.674 Expiate — IMBUED (5 conviction); spec is press+strikeCombatEnds only. Goes to the Imbued change.
- 3.704 Fast Hands — verified as printed (RTR 19980928 no-weapon test at equipment-stripping.test.ts:430); only needs a break-checked ruling-named test before ticking.
- 3.681 Eyes of Blades — lacks the [AUS][CEL] superior (only before range; cannot strike this round; retainer strikes/damage have no effect on vampire and non-retainer cards on him) and "do not replace until unlock phase"; rulings LSJ 20001126, LSJ 19970814-2, replace-order group (ANK 20200129, LSJ 20091208, RTR 19951017). 3.699 Familial Bond — lacks the Laibon-directed/bleed gate, failed-block "acting minion may fail the action" and lock-after-success combat; rulings ANK 20200329, PIB 20121107, group 'Fail an Action' (ANK 20221205, ANK 20220118, RTR 20180719, LSJ 20041022, ANK 20211015, LSJ 20070219).
- 3.688 Fade from View, 3.692 Faithful Servant, 3.693 Fake Out — DONE v0.16.95 (wave-474, break-checked, ticked).

### Stubs found by the 2026-12-24 (11:40) section 3 batch (v0.16.85) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). 3.670 Excellent Thirst DONE v0.16.85 (wave-463). Raw text:
- 3.663 Esprit de Corps — DONE v0.16.90 (wave-469, docs/esprit-de-corps-design.md; also fixed: a seat-level putInPlayOnSuccess card never carried its spec aura). Was: spec only +strength/+1 stealth. "+1 stealth action. Unique. [pot][pre] Put this card in play and unlock this vampire. Minions you control get +1 strength. Burn this card during your unlock phase. [POT][PRE] As above, and you can burn this card to cancel an action card requiring [dem], [dom] or [pre] that would target you (or a card you control) as it is played." Cancel rulings G00058, G00061, G00155 (ANK 20260216 newest). Needs: seat permanent, unlock, +1 strength to own minions, unlock-phase burn, superior mode, cancel.
- 3.665 The Eternal Mask — DONE v0.16.90 (wave-468, docs/eternal-mask-design.md). Was: [SER] mode missing. "[ser] Bleed with +1 bleed. [SER] Put this card on this vampire and move a unique vampire from any ash heap to your ready region with any amount of blood from this acting vampire. The attached minion cannot perform actions, block, play reaction cards or cast votes or ballots. You can burn this card and the chosen vampire during any unlock phase." Rulings LSJ 20070928-1, LSJ 20040726, ANK 20191031, LSJ 20071206, LSJ 20090725, G00122 (LSJ 20010627, ANK 20180202, ANK 20200420-3). Also check the unprinted unique/limited on the spec.
- 3.669 Ex Nihilo — DONE v0.16.89 (wave-467, docs/ex-nihilo-design.md). Was: spec only +1 stealth. "[nec] Put this card on this vampire. +1 stealth, inflicts no damage in combat, immune to non-aggravated damage, cannot gain blood (goes to the bank), master phase: burn 1 blood or be burned (controller chooses, ANK 20220503), burn the card in your unlock phase. [NEC] ... any Methuselah's unlock phase." Rulings LSJ 20040120, G00026, G00163 ANK 20221019-2.
- 3.673 Exile — DONE v0.16.88 (wave-466). Was: spec only +1 stealth. "+1 stealth action. [pre] (D) Lock an ally or younger vampire and unlock this acting vampire. [PRE] (D) Lock X Orun on this vampire to send a vampire or imbued with capacity or cost 2X or less to his or her owner's uncontrolled region." Ruling ANK 20221208 (may lock Orun even if not Laibon). Needs both modes + tests. Also 3.666 Eternal Vigilance: bearer must be Sabbat (payToUnlock has no sect), tests for G00123/G00124 rulings missing.
- 3.664 Esteem — spec matches; only a negative test for the "successful action" gate is missing (the-edge.test.ts has only the Edge-holder test). No rulings.
- 3.666 Eternal Vigilance — ALL DONE v0.16.92 (wave-471, block-start gate). Earlier: has tests; check: no Sabbat check on the bearer ("this Sabbat vampire"), burn trigger is burnWhenBearerLeavesReady (printed: torpor only); rulings G00123 LSJ 20090514, G00124 ANK 20181122-2, LSJ 20010714-2, ANK 20180623 need named tests.
- 3.655 Epiphany and 3.658 Erosion DONE v0.16.91 (wave-470).
- 2026-12-24 (11:50) batch v0.16.87: 3.676 Extremis Boon + 7528/7529 ticked (ruling-named tests in boons.test.ts). 3.666 Eternal Vigilance: FIXED the missing Sabbat check (payToUnlock.bearerSect, wave-465, break-checked); the torpor burn is already right (burnWhenBearerLeavesReady = torpor hook). STILL OPEN, not ticked: G00124 ANK 20181122-2 ("can be used by a vampire who is already attempting to block") — the same open question as Eluding 3.628 (engine locks a blocker only at block success); answer both together via rules-judge. 3.674 Expiate is IMBUED (conviction) — parked for the Imbued change. 3.675 Extortion — DONE v0.16.94 (wave-473). Was: STUB (spec only +1 intercept; raw: "Only usable by a vampire who has blocked, after block resolution. Usable by a locked vampire. [ser] Put this card on the acting minion. The attached minion burns 1 additional blood to unlock during their unlock phase (allies cannot burn blood). A Methuselah can burn the Edge to burn all Extortion cards they have. [SER] Put this card in play under the control of the acting minion's controller. The controller of this card burns 1 pool during their unlock phase. They can burn the Edge to burn all Extortion cards they have." Ruling G00006 PIB 20150915/LSJ 19981028/ANK 20190425: played after resolution, after all combats). Exile 3.673 [PRE] needs choosing X Orun to lock + send to uncontrolled.

### Stubs and gaps found by the 2026-12-24 (09:50) section 3 batch (3.611 3.614 3.621; 3.624 3.625 3.628 3.631 need work) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). Raw text:
- 3.619 Elder Kindred Network — DONE v0.16.76 (wave-454): G00022 auto-pass test (no independent reader: the engine closes an auto-passing referendum itself; positive control toggles `autoPassNextReferendum`); `beforeVotesCast` gate break-checked via referendum-outcomes.test.ts.
- 3.611 Ecstatic Agony — DONE v0.16.79 (wave-457: statics strengthFromPrevRoundDamage + pressOnDamagedOncePerCombat, CombatFrame.damagePrevRound/damagePressLeft; also fixed damageEarlier, which was accumulated AFTER the per-round tally was reset and so was always 0). Was: STUB. No rulings.
- NEW STUBS found by the 2026-12-24 (10:30) batch, rebuild each whole (spec prints only +1 stealth or nothing):
  - 3.635 Emergency Powers — DONE v0.16.80 (wave-458: votesPerGehennaCard political-only, burnWhenNoGehenna swept in burnLapsedBoons, burnOption + burnOptionReadyOnly; requiresVampire kept: a Seraph is a vampire trait). Was STUB: "+1 stealth action. Requires a ready Seraph. Unique. Put this card on the acting Seraph. During each political action, this Seraph gets X additional votes, where X is the number of Gehenna cards in play. If there are no Gehenna cards in play, burn this card." Rulings LSJ 20091203 (burn option usable if all your Seraph are in torpor), G00092 LSJ 20100203-2 (burn not usable while you meet the requirement). Spec also sets unprinted requiresVampire.
  - 3.637 Emergency Rations — DONE v0.16.81 (wave-459: actionRemoveFromAshHeap any heap ally/retainer + putInPlayOnSelf Nagaraja, burnAtUnlockToFill + new fillNeedsReadyBearer; engine fizzle when the chosen heap card left before resolution). Was: "+1 stealth action. Remove a mortal (ally or retainer) in any Methuselah's ash heap from the game to put this card on the acting Nagaraja. During your unlock phase you may burn this card to restore this ready Nagaraja to full capacity with blood from the blood bank. A vampire may have only one Emergency Rations." G00122 LSJ 20010627, ANK 20180202 (undirected), ANK 20200420-3 (not playable with no target). Analogue: Daemonic Possession ash-heap picker.
  - 3.638 Emissary — DONE v0.16.82 (wave-460: handler was already bespoke, not a stub; fixed baron requirement to need an ANARCH baron LSJ 20080603; auto-pass rulings pinned). Was: spec has empty effects. "Requires a ready baron. Only usable during a referendum before votes and ballots are cast. Choose a ready unlocked anarch you control. Lock the chosen anarch. That anarch gains 3 votes. Any Camarilla vampire older than that anarch can lock to cancel that anarch's votes and ballots." G00022 PIB 20150105 / LSJ 19980107 (not in an auto-passing referendum), G00037 LSJ 20080603 / LSJ 20050128 (baron requirement counts as anarch).
  - 3.621 Elder Michaelis's Hold — still STUB, see its entry below. 3.636 Emergency Preparations and 3.633 The Embrace examined 2026-12-24 11:30 (still open, only ruling-test gaps, no src bug seen): Embrace needs tests for LSJ 20020115 (ash heap not a vampire), RTR 19990712 (uncontrolled region), LSJ 20041201-2 (crypt -> burned) and a check that becomesVampire sets non-unique; Emergency Preparations needs tests for G00058/G00155 rulings (wakes only, still-paid cost, unlock path cost).
- 3.614 Edge Vitiation — DONE v0.16.78 (wave-456: new effect actionBurnPreyEdgeAndPool + rule onlyIfPreyHasEdge; [SER] putInPlayOnSuccess with statics.edgeToBledSeat read in the bleed-success Edge hand-out, predator-only; vulnerableTo any minion; 8 conditions break-checked). Judgement call, no ruling: the [ser] pool burn and Edge burn are independent verbs, so the pool still burns if the Edge moved before resolution. Was: STUB (only +1 stealth). "+1 stealth action. [ser] Ⓓ Only usable if your prey has the Edge. Your prey burns 1 pool and burns the Edge. [SER] Put this card in play. If your predator would get the Edge for successfully bleeding you, instead you get the Edge. Any minion can burn this card as a Ⓓ action." No rulings.
- 3.621 Elder Michaelis's Hold — DONE v0.16.93 (wave-472, docs/michaelis-hold-design.md; also engine: a locked attempting blocker fails the block, G00136). Was: STUB (cards.ts ~30108: +1 intercept, unprinted bloodCost 1). "Lock this reacting vampire. Give this card to the controller of the acting minion and move an action modifier from that Methuselah's ash heap to this card. The chosen action modifier costs that Methuselah's vampires an additional blood. That Methuselah may burn this card by discarding a copy of the chosen action modifier card during his or her discard phase. A Methuselah can have only 1 Elder Michaelis's Hold." Rulings G00028 LSJ 20021128 (card on it burned if it leaves play), G00136 (locked blocker: block fails unless woke earlier).
- 2026-12-24 (11:10) batch v0.16.83: 3.633 Embrace, 3.646 Ennoia's Theater, 3.647 Enrage, 3.653 Entrenching ticked (wave-461 + existing named tests). STILL OPEN:
  - 3.648 Ensconced — STUB (cards.ts ~30160: only +1 stealth and unlockSelf; no tests anywhere). "[vis] [ACTION] +1 stealth action. Put this card on a location and unlock this vampire. While this vampire is ready, their controller can burn this card during an action directed at the attached location to have the action fail, and the acting minion and this vampire enter combat. [VIS] [REACTION] Only usable during an action directed at a location. This vampire unlocks, the action fails, and the acting minion and this vampire enter combat." Needs: attach a card to a location, burn-to-fail option while the vampire is ready, a [VIS] reaction mode (directed-at-location gate, unlock, fail, enter combat with the acting minion). Rulings LSJ 20070217 (action continues until end of combat, same acting minion), LSJ 20070214-2 (fails even if continued, e.g. Form of Mist), G00156 ANK 20260316 / LSJ 20041022 (not usable while a block is being attempted or succeeded), G00157 ANK 20221205, ANK 20220118, RTR 20180719, LSJ 20041022 (after-resolution modifiers still usable), ANK 20211015, RTR 20180719 (NRA consumed), LSJ 20070219 (failed action is not a block; Freak Drive not offered).
  - 3.636 Emergency Preparations — only G00058 / G00155 cancel-ruling gaps (wakes-only, still-paid cost on the unlock path); no src bug seen. Needs per-ruling named tests in out-of-turn-cancels.test.ts.
- 3.628 Eluding the Arms of Morpheus — ALL DONE v0.16.92 (ANK 20181122-2 judged not applicable, wave-471). Earlier: LSJ 20010714-2 (Daring the Dawn) DONE v0.16.77 wave-455. G00123 LSJ 20090514 (Ambush) and ANK 20180623 (non-prey not offered) DONE v0.16.78 wave-456. STILL OPEN only ANK 20181122-2 ("can be used by a vampire who is already attempting to block"): the engine locks a blocker only when the block succeeds and Eluding needs a LOCKED vampire, so no fixture reaches an already-blocking locked vampire — needs a rules-judge look at what "already attempting" means for a locked user (e.g. after Eagle's Sight / a second attempt) before a test or a fix.
- 3.624 Eldritch Glimmer — DONE v0.16.77 (wave-455): the cost is PRINTED (raw "blood_cost": "1"), first-round gate and cost pinned, break-checked.
- 3.625 Elemental Stoicism — DONE v0.16.77 (wave-455): all three modes, G00033, G00154, burn on torpor; FIXED an engine defect: a superior multi-discipline mode needed superior in EVERY discipline, so "[FOR][obf]" was never offered to a vampire with only basic Obfuscate (new `discipline.basicOf` in spec.ts/compile.ts). Other cards printing a mixed-case superior icon pair (e.g. "[FOR][obf]") may carry the same defect: audit raw texts for a capital icon followed by a lower-case one inside a `{ all: [...] }` superior mode.
- 3.631 Elysium: The Arboretum — the referendum-burn text is DONE v0.16.77 (wave-455: Camarilla caller offered, Sabbat not, burn + +1 stealth). RTR 20001020 / LSJ 20001024 DONE v0.16.78 (wave-456: round 1 beforeRange suffices; Taste of Vitae offered and played at combat.endOfRound after the Arboretum ends combat; Sabbat negative control). 3.631 ticked.

- 2026-12-24 (11:30) batch v0.16.84: 3.636 Emergency Preparations and 3.660 Esbat ticked (wave-462, ruling tests only). 3.655 Epiphany and 3.658 Erosion DONE v0.16.91 (wave-470). Was: 3.655 Epiphany (spec +1 stealth only; printed: "+2 stealth action. Requires an unmerged base vampire. Unlock this acting vampire and search your crypt, uncontrolled region, or ash heap for his or her advanced version to move to him or her. Shuffle your crypt afterward." no rulings), 3.658 Erosion (spec actionStealth 2 + bloodCost 1, wrong; printed: "+1 stealth action. [qui] D Put this card on a minion controlled by another Methuselah. The attached minion gets a strength of 0 and cannot use melee weapons. They can burn this card as a +1 stealth action. [QUI] As above, but the action to burn this card does not get +1 stealth." LSJ 19971211-2: resets base strength, modifiers apply after, later reset wins). 3.621 Michaelis and 3.648 Ensconced remain queued above.

### Stubs found by the 2026-12-24 (08:30) section 3 batch (3.575 3.584 3.587 3.589 3.603; 3.592 to judge) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). Raw text:
- 3.584 Draught of the Soul — DONE v0.16.75 (wave-451 + wave-453): diablerie window built (diablerieSuccess frame now also opens when a copy is in hand and carries the diablerist-credited burn; compile.ts offers/applies the action-modifier half there, before the Blood Hunt, after the Discipline-card question). 3.584 and 7455.100584 ticked.
- 3.587 Dream World — DONE v0.16.71 (wave-449; new teamBleedUntilBlocked effect, oncePerTurnAtSuperior now also works for ACTION cards). Was: no superior mode; basic wrongly has +1 stealth. "[pre] Ⓓ Bleed at +1 bleed. [PRE] +1 stealth action. Each of your minions gets +1 bleed for the remainder of the turn or until a bleed action is blocked. Only one Dream World can be played at superior each turn." No rulings.
- 3.589 Drink the Blood of Ahriman — DONE v0.16.73 (wave-452; statics unlockBloodOrBurnCard + burnOnRangedAggravated, playCostMod -1 [obt] for the bearer, controller chooses blood or card per ANK 20220503). Was: spec only +1 strength/+1 stealth. Item 7463.100589 ticked.
- 3.603 Earth-Feeder — DONE v0.16.71 (wave-450; huntAction + actionHunt + putInPlayOnSelf with new statics.huntStealthBearer; G00064 special hunt once per turn per minion built via turn.specialHuntsThisTurn). Was: spec: +1 stealth, requiresSect laibon. "+2 stealth hunt action. Requires a ready Laibon. Hunt. If the hunt is successful, put this card on this acting Laibon. This Laibon gets +1 stealth when hunting. A vampire can have only one Earth-Feeder." G00064 special hunt once per turn per minion.
- 3.575 Donate — Imbued (conviction) card, merged three modes in one; goes to the Imbued change, not taken by batches.
- 3.592 Dual Form — DONE v0.16.74 (b: DUAL_KEEP choice in sendPendingToTorpor, torporTogether for Edged Illusion; wave-448 tests). WAS PARTLY DONE v0.16.70 (wave-448): pair-burn BUILT (MinionState.dualGroup, notifyLeaveReady; chains burn all), unprinted `unique` removed, rulings 7465-7470 + 7472 ticked with named tests. (a) DONE v0.16.72 (wave-448: play options per amount 0..min(2, blood left after the 2-blood cost), tested + break-checked). STILL OPEN (item 3.592 and 7471.100592 not ticked): (b) LSJ 20050805 — when several Dual Forms go to torpor at the SAME time (Edged Illusion) the controller chooses which one to keep; today the first processed leaver burns the rest. Build (b) (engine `sendPendingToTorpor` ~15470 processes torporPending in a loop; needs a keep-one choice among simultaneous dualGroup members, then burn the rest), then tick 3.592 and 7471.100592. Untouched this batch: 3.584 Draught of the Soul, 3.589 Drink the Blood of Ahriman (card-checker report: specs print far less than the card, no tests).
- Verified as printed — DONE v0.16.70 (wave-448): 3.586 Dread Gaze (added the missing notWhenAutoPassing gate; no independent reader — the engine closes an auto-passing referendum itself, test is a defence-in-depth pin), 3.602 Earth Swords (G00086 named test), 3.604 Earthshock + 7478.100604 (G00109 dodge test; LSJ 20060509 BUILT: flight gate skipped when Target Retainer's aim is set).

### Stubs and gaps found by the 2026-12-24 (07:30) section 3 batch (3.562 3.566 3.578; 3.558 3.559 3.577) — rebuild / finish each
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). Raw text:
- 3.562 Dive into Madness — DONE v0.16.69 (wave-447, docs/dive-and-divine-design.md). Was: spec is only a [DEM] +1 bleed action (cards.ts ~29805). "+1 stealth action. [dem] This vampire gets superior Dementation [DEM] until the end of the turn and unlocks. [DEM] Put this card on this vampire. This vampire gets +1 bleed. Older vampires can burn this card as a Ⓓ action. A vampire can have no more than two Dive into Madness." Ruling PIB 20130311 ([dem] playable by a vampire with superior Dementation) + item 7440.100562.
- 3.566 Divine Sign — BUILT v0.16.69, moved to Waiting (open-hand scope, self-choice). Was: spec is only +1 stealth (cards.ts ~29816). "+1 stealth action. [nec] Ⓓ Choose any minion, put this card on this acting minion, and unlock this acting minion. This minion gets +2 intercept against the chosen minion. The chosen minion can burn this card as a Ⓓ action. A minion can have only one Divine Sign. [NEC] As above, and if this minion blocks the chosen minion, their controller plays with an open hand during the resulting combat." No rulings.
- 3.578 Draba — DONE v0.16.68 (wave-446, docs/draba-design.md). Was: spec has only the action half (cards.ts ~29837), no [CHI] reaction mode, no burn-to-zero-stealth, "Draba" tag unread. "[chi] [ACTION] +1 stealth action. Ⓓ Put this card on a ready minion; you still control this card. Burn this card to reduce the attached minion's stealth to 0. [CHI] [REACTION] Reduce the acting minion's stealth to 0." Rulings G00103 ANK 20200607, G00104 LSJ 20020612, G00162 LSJ 20021211 + RTR 20030519.
- 3.558 Dissolution — DONE v0.16.67 (positional-combat test TOM 19960521, break-checked on the per-round presses reset).
- 3.559 Distant Friend (+ 7439.100559) — DONE v0.16.67: the engine closes an auto-passing referendum itself (engine.ts ~3297), so the card gate referendumOpenToPlay has no independent reader (defence in depth); test now asserts the window is gone.
- 3.577 Dr. Marisa Fletcher, CDC — DONE v0.16.67 (counter-clock-events: G00105 test, unlock-phase +2 test; amount break-checked; hunt-only gate pinned by a bleed-block negative test).

### Stubs found by the 2026-12-24 (06:40) section 3 batch (3.523 3.534 3.542 3.556 3.561; 3.551 partial) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). Raw text:
- 3.523 Denial of Aphrodite's Favor — DONE v0.16.65 (wave-445). Was: spec is +1 intercept on both modes (cards.ts ~20370), wrong card type. "[dom][for] Cancel an action card a younger vampire plays that requires Presence [pre] as it is played. No cost is paid. Do not lock the acting vampire; that vampire cannot attempt the same action again this turn. [DOM][FOR] Cancel an action modifier or combat card a younger vampire plays that requires Presence [pre] as it is played. No cost is paid." Groups G00058, G00061, G00062 (cancel rulings).
- 3.534 Determine — IMBUED reaction; spec is +1 intercept (cards.ts ~35812). Goes to the Imbued change, not taken by batches.
- 3.542 Diabolic Lure — DONE v0.16.65 (wave-444). Was: both modes +1 intercept (cards.ts ~35896). "[aus] Reduce a bleed against you by 1. [dai] Requires an infernal vampire. Only usable if this vampire blocks, before block resolution. Put 4 pact counters on the acting minion; if the number of pact counters equals or exceeds their capacity or cost, burn those counters to make them infernal. [DAI] As [dai] above, and the acting minion's controller burns 1 pool." Rulings LSJ 20100205-2, ANK 20221007 ([DAI] burns pool whether or not counters reach capacity), G00086.
- 3.556 Dismemberment of Osiris — DONE v0.16.64 (wave-443). spec only +1 stealth (cards.ts ~29766). "[ser] Ⓓ Burn a titled vampire in torpor (this is not diablerie). Each ready vampire of the same clan as the titled vampire burns 1 blood. [SER] As above, and the titled vampire's controller burns 1 pool." G00080 ANK 20210124, LSJ 20070411, LSJ 20090514 (target no longer in torpor: fizzles).
- 3.561 Dive Bomb — DONE v0.16.64 (wave-443). spec has a stray modifyStealth and a press (cards.ts ~29777). "+1 stealth action. [FLIGHT] Ⓓ Enter combat with a minion. This acting minion gets 1 optional maneuver during the first round of that combat. If this action is blocked, the blocking minion gets 1 optional press during the first round of the resulting combat." `actionEnterCombat` exists (spec.ts ~1189). No rulings.
- 3.551 Discern — Imbued power (Judgment), moved to the Imbued section.
- Verified as printed by card-checker, still need ruling-named tests before ticking: 3.558 Dissolution (TOM 19960521), 3.559 Distant Friend (PIB 20150105 is on this card), 3.560 Distraction (LSJ 20060620 empty-library draw).

### Stubs found by the 2026-12-24 (05:40) section 3 batch (3.527 3.528 3.530 3.531) — rebuild each whole
Decision: do it — no owner decision needed (each spec in `src/cards/effects/cards.ts` ~29637-29679 is only `actionStealth +1`; big builds, one or two per batch). Raw text:
- 3.527 Derange — DONE v0.16.62 (wave-441, docs/derange-design.md). "+1 stealth action. Ⓓ Put this card on a younger vampire. The attached vampire is considered the same clan and sect as this acting vampire. The attached vampire does not unlock as normal. During their unlock phase, they can burn 1 blood to unlock. The attached vampire can move this card to another vampire as a Ⓓ action. Cannot be put on a Malkavian or Malkavian antitribu." Rulings LSJ 20070707, RTR 20201130, LSJ 20060904, ANK 20200415, ANK 20190203, LSJ 20021209, LSJ 20100811, ANK 20190619; G00005 LSJ 20050114.
- 3.528 Descent into Darkness — DONE v0.16.63 (wave-442, docs/descent-into-darkness-design.md). Raw text: "+1 stealth action. [obt] Put this card on this vampire, then put this vampire and any other cards and counters on them out of play (breaking any temporary control effects; this card remains in play). During your influence phase, this vampire can gain 2 blood and you can choose to burn this card to return the vampire to play (in the same region as they were before), locked. [OBT] As above, but the vampire is unlocked as they return to play." Rulings LSJ 20040526, LSJ 20040616, LSJ 20060124, LSJ 20060908, RTR 20000501, TOM 19960211, LSJ 20010809-2, LSJ 20010809-3, LSJ 20080816.
- 3.530 Despiral — DONE v0.16.60 (wave-439). "+1 stealth action. Put this card on this Ishtarri and put 1 counter on this card. This Ishtarri gets +X bleed, where X is the number of counters on this card. This Ishtarri can add a counter to this card as a +1 stealth action that costs X blood." Group G00138 LSJ 20080604. Clan Ishtarri not in spec.
- 3.531 Destructive Secrets — DONE v0.16.59 (wave-438). "+1 stealth action. Ⓓ Choose any minion; the chosen minion cannot block Nosferatu until the end of the turn." No rulings. Clan Nosferatu not in spec.
- Devil-Channel Back/Feet/Hands 3.537-3.539 — DONE v0.16.61 (wave-440; Hands was missing onlyBeforeRange).

### Stubs found by the 2026-12-24 (04:10) section 3 batch (3.479 3.486 3.509 3.512 3.514 3.517) — rebuild each whole
Decision: do it — no owner decision needed (specs print only the +1 stealth clause; big builds, one or two per batch). Raw text:
- 3.479 Cull the Herd — DONE v0.16.54 (wave-433). "+1 stealth action. Ⓓ Look at another Methuselah's hand. That Methuselah discards all ally or retainer cards in his or her hand. The acting vampire gains 1 blood from the blood bank for each card discarded in this way." No rulings.
- 3.486 Daemonic Possession — DONE v0.16.57 (wave-436, docs/daemonic-possession-design.md). "[nec] Choose a minion that was controlled by another Methuselah who has been burned since your last turn. Move the chosen minion from their owner's ash heap to your ready region with 1 blood or life, and lock them. [NEC] As above, but do not lock the chosen minion." Rulings G00010 LSJ 20020429; G00110 (RBK equip/recruit/employ, LSJ 20100204, LSJ 20040518-2, LSJ 20100302-1); G00122 (LSJ 20010627, ANK 20180202, ANK 20200420-3).
- 3.509 Death Pact — DONE v0.16.58 (wave-437, docs/death-pact-design.md). "This card is an action card that becomes a retainer card. +1 stealth action. [nec] Ⓓ Put this card on a ready vampire. If that vampire is burned, put this card on the vampire who brought this card into play. This card then represents a wraith retainer with 2 life. Once each combat, the vampire with this retainer may treat one aggravated damage inflicted on him or her as normal. [NEC] As above, but the retainer has 3 life." No rulings.
- 3.512 Decompose — DONE v0.16.56 (wave-435). Was: spec WRONG (gives the playing minion an additional strike and press). "+1 stealth action. [thn] Ⓓ Put this card on any minion. The attached minion gets -1 stealth on non-hunt actions and cannot use additional strikes. During their unlock phase, the attached minion can burn 2 blood or life to burn this card. [THN] As [thn] above, and presses cost the attached minion 1 additional blood or life to use." Ruling G00137 LSJ 20011214-5.
- 3.514 Deep Cover Agent — DONE v0.16.55 (wave-434: attachSelf on younger vampire, permanent.unlockPeekBearerHand, vulnerableTo.unlessControllerReadySeraph; note vulnerableGrant `owner.seat` is the bearer's seat, use entry.controller). "+1 stealth action. Requires a ready Seraph. Unique. Ⓓ Put this card on a younger ready vampire. You still control this card. During your unlock phase, you may look at this vampire's controller's hand. This vampire can burn this card as a Ⓓ action." Rulings LSJ 20091203, ANK 20240610, G00092 LSJ 20100203-2. Spec also sets requiresVampire, which is not printed.
- 3.517 Defender of the Haven — DONE v0.16.54 (wave-433). "+1 stealth action. Put this card on a slave Gargoyle with a capacity above 4. This Gargoyle gets +2 intercept against directed actions. A Gargoyle can have only one Defender of the Haven." Clan Tremere / Tremere antitribu (ANK 20190203: either one suffices; not in spec).

Build notes (2026-12-24 04:40 batch, no code written; each is a multi-hook engine build, take ONE per batch):
- 3.486 Daemonic Possession: burned vampires reach the ash heap in `MinionBurned` (engine.ts ~2379) with no `burnedAt` and no record of who controlled them; allies get `burnedAt` via `CardToAshHeap fromPlay`, also without controller. Needs burnedAt + burnedController on both, a picker beside `burnedMinionCardsSinceLastTurn` (compile.ts ~2120) for OTHER Methuselahs' minions, a vampire re-entry op (`burntVampire` snapshot exists) with 1 blood/life, locked on [nec] / unlocked on [NEC], ally via `returnAllyFromAshHeap` into the actor's region; undirected; not offered with no target (ANK 20200420-3). Analogue: Compel the Spirit.
- 3.512 Decompose: needs stealth -1 on non-hunt actions only (derived.ts:1550 reads `statics.stealth` unconditionally); bearer-wide ban on additional strikes and on PLAYING a card granting one (LSJ 20011214-5; `cf.noAdditionalStrikes` resets every round, engine.ts ~5869, ~6 reader sites); unlock-phase burn of 2 blood OR life (`bearerMayBurnForBlood` is blood only); [THN] +1 blood/life per press. Remove the wrong additionalStrike/press effects from the spec.
- 3.509 Death Pact (DONE v0.16.58): action becoming a retainer (life 2 / 3 on [NEC]), re-attaches to the playing vampire when the host burns, once per combat treats one aggravated damage as normal.
- 3.514 Deep Cover Agent: attach to a YOUNGER ready vampire while the actor keeps control; unlock-phase look at the bearer's controller's hand; burn-as-action offered only with NO ready Seraph (ANK 20240610, LSJ 20091203, LSJ 20100203-2). Drop unprinted `requiresVampire`. Ruling items 7393/7394.100514 need named tests.

### Curmudgeon 3.482 — DONE v0.16.50 (docs/curmudgeon-design.md)

### Stubs found by the 2026-12-23 section 3 batch (3.363 3.365 3.369 3.375 3.384; 3.369 done v0.16.17) — rebuild each whole
Decision: do it — no owner decision needed (each handler in `src/cards/effects/cards.ts` prints far less than the card; big builds, one or two per batch).

### Stubs found by the 2026-12-23 audit (3.346 3.352 3.358 3.359) — rebuild each whole
Decision: do it — no owner decision needed (each handler in `src/cards/effects/cards.ts` prints far less than the card; big builds, one card per batch or two).

### Stubs found by the 2026-12-23 (15:30) section 3 batch (3.387 3.388 3.395 3.396) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).

### Stubs found by the 2026-12-23 (18:40) section 3 batch (3.408 3.413 3.417 3.418; 3.408, 3.413 and 3.418 done) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.417 Consume the Dead — DONE v0.16.39 (wave-422).

### Stubs found by the 2026-12-23 (19:56) section 3 batch (3.423 3.430 3.432) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.432 Coterie Tactics — DONE v0.16.38 (wave-421, docs/coterie-tactics-design.md).

### Stubs found by the 2026-12-23 (20:40) section 3 batch (3.436 3.440 3.446; 3.436 and 3.446 done) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.436 Covenant of Blood — DONE v0.16.34 (wave-417).
- 3.440 Create Gargoyle — DONE v0.16.36 (wave-419: becomesVampire + slaveOf on the token, flight/vis, requiresClan both Tremere clans).
- 3.446 CrimethInc. — DONE v0.16.35 (wave-418, docs/crimethinc-design.md).

### Test-only leftovers — DONE v0.16.33 (wave-416: Creation Rites, Creep Show, Crematorium ticked)

### Stubs found by the 2026-12-24 (01:30) section 3 batch (3.544 3.540 3.595 3.608 3.613) — rebuild each whole
Decision: do it — no owner decision needed (specs in `src/cards/effects/cards.ts` are a generic `modifyStealth +1` and print far less than the card; big builds, one or two per batch). Raw text:
- 3.544 Din of the Damned — DONE v0.16.46 (wave-427). "Only usable on an undirected action as the action is announced. Equipment and conviction cards cannot grant intercept this action (any intercept they grant is lost). Reaction cards (and powers) that grant intercept for this action cost an additional blood or life." Rulings ANK 20190425, ANK 20181208 (G00052).
- 3.540 Devil-Channel: Throat — DONE v0.16.47 (wave-428). "[abo] [REFLEX] Cancel a frenzy card played on this vampire as it is played. [abo] Frenzy (played on this acting vampire). Only usable when a non-werewolf ally or younger vampire attempts to block. That minion's blocking attempt fails (do not lock that minion). That minion cannot attempt to block this action again. [ABO] As above, but lock that blocking minion." Siblings Back/Feet/Hands are built (cancelCombatCard reflex modes); cancel rulings G00058/G00155/G00060 (LSJ 20061207, ANK 20190104, LSJ 20051113, ANK 20260216 ...).
- 3.595 Dusk Work — DONE v0.16.45 (wave-426). "Requires a Laibon with three or more Aye. Play after resolving an action (successfully or not). Lock three Aye on this Laibon to unlock him or her." Rulings G00006 (PIB 20150915, LSJ 19981028, ANK 20190425), G00007 (LSJ 20030130, ANK 20181219, ANK 20180906).
- 3.608 Echo of Harmonies — DONE v0.16.49 (wave-430, docs/echo-of-harmonies-design.md).
- 3.613 Edge of the World — DONE v0.16.48 (wave-429; ousts now settle before the after-resolution window when no Life Boon window is needed). "Usable by a ready Guruhi you control, acting or not. Only usable if you have gained a victory point during this action. You gain 4 pool. If this Guruhi is acting, he or she unlocks and gains enough blood from the bank to reach full capacity. Only one Edge of the World can be played each action." No rulings.


### Stubs found by the 2026-12-24 (18:40) section 3 batch (v0.17.13) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card). Raw text, handler lines from card-checker:
- 3.780 Founders of the Ebony Kingdom — DONE v0.17.16 (wave-492: new attachSelf.target "ownUncontrolled" + bloodFromBank + burnWhenLeavesUncontrolled, engine attach-to-uncontrolled path, Guruhi clan icon is a requirement). Was STUB (cards.ts ~30672: only +1 stealth). "+1 stealth action. Put this card on a younger Laibon in your uncontrolled region and move 4 blood from the blood bank to that vampire. (This card remains in play.) A vampire may have only one Founders of the Ebony Kingdom. Burn this card if the vampire leaves the uncontrolled region." No rulings.
- 3.783 Fractura — BUILT v0.17.14 (wave-490; [str] = STRIGA, new additionalStrike.perCostX); NOT ticked: see Waiting (X = 0). Was WRONG (cards.ts ~23515). "[cel] X is 0. Strike: dodge. [str] This vampire gets X additional strikes (limited) each round. Those additional strikes can only be hand strikes. [str] is not a Discipline. [STR] As [str] above, and this vampire gets +1 strength for the remainder of this combat." Handler: cel grants an additional strike + strength, str grants +1 strength, no [STR] mode, no hand-strike-only, blood cost X mapped to 0. Rulings G00086 (LSJ 20011204-3, PIB 20130704).
- 3.786 The Framing — STUB (cards.ts ~30683: +1 stealth, anarch requirement only). "+1 stealth action. Requires an anarch. Ⓓ Put this card on the acting anarch and choose a ready minion. If the anarch with this card is blocked, this card is burned. Then the blocking minion enters combat with the chosen minion instead of this anarch (or the action ends with no combat if that combat cannot occur)." No rulings.
- 3.789 Free Fight — WRONG (cards.ts ~23527: only a basic [san] press). "Only usable before range is determined. [san] Lock this Blood Brother and any number of ready unlocked members you control of this circle. Once each round before range is determined, or whenever your combatant leaves the ready region, you may choose one of these ready Blood Brothers to become the combatant instead (and combat continues). [SAN] As above, and each of these Blood Brothers gets an optional press this combat." Rulings G00003 (LSJ 20020609), G00096 (TOM 19960521).

### 101921 | Sword of the Righteous — the spec is a different card (DONE v0.18.13)
Built: before-range `meleeWeaponRider` (docs/weapon-rider-design.md); tests in library-verify-wave-543.
Decision: do it — no owner decision needed (per-weapon combat-long damage and aggravation rider)

### 3.2064 102067 Undue Influence — only +1 stealth built (DONE v0.18.19)
Built: Anarch requirement, uncontrolled target, [chi]/[pre]/[qui] and the move to ready (docs/undue-influence-design.md); tests in library-verify-wave-548.
Decision: do it — no owner decision needed (three uncontrolled-region effects in one card)

### 3.1255 101255 Muricia's Call — only +1 stealth built (DONE v0.18.19)
Built: library search for an Animalism retainer, combo versions, extra life, end-of-turn unlock; tests in library-verify-wave-548.
Decision: do it — no owner decision needed (new search filter and two new riders)

### 3.2162 102165 Web of Knives Recruit — only +1 stealth built (DONE v0.18.20)
Built: the card waits in play with 3 training counters (compulsory unlock tick, two copies a phase) and becomes a ready Blood cursed Banu Haqim vampire; the unsupported `unique` flag is gone and it now requires Banu Haqim; docs/two-action-burn-design.md; tests in library-verify-wave-549.
Decision: do it — no owner decision needed (library card that becomes a vampire from the uncontrolled region)

### burn option | 42 specs print the icon but lack the flag (resolved v0.18.23)
Question: cards with `burn_option` in data/vtes-raw.json whose CardSpec had no `burnOption: true`.
Decision: do it — no owner decision needed (touches many cards).
Done: the icon is now read from the registry for all 51 cards (docs/burn-option-design.md §4, tests/cards/library-verify-wave-552.test.ts). Legacy and Shatter the Gate gained their printed requirements; their effects are still stubs under their own tasks.md items (as is Undying Thirst).

### 7694.100908 100908 | Heidelberg Castle — use between actions on ANOTHER Methuselah's turn
Question: "Can be used between two actions during another Methuselah's turn." [ANK 20210608] Today the ability is offered only in the controller's own turn phases.
Checked: compile.ts `lockShuffleGoods` (`mine` requires ctx.turnSeat === controller); no window offers a non-active seat a decision between two actions in the minion phase. The other rulings are done (wave-553).
Decision: do it — no owner decision needed (needs a new off-turn window between actions in the turn loop; it must not open during an action, and only for a seat that has something to use)

### 6219.200190 + 6347.200314 + 7078.201030 + 7111.201061 | Benjamin Rose, Dancin' Dana (ADV), Nahir, Nitidas — printed abilities not built
Question: Benjamin Rose: "Benjamin can call a referendum to give you +1 hand size until the end of the game as a +1 stealth political action" (spec has only an unprinted +1 stealth). Dancin' Dana ADV: "[MERGED] While Dancin' Dana is in combat, you get +1 hand size". Nahir: "If Nahir is ready, you can use a master phase action and burn 1 pool to put 1 research counter on her. You get +1 hand size for each research counter on her." Nitidas: "You can lock Nitidas to get +1 hand size until the end of the turn."
Checked: found by wave-553: all four carried a flat `handSize: 1` that nothing read; removed there, nothing else changed.
Decision: do it — no owner decision needed (four separate vampire abilities; printed text answers them)

Resolved in v0.18.25 (wave-554): both entries built.

### 3.1826 101826 | Song of Pan — the whole card was unbuilt (DONE v0.18.29)
Built: Kiasyd action, seat card with the ally/Kiasyd bleed aura, actor unlock, discard-phase burn and damage; docs/song-of-pan-arika-design.md; library-verify-wave-558.
Decision: do it — no owner decision needed

### 3.1737 101737 + 8293-8298 | Shadow Court Satyr (DONE v0.18.30)
Built: combat card put on him on entry, used once each combat as a vampire, uncancelable; docs/shadow-court-satyr-design.md; library-verify-wave-559.
Decision: do it — no owner decision needed
