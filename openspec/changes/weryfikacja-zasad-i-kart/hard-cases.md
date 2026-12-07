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

### 3.219 100219 | Bloodform — superior [VIC] "only before range is determined" not modelled; spec has an unprinted [qui] mode
Question: card text "[VIC] Only usable before range is determined. This round, this vampire is immune to non-aggravated damage, cannot strike and gets 1 optional press, only usable to end combat." The spec has no timing restriction on the superior [vic] mode and a `chooseStrikeAsRanged` [qui] mode that the raw record does not print. Checked: data/vtes-raw.json record, rules:lookup (LSJ 20010627/20010629/20090304-1, group G00093/G00096), tests in kotm-rigor-etc / frenzy-direction-audit. Is the [qui] mode a legitimate printing omitted by the raw data, or stray (and should be removed)?
Decision: —

### 3.144 100144 | Bear-Baiting — does it stand if stealth added AFTER it resolves makes the block fail?
Question: Card: "Only usable when an older non-Anarch vampire successfully blocks. Compare the costs of the top cards … If yours is younger, this anarch takes 1 unpreventable damage (and combat occurs as normal). Otherwise, cancel the combat and place this card on the acting anarch." Built in the block-attempt window (v0.14.15, wave-210): it is offered while the block would succeed and resolves at once. Older branch: further stealth (Mask of a Thousand Faces) is barred per LSJ 20090322/ANK 20181003/LSJ 20010803. Younger branch: nothing stops another stealth card played afterwards in the same attempt from making the block fail, after the 1 damage and shuffles already happened — no ruling found. May stealth still be added after Bear-Baiting resolved (damage/attachment stand), or must the block be treated as already succeeded in both branches?
Checked: rules:lookup Bear-Baiting; rules-judge (window); tests/cards/library-verify-wave-210.test.ts. Everything else of the card is asserted; only this edge is open.
Decision: —

