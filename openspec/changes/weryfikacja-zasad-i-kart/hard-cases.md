# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a rules question `rules-judge` was UNSURE
  about, a scope question, or missing data. Never "hard to build" — that
  is built (owner 2026-12-07). Batches never touch these. The owner answers by
  writing on the `Decision:` line and moving the entry to "Decided".
- **Decided — do next** — batches take the OLDEST ones here (about 8 items) before
  any ordinary item. The `Decision:` line is the approval.
- **For the rules judge** — rules questions queued by Antigravity batches
  (they have no judge). Cleared by the next Claude batch (`rules-judge`,
  Opus) or by the owner's Gemini Carbon conversation (`/judge-queue`): each
  entry moves to "Decided — do next" (SURE) or "Waiting for a decision"
  (UNSURE).
- **Resolved** — done entries are MOVED to `hard-cases-resolved.md`.

Entry format:

```
### <tasks.md id> <krcg id> | <name>
Question: <the exact question, quoting the card's or rulebook's sentence>
Checked: <what was already checked>
Decision: — | build | do it — no owner decision needed (<why>) | <owner's words>
```

## For the rules judge

## Waiting for a decision

### 3.566 100566 | Divine Sign — built v0.16.69 (wave-447), NOT ticked: two open points
Question: (1) [NEC] "if this minion blocks the chosen minion, their controller plays with an open hand during the resulting combat" — built as: the CHOSEN (blocked) minion's controller, open to the WHOLE TABLE (derived in `openHandsFor` from a live block combat). rules-judge: whose hand SURE; table-wide UNSURE (rests on LSJ 20090713 Owl Companion, same wording; the engine's own Owl Companion code opens it only to the retainer's controller, which contradicts that LSJ post — derived.ts ~917). (2) "Choose any minion" — may the acting minion choose ITSELF? Built: yes (includeActor). No source settles it.
Checked: card text 100566, rulebook p. 19 and p. 25 (directed only when the target belongs to another Methuselah: built as directedIfOther, SURE); no direct rulings. 10 tests in wave-447; all other clauses (unlock actor, +2 intercept against chosen via watchChosen, chosen-only Ⓓ burn, one per minion) tested and break-checked.
Decision: —

### 3.1186 101186 | Massassi's Honor — built (v0.14.72), three edge points open
Question: "After this action, the chosen Osebo must attempt the same action…". (a) Does the repeat come before OTHER pending mandatory actions (a 0-blood minion's hunt), or does the player pick the order? (b) "Choose a ready unlocked Osebo you control who could take that action": may the blocked Osebo choose itself, if it is unlocked? (c) If the chosen Osebo is locked during the first action and unlocked again before it ends, is the repeat still possible?
Checked: card built and tested (tests/cards/library-verify-wave-254.test.ts, docs/forced-repeat-design.md). rules-judge 2026-12-13 (UNSURE on these three only) suggests, and the code does: (a) player's choice, rulebook p. 19; (b) yes, the text does not exclude it; (c) yes, only the state when the repeat is due counts. To close: confirm, or say what differs, then move to "Decided — do next" and tick 3.1186.
Decision: —

### 3.334 100334 Charming Lobby — built (v0.16.05), one open point: does calling an in-play referendum use up the grant's "once each turn"?
Question: Black Forest Base: "Once each turn, a Sabbat vampire can call a referendum to have their controller gain 2 pool as a +1 stealth political action." Lobby: "calls a referendum … allowed by an effect in play." When Lobby calls the base's referendum, does that use up the base's once-each-turn (and does a blocked attempt)?
Checked: rules-judge (opus) 2026-12-23: Q1 SURE — the grant's cost applies (ANK 20220704; built: War of Ages' 1 pool is paid and required to offer); Q3 SURE — only Lobby's own +1 stealth. Q2 UNSURE. Suggested: YES, it uses up the use (LSJ 20091224: limit is on attempting the action), also when blocked. Today the engine does NOT mark the base used. Built and tested in tests/cards/library-verify-wave-394.test.ts (in-play offer, who-gate, cost, ally as vampire RTR 20020501). To close: confirm/reject, then (if yes) set entry.usedThisTurn at Lobby announcement and tick 3.334 and 7284–7296.
Decision: —

