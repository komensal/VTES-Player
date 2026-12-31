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

### 3.783 100783 | Fractura [STR] — may X be 0?
Question: "[str] This vampire gets X additional strikes (limited) each round... [STR] As [str] above, and this vampire gets +1 strength for the remainder of this combat." Cost X blood. May [STR] be played with X = 0 (pay nothing, only +1 strength)?
Checked: rules-judge (opus) 2026-12-24: [str] is Striga (needs the Striga master, two for [STR]); X is the cost, played in the additional-strike step; +1 strength independent of X: SURE. X=0: UNSURE; suggested YES. Built that way (wave-490: basic X>=1, superior X>=0; X=0 does not use the limited source). To close: confirm, then tick 3.783.
Decision: —

### 3.767 100767 | Forger's Hammer [POT] — built v0.17.09, one point open: what does "cost reduced by 1 blood or 1 pool" do after the cost was paid?
Question: "[POT] As above, and the cost of this weapon is reduced by 1 blood or 1 pool." The Hammer is played after the equip resolved, so the cost is already paid. Built as a refund of 1: pool to the Methuselah if the weapon prints a pool cost, else 1 blood to the equipping vampire from the bank (capped at the weapon's printed cost). Alternatives: no refund possible (text is moot), or the player chooses blood vs pool for a weapon with either.
Checked: no rulings on the card (rules:lookup), G00148 only covers damage. Tests tests/cards/library-verify-wave-486.test.ts (window, melee/non-unique gate, [pot] gate, put-on-weapon, refund vs no refund) break-checked. To close: confirm/reject, then tick 3.767.
Decision: —

### 3.756 100756 | Follow the Alpha — who acts first in the NEW combat?
Question: "This Gangrel antitribu enters combat with the opposing minion. The first round of this new combat, the opposing minion cannot use maneuvers." Neither combatant is the action's acting minion, so the Fast Reaction precedent does not settle which side is acting. rules-judge (opus): UNSURE (Blissful Agony LSJ 20011214-3: opponent goes first; Taunt the Caged Beast LSJ 20070319: prey first). Suggested: the Follow the Alpha antitribu acts first. Everything else SURE (see the Decided entry). To close: confirm, then build as Decided.
Decision: —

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

### 3.789 100789 | Free Fight — built (v0.17.35), two points open
Question: "Once each round before range is determined, or whenever your combatant leaves the ready region, you may choose one of these ready Blood Brothers to become the combatant instead (and combat continues)." (Q1) Do effects the OPPOSING side already applied to the replaced vampire stay with that vampire, or pass to the newcomer? (Q2) If the acting vampire is swapped out, is the newcomer the acting minion of the ACTION (resolution, cost, continuing, after-action effects), or only the acting side's combatant?
Checked: rules-judge (opus) 2026-12-25: SURE on locked combatant may play it, zero Brothers legal, same round continues, whole-combat effects stay, own effects stay with each vampire, [SAN] press for every Brother; UNSURE on both questions (LSJ 2005-10-06 only says "Just go by card text" for Q1; nothing on Q2). Built and tested (tests/cards/library-verify-wave-516.test.ts, docs/free-fight-design.md) with the suggested answers: Q1 = stay with the replaced vampire; Q2 = the original stays the acting minion of the action. To close: confirm or reject, then tick 3.789.
Decision: —

### 3.899 100899 | Hay Ride — does "your next action" carry over to your next turn?
Question: "[san] Choose a Blood Brother of the same circle as this Blood Brother. As your next action, the chosen Blood Brother can play the action card used for this action from your ash heap as if from your hand. [SAN] As above, but this card costs 1 fewer blood." If you take no other action this turn, does the permission carry over to your first action next turn?
Checked: rules-judge (opus) 2026-12-28: UNSURE on the carry-over only; suggested YES, it carries over until you take your next action (no turn limit in the text), and lapses if the chosen vampire or the action card leaves. SURE on the rest: the acting Blood Brother may choose itself; the permission lapses when you take any other action first; "this card costs 1 fewer" is Hay Ride itself (superior costs 0). Rulings RTR 19980623, LSJ 20081126, G00003. Spec is still a stub (+1 stealth). To close: answer, then move to "Decided — do next" with Decision: build.
Decision: —

### 3.916 100916 | Hidden Lurker — built v0.17.57 (wave-519), one point open: who is the acting side of the NEW combat?
Question: "[obf] Lock this vampire. This vampire enters combat with the blocking minion." Neither combatant is the action's acting minion (same point as Follow the Alpha 3.756 above). Built: the Lurker vampire (who enters combat) is the acting side, as in Coordinate Attacks.
Checked: rulings 7700-7703 tested and break-checked in tests/cards/library-verify-wave-519.test.ts. To close: confirm (answer together with 3.756), then tick 3.916 and 7700-7703.
Decision: —

### 3.1905 101905 | Superior Mettle — may a vampire with exactly 1 blood play [FOR]?
Question: "[FOR] As above, and each round of this combat, this vampire may burn 1 blood to prevent all damage from the opposing minion's initial strike for that round." KRCG group G00097 "Burn blood for effect (mandatory)" lists this card at [FOR]: "The card cannot be played if the minion cannot afford to burn the blood. [ANK 20210226]". Does [FOR] therefore need 2 blood to play (1 cost + 1 to burn)?
Checked: rules-judge (opus) 2026-12-30: UNSURE (similar optional cards — Form of Mist, Lead Fist, Improvised Tactics — are left out of G00097; the ANK post is not in the repo). Suggested: follow the listing, require 2 blood; later burns stay optional. Built today: playable with 1 blood (not changed). Everything else is tested in tests/cards/library-verify-wave-542.test.ts (the burn is now a real choice). To close: confirm or reject, add the gate if confirmed, then tick 3.1905.
Decision: —

### 6208.200179 200179 | Beast, The Leatherface of Detroit — which cards are "action cards"? (built v0.18.14, two points open)
Question: "Beast cannot play action cards." (Q1) May Beast play a POLITICAL ACTION card to call a referendum? The rulebook lists political action cards as their own type, apart from action cards. (Q2) A card printed Action/Reaction or Action/Combat: may Beast play it for its reaction/combat half?
Checked: rules-judge (opus) 2026-12-31: UNSURE on both; SURE that Action, Equipment, Retainer and Ally cards are barred and that bleed, hunt and actions granted by cards in play are not. Suggested: Q1 = yes, he may (separate printed type); Q2 = no (the card has the Action type). Built that way; tests/cards/library-verify-wave-544.test.ts (rulings 8728/8729 ticked). To close: confirm or reject, then tick 6208.200179.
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

### 3.551 100551 | Discern — Imbued power (Judgment)
Text: "[REACTION] +1 intercept. Only usable when a monster is acting." Rulings LSJ 20070403, LSJ 20070413 (usable when reactions can be used; does not count as playing a reaction card). Spec (cards.ts ~39410) has neither the monster gate nor the not-a-reaction behaviour, no test. Build with the imbued change.

### 3.612 100612 | Edge Explosion — IMBUED Gehenna event, empty spec (found by the 2026-12-24 10:30 batch)
Text: "Gehenna. Requires at least one other Gehenna card in play. Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap. An imbued can only gain 1 conviction this way each turn." Ruling G00009 PIB 20121031 (requirement checked only when playing). Build with the imbued change.

### 3.348 The Church of Vindicated Faith — imbued card, empty spec (found by the 2026-12-24 batch)
Text: "Master: unique location. Requires a ready imbued. When an imbued successfully performs an action, lock this card to move 1 blood from the blood bank to an imbued in your uncontrolled region." Handler is an empty entry (poolCost 1, unique) and no test. Build with the imbued change.

## Decided — do next

### 3.2064 102067 Undue Influence — only +1 stealth built (found by the 2026-12-31 03:40 batch; tasks 3.2064, 8522.102067, and the ruling item 7165.100198 touches it)
Text: "+1 stealth action. Requires an Anarch. Choose a vampire in your uncontrolled region. [chi] Ⓓ Move 1 blood from a crypt card in any uncontrolled region to the chosen vampire. [pre] Ⓓ Bleed. If the bleed is successful, add 1 blood to the chosen vampire. [qui] Add 1 blood to the chosen vampire. If the amount of blood equals or exceeds their capacity, move them to your ready region." Missing: Anarch requirement, uncontrolled target, all three effects, the move to ready. LSJ 20060623 (no uncontrolled vampire → unplayable); BCAN (100198) affects it [ANK 20240118-2] [LSJ 20060414].
Decision: do it — no owner decision needed (three uncontrolled-region effects in one card)

### 3.1255 101255 Muricia's Call — only +1 stealth built (found by the 2026-12-31 03:40 batch)
Text: "+1 stealth employ retainer action. [ani] Search your library for a retainer that requires Animalism. This vampire employs that retainer (pay cost as normal). Shuffle your library afterward. [ani][spi] As [ani] above, and the retainer has an additional life. [ANI][SPI] As [ani][spi] above, and unlock this acting vampire at the end of the turn." Missing: the search and employ (extend `searchHandOrLibraryPlay`: library only, discipline filter), the combo modes, the extra life, the end-of-turn unlock; it is an EMPLOY action (group G00132 rulings).
Decision: do it — no owner decision needed (new search filter and two new riders)

### 3.2162 102165 Web of Knives Recruit — only +1 stealth built (found by the 2026-12-31 03:40 batch; tasks 3.2162, 8598.102165)
Text: "+1 stealth action. Put this card in play in your uncontrolled region with 3 training counters. During your unlock phase, burn 1 training counter from this card. You can burn training counters from no more than two Web of Knives Recruit cards each unlock phase. After the last training counter is burned, move this card to your ready region; it becomes a 3-capacity (non-unique) Independent Assamite with Celerity [cel], Obfuscate [obf], Potence [pot], Quietus [qui] and 3 blood who is Blood cursed." LSJ 20060616-2: putting it in play is not an action to put a vampire in play (no BCAN -1 stealth). Also check the spec's `unique: true` and `poolCost: 1` against the raw data.
Decision: do it — no owner decision needed (library card that becomes a vampire from the uncontrolled region)

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