### 3.94 100094 | Arson — may it burn the actor's OWN location?
Question: Card: "Ⓓ Burn a location." No controller restriction is printed, yet with only the acting Methuselah's own Elder Library in play `play:Arson` is not offered at all (actionOnPermanent enumerator seems to list only other Methuselahs' permanents). Should a Methuselah be able to Arson their own location (an action directed at one's own card is not directed at another Methuselah, so nobody may block)? Replacement timing (LSJ 20001120, LSJ 20101021) and block ruling (LSJ 20090324) are pinned in wave-207.
Checked: tests/cards/library-verify-wave-207.test.ts; handler cards.ts:1907.
Decision: —

### 3.110 100110 | Augur — IMBUED card, spec only carries +1 stealth, yet supported
Question: Printed: "+1 stealth action. Look at the hands of your predator and prey and at the top three cards of your library. This acting imbued unlocks at the end of the action." Imbued are out of scope (CLAUDE.md) so the card can never be played in this pool, and the look-at-hands/top-three clauses need a reveal prompt that does not exist. Remove it from supported, or build the reveal prompt?
Checked: card-checker 2026-12-07: handler cards.ts:34341 mode viz actionStealth 1 only; no tests.
Decision: —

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

### 3.205 100205 | Blood of the Cobra — does a "+N damage to ranged strikes" bonus apply to the copied hand/melee portion?
Question: Card: "(if the chosen strike is a hand strike, the hand strike's damage is not ranged and this strike is not a hand strike)". RTR 20010711: "the strike is ranged, but the hand or melee weapon portion of the strike is still only effective at close range." Should a bonus that adds damage to RANGED strikes (e.g. Noluthando's rangedDamageBonus) add to that hand / melee damage? The card's words point to no; no ruling covers it. Engine: engine.ts pushPendingDamage reads cf.strikes[side].ranged.
Checked: rules-judge 2026-12-07 (settled: the strike is ranged for range checks; hand-strike bonuses do not apply; only the hand/melee damage part is ineffective at long range).
Decision: —

### 3.37 100037 | Alamut — may a LOCKED vampire receive the votes?
Question: "you can burn X counters from this card to give a vampire you control +X votes." The handler offers only ready vampires (`isReady`); the card does not say ready. Should locked vampires be offered? Also the handler's `pool <= 1` guard on the gain is not printed.
Checked: card-checker v0.13.96; no ruling on the card.
Decision: —

### 3.41 100041 | Alvusia — in which action steps may the +1 bleed be burned?
Question: Group ruling G00117 (ANK 20231124, LSJ 19970718): "can only be used during a bleed action before Action Resolution." The handler allows every step except afterResolution, including "blocked" and steps A-C. Are all of those "before Action Resolution"?
Checked: card-checker v0.13.96.
Decision: —

### 3.67 100067 | Angel of Berlin — spec is EMPTY (`usable: []`, no effects) yet supported
Question: Printed: "Master: out-of-turn. Requires a ready imbued. Unlock an imbued, or equip a ready imbued you control with an equipment from your hand (requirements must be met; pay cost as normal). Not usable during combat." Imbued are out of scope, so the card can never do anything in this pool. Remove it from supported.json / implementedIds (scope call), or build it?
Checked: card-checker v0.13.96: no handler, no tests; rulings LSJ 20060410, group G00131.
Decision: —

### 3.285-ish + 3.84 100284 + 100084 | Camarilla Exemplary AND Archon (3.84 stays unticked for this alone) — LSJ 19970707 "a vampire with no blood can still block, they burn what they can"
Question: Card: "any vampire attempting to block that vampire burns 1 blood." The engine's block enumeration (tollAffordable) hides `block:` for a vampire whose blood is below the toll (and blood 0 = not ready), so a blocker with 0 blood (or 1 blood facing two copies) cannot block. Ruling LSJ 19970707 says it can block and burns what it can. Is that 1997 ruling still valid under current torpor rules (0 blood = torpor), or must a short-blooded blocker be allowed to block?
Checked: wave-203 pins every other Archon ruling (RTR 20030519 per-copy rush, LSJ 19980225, LSJ 20100909; LSJ 20080604 n/a); only the no-blood block is missing. wave-201 pins one copy, LSJ 19980225 cumulative, same-vampire-twice; the no-blood clause fails against the engine. Also affects Archon (same blockToll).
Decision: —

## Decided — do next

### 3.231 100231 | Body of Sun — spec is a bare maneuver; printed card is a strike
Decision: do it — no owner decision needed (big: new strike with 3 close / 1R long aggravated, same damage to the striker (environmental, LSJ 19970801) and to all retainers of both combatants; [PRO] mode: striker takes none, retainers still do). Needs a design note first.

### 3.238 100238 | Bonecraft — spec only has actionStealth; printed card missing most clauses
Decision: do it — no owner decision needed (big: [vic] strike 1 damage + attach to opposing minion, -1 strength after strike resolution ([VIC] -2), attached minion may burn it as +1 stealth action costing 2 blood, allies cannot pay; LSJ 19990106-2 rest applies if damage prevented, not if dodged).

### 3.241 100241 | Botched Move — spec is a 2-point prevent; printed card is a reveal-top-two cancel
Decision: do it — no owner decision needed (big: only usable as the opposing minion plays a Discipline-requiring card; reveal top 2 of its controller's library; matching copy cancels the card (cost paid), 1 unpreventable env damage (RTR 19970630), burn revealed copies; once per minion per combat; LSJ 20070214 any combat card incl. end of round; LSJ 20081120-2 unaffected by Dark Influences).

### 3.237 100237 | Bone Spur — RTR 19960112 timing: may be played after both strikes are chosen
Decision: do it — no owner decision needed (probe in wave-212: Bone Spur is offered only at combat.beforeStrikes, not after both strikes are chosen / before strike resolution; add that window and a test that a late play makes the current hand strike aggravated, and a negative once damage is resolved).

## Resolved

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