### 4.5 201529 | Alexa Draper (G6) — may she buy a vote while in torpor?
Question: "During the polling step of any referendum, Alexa can discard a card requiring Dominate [dom] to get +1 vote." Should a vampire in torpor be offered this discard (same for Yewon Ong and the other "discard for +1 vote" vampires)? Today the engine offers it, and the bought vote is added.
Checked: everything else on the card is tested and break-checked (tests/cards/library-verify-wave-261.test.ts). Rulebook p. 28 "A minion's votes and ballots can be used only when the minion is ready"; torpor: "cannot cast any votes or ballots (they must abstain)". KRCG group G00027 [LSJ 20011022] "usable in torpor" lists Yewon and Modius but not Alexa (tests/cards/library-verify-wave-248.test.ts pins it for Yewon). rules-judge 2026-12-13 (UNSURE) suggests: NO offer for any vote-buying vampire — the vote cannot be cast, so it only throws a card away; G00027 is a general "card text applies" answer, not about votes. To close: confirm or reject, then move to "Decided — do next" and tick 4.5.
Decision: —

### 3.265 100265 | Bujo — a title/put-in-play chosen card: removed, or in play on a pass?
Question: Bujo: "Choose a political action card in another Methuselah's ash heap, and call the referendum listed on the chosen card … and remove the chosen card from the game." If the chosen card is one that enters play on a successful referendum (Rumors of Gehenna, a Praxis title), does Bujo's unconditional "remove the chosen card from the game" still apply on a pass, or does the card enter play as its own text says?
Checked: card text and rulings 7225-7227 (none addresses this); LSJ 20100527 only settles that Delaying Tactics returns nothing. Built v0.14.85 (tests/cards/library-verify-wave-303.test.ts): the chosen card is removed when the referendum is called, and on a pass the delegated effect puts a title/put-in-play card into play anyway. Suggested answer: confirm that split (removed on fail/cancel, in play on a pass), or exclude such cards from Bujo's choice.
Decision: —

### 3.2248 102251 | Invigorate — may a combat rider be played when no combat can happen?
Question: "[ani] This Anarch gets +1 strength this action." May Invigorate's [ani] (and [pro] aggravated) modes be played on an action that cannot produce combat (e.g. a bleed the prey cannot block, or a hunt)? The spec carries `usable: ["evenIfNotNeeded"]` on the [ani] and [pro] modes (not on [dom]), though the engine reads that flag only as a bypass of the p. 26 only-when-needed gate — which the rulebook scopes to stealth and intercept modifiers, and which `effectsLegal` never applied to actorCombatRider effects anyway (the flag was dead data until a gate was invented for it in v0.14.98 and removed again in v0.14.99 on review).
Checked: rulebook p. 26 passage ("Stealth can be added during an action only when needed… Likewise, intercept can be added during an action only when needed…") — no mention of strength or combat riders; `npm run rules:lookup -- "Invigorate"` prints only the multi-discipline group ruling (LSJ 20011204-3 / PIB 20130704), nothing on futile riders. Everything else on the card is tested and break-checked (tests/cards/library-verify-wave-309.test.ts, tests/cards/actor-riders.test.ts). Suggested answer: YES, riders are legal whenever their other conditions hold — the p. 26 needed-gate is stealth/intercept-scoped by its own text — so delete the dead `evenIfNotNeeded` flags from the [ani]/[pro] modes in the spec and re-tick 3.2248. (If the answer is NO instead, the v0.14.98 effectsLegal gate returns and the flags stay.)
Decision: —

