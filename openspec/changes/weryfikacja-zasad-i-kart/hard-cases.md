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

## Decided — do next

### Stubs found by the 2026-12-23 section 3 batch (3.363 3.365 3.369 3.375 3.384; 3.369 done v0.16.17) — rebuild each whole
Decision: do it — no owner decision needed (each handler in `src/cards/effects/cards.ts` prints far less than the card; big builds, one or two per batch).

### Stubs found by the 2026-12-23 audit (3.346 3.352 3.358 3.359) — rebuild each whole
Decision: do it — no owner decision needed (each handler in `src/cards/effects/cards.ts` prints far less than the card; big builds, one card per batch or two).
- 3.358 Cleave (~l.35205): plain maneuver. Missing: melee weapon choice / 1 conviction, +1 damage, immunity removal, burn at end of action. Imbued — check against the Imbued expansion change before building. Rulings TOM 19960225, LSJ 20060412, LSJ 20100211-2, LSJ 20060608.

### Stubs found by the 2026-12-23 (15:30) section 3 batch (3.387 3.388 3.395 3.396) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).

### Stubs found by the 2026-12-23 (18:40) section 3 batch (3.408 3.413 3.417 3.418; 3.408, 3.413 and 3.418 done) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.417 Consume the Dead (~l.35417): only +1 stealth. Missing: Nagaraja requirement, Ⓓ combat with wraith ally / burn wraith retainer (ANK 20240610 + item 7343: burn option unusable with a ready Nagaraja), the whole [REACTION] (remove from game instead of burn, blood gain). No tests.

### Stubs found by the 2026-12-23 (19:56) section 3 batch (3.423 3.430 3.432) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.423 Coordinate Attacks (~l.22494): only a maneuver. Missing: requirement (ready unlocked Blood Brother, same circle as another you control in combat), end-of-round "locks and enters combat with the opposing minion", opposing minion cannot play strikes first round, [SAN] optional maneuver. Ruling RTR 20030519 (after presses handled; playable if round ends prematurely), group Circle LSJ 20020609 (item 7345.100423).
- 3.432 Coterie Tactics (~l.22518): only +1 intercept. Missing: second same-sect ready unlocked vampire, block attempt on summed intercept, both lock, choose blocker. LSJ 20090509 vs 20090309 date mismatch in item 7347.100432 — check source. Group Forces Block attempt (ANK 20181122-2, LSJ 20010714-2, ANK 20180623).

### Stubs found by the 2026-12-23 (20:40) section 3 batch (3.436 3.440 3.446) — rebuild each whole
Decision: do it — no owner decision needed (handlers in `src/cards/effects/cards.ts` print far less than the card; big builds, one or two per batch).
- 3.436 Covenant of Blood (~l.29219): only +1 stealth (not printed). Missing: put in play, non-Camarilla vampire may enter combat with a Camarilla vampire of another Methuselah as a Ⓓ action, any vampire may burn the card as a Ⓓ action with -1 stealth for Camarilla, requirement ready. Group G00035 (LSJ 20100909, two actions not cross-restrictive). No tests.
- 3.440 Create Gargoyle (~l.29243): only +1 stealth. Missing: non-sterile requirement, put in play as 2-cap slave Gargoyle (same sect, vis + flight), master-discipline search (hand/library/ash heap), move up to 3 blood, cannot act this turn. Ruling ANK 20190203 (7355). Model on Creation Rites (becomesVampire).
- 3.446 CrimethInc. (~l.22587): three +1 stealth modes (wrong). Missing: [pro] unlock this Anarch, [qui] unlock another ready Anarch, [tha] put in play + minion-phase burn 1 pool to unlock a ready Anarch; only after resolution of a successful action requiring an Anarch / making the vampire Anarch. Rulings 7357 (LSJ 20070411), 7358 (LSJ 20080603/20050128), G00006, G00086.

### Test-only leftovers (2026-12-23 20:40, no src change needed expected)
- 3.441 Creation Rites: add tests for 7356 PIB 20150418 (blood move decided at resolution), G00054 (ash heap not a vampire; uncontrolled region stays vampire; crypt -> burned LSJ 20041201-2), hand/ash heap search; check "ready" on sponsor.
- (v0.16.32: 3.431 Corruption's Purge DONE — political-action enumerator lacked controllerMeetsRequirements, fixed, wave-415; Crematorium lock test added but 3.445 still open for the Harbinger of Skulls icon question: is it a requirement on a master? Creep Show once-per-turn test still open.)
- 3.431 Corruption's Purge (done), 3.442 Creep Show: negative tests (title unmet, referendum failed; once-per-turn, non-opposing). 3.445 Crematorium: raw clan Harbinger of Skulls — check icon requirement. 3.447 Crimson Fury covered.

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
