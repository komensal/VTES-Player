# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a question only the owner can answer, or
  data that is missing. Batches never touch these. The owner answers by
  writing on the `Decision:` line and moving the entry to "Decided".
- **Decided — do next** — batches take the OLDEST ones here (about 8 items) before
  any ordinary item. The `Decision:` line is the approval.
- **Resolved** — done entries are MOVED to `hard-cases-resolved.md`.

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

### 3.178 100178 | Bleeding the Vine — unlock-phase "lock this card or burn 1 pool" missing; ruling tests missing
Question: Printed: "During your unlock phase, lock this card or burn 1 pool." Handler (cards.ts ~43883, outOfTurnCancel) has only the cancel; no unlock-phase upkeep (a choice: lock it, or burn 1 pool). Rulings LSJ 20061207/20061013/20080630/20011023/ANK 20190104/LSJ 19980212/LSJ 20030224/LSJ 20060106 have no named tests.
Checked: card-checker 2026-12-07; retainer upkeep prompt pattern at cards.ts ~54992 (key "upkeep" choice).
Decision: do it — no owner decision needed (a printed clause is missing; add the permanent unlock upkeep choice + ruling tests)

### 3.303 100303 | Carver's Meat Packing — once-per-turn hostage burn (ANK 20200729) has no latch/test
Question: ANK 20200729: the effect to burn a hostage counter can be done only once per turn. abilityOptions (cards.ts ~52346) has no latch, and one use burns ALL counters on the target.
Checked: card-checker 2026-12-07; tests/cards/carvers-meat-packing.test.ts.
Decision: do it — no owner decision needed (add a once-per-turn latch + test; ruling wording is explicit)

### 3.172 100172 + 3.327 100327 | Black Throne payout when chosen Assamite is gone; Channel 10 cancel rulings; ruling-named tests for Barrens, Black Forest Base, Cave of Apples
Question: Black Throne PIB 20150512 "can be used even if the target is burned" — code returns no payout when the chosen Assamite is no longer in play (findMinion null); ANK 20180129-2 (contracted minion leaves because controller ousted) untested. Channel 10 LSJ 20100505/ANK 20210124: unusable if first action cancelled "as played", usable if cancelled after being played. Missing named tests: Barrens RTR 20040501 / ANK 20200616, Black Forest Base LSJ 20091224 / ANK 20180719-4 / LSJ 20080604, Cave of Apples LSJ 20080604.
Checked: card-checker 2026-12-07.
Decision: do it — no owner decision needed (work is rulings-to-tests; judge only if PIB 20150512 'target' is ambiguous after reading it)


## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