### 3.257 + 7215 100257 | Brother's Blood — two readings unsettled before it can be built
Question: "Requires a ready Blood Brother of the same circle as another one in combat." (Q1) Combat cards are played by combatants (Detailed Play Summary 6.4), so "another one in combat" can only be the OPPONENT: playable only in Brother-vs-same-circle-Brother combat (literal), or may a ready Brother OUTSIDE the combat play it (as its sibling Coordinate Attacks, which adds "Usable by a vampire not involved in the combat")? (Q4) "[san] This vampire can burn his or her own blood to heal or prevent destruction from damage taken by a member of this circle in combat." — no duration printed: current combat, or the round?
Checked: rules-judge (opus) 2026-12-22, UNSURE on Q1 and Q4 only. SURE on the rest, to build once settled: the holder (not the victim) burns its OWN blood; may cover damage taken by any circle member in the combat including itself; heal = the holder pays the 1-per-point mend of normal damage instead of the victim; prevent destruction = the holder pays the 1-per-point for aggravated points landing on an ALREADY wounded victim (aggravated on an unwounded victim still wounds it); both in one resolution [LSJ 20100527]; optional, offered at damage resolution after prevention (holder declares k <= min(its blood, damage), victim pays the rest); [SAN] attaches permanently, one per vampire; playable with no damage yet. Suggested: Q1 = (a) literal, opponent only (Golden Rule p.16); Q4 = current combat. To close: confirm or choose (b)/other, then move to "Decided — do next" with Decision: build.
Decision: —

### 3.375 100375 | Cold Amber's Hold — built (v0.16.18), two points open
Question: "Ⓓ Give this card to another Methuselah and move an action card from that Methuselah's ash heap to this card." (Q1) May it be played on a Methuselah whose ash heap holds no action card? "Any vampire can move up to 4 blood to this card as a +1 stealth action." (Q3) When a vampire of a Methuselah who does NOT control the card does this, is it directed at the controller (p. 25) or undirected because no Ⓓ is printed (p. 20)?
Checked: rules-judge (opus) 2026-12-23: UNSURE on both; SURE on the rest (any vampire, overflow allowed 3+4=7, tax on vampires only, blood paid at success). Built and tested (tests/cards/library-verify-wave-404.test.ts, docs/cold-ambers-hold-design.md) with the suggested answers: Q1 = not offered; Q3 = directed at the controller for foreign vampires, undirected for the controller's own. To close: confirm or reject, then tick 3.375.
Decision: —

## Imbued expansion — parked for its own change

Owner decision 2026-12-07: Imbued (and conviction) are IN SCOPE and must be
fully playable per the rules, whatever engine changes that needs. That is
a separate OpenSpec change. Verify batches NEVER take these entries.

### 3.198 + 3.248 + 3.612 | Blood Cult Awareness Network, Break the Code, Edge Explosion — IMBUED-only cards, supported but EMPTY
Question: BCAN: "Requires a ready imbued in play. Whenever there are any ready imbued in play, any action to put a vampire or ghoul in play or to add counters to an uncontrolled vampire gets -1 stealth and costs an additional blood or life." Break the Code: "Imbued get -1 intercept when attempting to block monsters. A ready monster can enter combat with an imbued as a Ⓓ action." Edge Explosion: "Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap…" Imbued and conviction are out of scope (CLAUDE.md), so these can never do anything in this pool, yet supported.json lists them with empty handlers. Remove them from supported, or build them?
Checked: card-checker 2026-12-07; handlers cards.ts ~37875 / 37897 / 37941 empty; rulings LSJ 20060414, ANK 20240118-2 (BCAN) only.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.
Progress (batch v0.14.95, wave-308): Feast of the Soul's Secrets ruling 8656.102248 ("Is affected by Blood Cult Awareness Network, when choosing a younger vampire in your uncontrolled region" [LSJ 20060414] [ANK 20240118-2]) belongs to THIS card: BCAN's spec is still empty (cards.ts ~38048, modes basic effects []), so Feast's uncontrolled-rider choice cannot be exercised against it. 8656 stays unticked until BCAN is built here; Feast 3.2245 + 8655 verified in wave-308 (declared-target timing included). Test file carries the not-applicable comment naming 8656.102248.

### 3.234 100234 | Bond — IMBUED card, spec only carries +1 stealth
Question: Printed: "+1 stealth action. Move an incapacitated imbued to his or her controller's ready region. That imbued gains a life (not to exceed his or her starting amount)." Ruling LSJ 20091118: the gain-life is reminder text.
Checked: card-checker 2026-12-23: stub (cards.ts ~34964), no tests.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE — built under its own change, not by verify batches.

### 3.110 100110 | Augur — IMBUED card, spec only carries +1 stealth, yet supported
Question: Printed: "+1 stealth action. Look at the hands of your predator and prey and at the top three cards of your library. This acting imbued unlocks at the end of the action." Imbued are out of scope (CLAUDE.md) so the card can never be played in this pool, and the look-at-hands/top-three clauses need a reveal prompt that does not exist. Remove it from supported, or build the reveal prompt?
Checked: card-checker 2026-12-07: handler cards.ts:34341 mode viz actionStealth 1 only; no tests.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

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
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

### 3.67 100067 | Angel of Berlin — spec is EMPTY (`usable: []`, no effects) yet supported
Question: Printed: "Master: out-of-turn. Requires a ready imbued. Unlock an imbued, or equip a ready imbued you control with an equipment from your hand (requirements must be met; pay cost as normal). Not usable during combat." Imbued are out of scope, so the card can never do anything in this pool. Remove it from supported.json / implementedIds (scope call), or build it?
Checked: card-checker v0.13.96: no handler, no tests; rulings LSJ 20060410, group G00131.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

### 3.322 100322 | Champion — IMBUED reaction, spec is a plain [def] maneuver stub
Printed: "[REACTION] [2 CONVICTION] Only usable when a monster controlled by another Methuselah is taking an action directed at you or an imbued controlled by any player. The action fails and the acting monster enters combat with this imbued instead." Rulings LSJ 20070403, 20070413, 20070217, 20070214-2, G00156/G00157.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE — built under its own change, not by verify batches.

### 3.358 100358 | Cleave — IMBUED combat card, spec is a plain [ven] maneuver stub
Printed: "Choose a melee weapon this imbued has or spend 1 conviction to put this card on this imbued to represent a melee weapon that does strength damage each strike. This melee weapon inflicts +1 additional damage this action. If the opposing minion is (or becomes) immune to non-aggravated damage, he or she loses that immunity for handling damage from this weapon. Burn the melee weapon at the end of the action." Rulings TOM 19960225, LSJ 20060412, LSJ 20100211-2, LSJ 20060608. Spec (cards.ts ~l.35374) prints none of it and has no test; supported.json marks it true.
Decision: moved here by the 2026-12-24 batch: needs imbued minions + conviction, built under the Imbued change.

### 3.612 100612 | Edge Explosion — IMBUED Gehenna event, empty spec (found by the 2026-12-24 10:30 batch)
Text: "Gehenna. Requires at least one other Gehenna card in play. Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap. An imbued can only gain 1 conviction this way each turn." Ruling G00009 PIB 20121031 (requirement checked only when playing). Build with the imbued change.

### 3.348 The Church of Vindicated Faith — imbued card, empty spec (found by the 2026-12-24 batch)
Text: "Master: unique location. Requires a ready imbued. When an imbued successfully performs an action, lock this card to move 1 blood from the blood bank to an imbued in your uncontrolled region." Handler is an empty entry (poolCost 1, unique) and no test. Build with the imbued change.

## Decided — do next

### Stubs found by the 2026-12-24 (11:40) section 3 batch (v0.16.85) — rebuild each whole
Decision: do it — no owner decision needed (specs print far less than the card; big builds, one or two per batch). 3.670 Excellent Thirst DONE v0.16.85 (wave-463). Raw text:
- 3.663 Esprit de Corps — spec only +strength/+1 stealth. "+1 stealth action. Unique. [pot][pre] Put this card in play and unlock this vampire. Minions you control get +1 strength. Burn this card during your unlock phase. [POT][PRE] As above, and you can burn this card to cancel an action card requiring [dem], [dom] or [pre] that would target you (or a card you control) as it is played." Cancel rulings G00058, G00061, G00155 (ANK 20260216 newest). Needs: seat permanent, unlock, +1 strength to own minions, unlock-phase burn, superior mode, cancel.
- 3.665 The Eternal Mask — [SER] mode missing. "[ser] Bleed with +1 bleed. [SER] Put this card on this vampire and move a unique vampire from any ash heap to your ready region with any amount of blood from this acting vampire. The attached minion cannot perform actions, block, play reaction cards or cast votes or ballots. You can burn this card and the chosen vampire during any unlock phase." Rulings LSJ 20070928-1, LSJ 20040726, ANK 20191031, LSJ 20071206, LSJ 20090725, G00122 (LSJ 20010627, ANK 20180202, ANK 20200420-3). Also check the unprinted unique/limited on the spec.
- 3.669 Ex Nihilo — spec only +1 stealth. "[nec] Put this card on this vampire. +1 stealth, inflicts no damage in combat, immune to non-aggravated damage, cannot gain blood (goes to the bank), master phase: burn 1 blood or be burned (controller chooses, ANK 20220503), burn the card in your unlock phase. [NEC] ... any Methuselah's unlock phase." Rulings LSJ 20040120, G00026, G00163 ANK 20221019-2.
- 3.673 Exile — spec only +1 stealth. "+1 stealth action. [pre] (D) Lock an ally or younger vampire and unlock this acting vampire. [PRE] (D) Lock X Orun on this vampire to send a vampire or imbued with capacity or cost 2X or less to his or her owner's uncontrolled region." Ruling ANK 20221208 (may lock Orun even if not Laibon). Needs both modes + tests. Also 3.666 Eternal Vigilance: bearer must be Sabbat (payToUnlock has no sect), tests for G00123/G00124 rulings missing.
- 3.664 Esteem — spec matches; only a negative test for the "successful action" gate is missing (the-edge.test.ts has only the Edge-holder test). No rulings.
- 3.666 Eternal Vigilance — has tests; check: no Sabbat check on the bearer ("this Sabbat vampire"), burn trigger is burnWhenBearerLeavesReady (printed: torpor only); rulings G00123 LSJ 20090514, G00124 ANK 20181122-2, LSJ 20010714-2, ANK 20180623 need named tests.
- 3.655 Epiphany and 3.658 Erosion stay queued (see the 11:30 entry below); nothing done on them this batch.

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
- 3.621 Elder Michaelis's Hold — STUB (cards.ts ~30108: +1 intercept, unprinted bloodCost 1). "Lock this reacting vampire. Give this card to the controller of the acting minion and move an action modifier from that Methuselah's ash heap to this card. The chosen action modifier costs that Methuselah's vampires an additional blood. That Methuselah may burn this card by discarding a copy of the chosen action modifier card during his or her discard phase. A Methuselah can have only 1 Elder Michaelis's Hold." Rulings G00028 LSJ 20021128 (card on it burned if it leaves play), G00136 (locked blocker: block fails unless woke earlier).
- 2026-12-24 (11:10) batch v0.16.83: 3.633 Embrace, 3.646 Ennoia's Theater, 3.647 Enrage, 3.653 Entrenching ticked (wave-461 + existing named tests). STILL OPEN:
  - 3.648 Ensconced — STUB (cards.ts ~30160: only +1 stealth and unlockSelf; no tests anywhere). "[vis] [ACTION] +1 stealth action. Put this card on a location and unlock this vampire. While this vampire is ready, their controller can burn this card during an action directed at the attached location to have the action fail, and the acting minion and this vampire enter combat. [VIS] [REACTION] Only usable during an action directed at a location. This vampire unlocks, the action fails, and the acting minion and this vampire enter combat." Needs: attach a card to a location, burn-to-fail option while the vampire is ready, a [VIS] reaction mode (directed-at-location gate, unlock, fail, enter combat with the acting minion). Rulings LSJ 20070217 (action continues until end of combat, same acting minion), LSJ 20070214-2 (fails even if continued, e.g. Form of Mist), G00156 ANK 20260316 / LSJ 20041022 (not usable while a block is being attempted or succeeded), G00157 ANK 20221205, ANK 20220118, RTR 20180719, LSJ 20041022 (after-resolution modifiers still usable), ANK 20211015, RTR 20180719 (NRA consumed), LSJ 20070219 (failed action is not a block; Freak Drive not offered).
  - 3.636 Emergency Preparations — only G00058 / G00155 cancel-ruling gaps (wakes-only, still-paid cost on the unlock path); no src bug seen. Needs per-ruling named tests in out-of-turn-cancels.test.ts.
- 3.628 Eluding the Arms of Morpheus — LSJ 20010714-2 (Daring the Dawn) DONE v0.16.77 wave-455. G00123 LSJ 20090514 (Ambush) and ANK 20180623 (non-prey not offered) DONE v0.16.78 wave-456. STILL OPEN only ANK 20181122-2 ("can be used by a vampire who is already attempting to block"): the engine locks a blocker only when the block succeeds and Eluding needs a LOCKED vampire, so no fixture reaches an already-blocking locked vampire — needs a rules-judge look at what "already attempting" means for a locked user (e.g. after Eagle's Sight / a second attempt) before a test or a fix.
- 3.624 Eldritch Glimmer — DONE v0.16.77 (wave-455): the cost is PRINTED (raw "blood_cost": "1"), first-round gate and cost pinned, break-checked.
- 3.625 Elemental Stoicism — DONE v0.16.77 (wave-455): all three modes, G00033, G00154, burn on torpor; FIXED an engine defect: a superior multi-discipline mode needed superior in EVERY discipline, so "[FOR][obf]" was never offered to a vampire with only basic Obfuscate (new `discipline.basicOf` in spec.ts/compile.ts). Other cards printing a mixed-case superior icon pair (e.g. "[FOR][obf]") may carry the same defect: audit raw texts for a capital icon followed by a lower-case one inside a `{ all: [...] }` superior mode.
- 3.631 Elysium: The Arboretum — the referendum-burn text is DONE v0.16.77 (wave-455: Camarilla caller offered, Sabbat not, burn + +1 stealth). RTR 20001020 / LSJ 20001024 DONE v0.16.78 (wave-456: round 1 beforeRange suffices; Taste of Vitae offered and played at combat.endOfRound after the Arboretum ends combat; Sabbat negative control). 3.631 ticked.

- 2026-12-24 (11:30) batch v0.16.84: 3.636 Emergency Preparations and 3.660 Esbat ticked (wave-462, ruling tests only). NEW STUBS, rebuild each whole: 3.655 Epiphany (spec +1 stealth only; printed: "+2 stealth action. Requires an unmerged base vampire. Unlock this acting vampire and search your crypt, uncontrolled region, or ash heap for his or her advanced version to move to him or her. Shuffle your crypt afterward." no rulings), 3.658 Erosion (spec actionStealth 2 + bloodCost 1, wrong; printed: "+1 stealth action. [qui] D Put this card on a minion controlled by another Methuselah. The attached minion gets a strength of 0 and cannot use melee weapons. They can burn this card as a +1 stealth action. [QUI] As above, but the action to burn this card does not get +1 stealth." LSJ 19971211-2: resets base strength, modifiers apply after, later reset wins). 3.621 Michaelis and 3.648 Ensconced remain queued above.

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
- 3.551 Discern — check the "only usable when a monster is acting" gate (Imbued-adjacent; LSJ 20070403, LSJ 20070413: not playing a reaction card); spec types it combat, registry says Power.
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

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
