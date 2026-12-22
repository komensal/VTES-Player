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

## Imbued expansion — parked for its own change

Owner decision 2026-12-07: Imbued (and conviction) are IN SCOPE and must be
fully playable per the rules, whatever engine changes that needs. That is
a separate OpenSpec change. Verify batches NEVER take these entries.

### 3.198 + 3.248 + 3.612 | Blood Cult Awareness Network, Break the Code, Edge Explosion — IMBUED-only cards, supported but EMPTY
Question: BCAN: "Requires a ready imbued in play. Whenever there are any ready imbued in play, any action to put a vampire or ghoul in play or to add counters to an uncontrolled vampire gets -1 stealth and costs an additional blood or life." Break the Code: "Imbued get -1 intercept when attempting to block monsters. A ready monster can enter combat with an imbued as a Ⓓ action." Edge Explosion: "Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap…" Imbued and conviction are out of scope (CLAUDE.md), so these can never do anything in this pool, yet supported.json lists them with empty handlers. Remove them from supported, or build them?
Checked: card-checker 2026-12-07; handlers cards.ts ~37875 / 37897 / 37941 empty; rulings LSJ 20060414, ANK 20240118-2 (BCAN) only.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.
Progress (batch v0.14.95, wave-308): Feast of the Soul's Secrets ruling 8656.102248 ("Is affected by Blood Cult Awareness Network, when choosing a younger vampire in your uncontrolled region" [LSJ 20060414] [ANK 20240118-2]) belongs to THIS card: BCAN's spec is still empty (cards.ts ~38048, modes basic effects []), so Feast's uncontrolled-rider choice cannot be exercised against it. 8656 stays unticked until BCAN is built here; Feast 3.2245 + 8655 verified in wave-308 (declared-target timing included). Test file carries the not-applicable comment naming 8656.102248.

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

## Decided — do next

### 3.240 + 3.263 + 3.274 | Border Skirmish, Brutal Influence, Business Pressure — specs are stubs, build them whole
Question: batch v0.15.69 found three supported cards whose spec does not match the print (card-checker; spec in `src/cards/effects/cards.ts`).
- Border Skirmish (100240): "+1 stealth action. Requires a ready anarch. [D] Each other Methuselah discards one card at random from his or her hand, and this anarch unlocks at the end of the turn." Spec is only `actionStealth 1`; the [D] discard-at-random + `unlockAtEndOfTurn` are missing (primitives exist: `bleedRiders.discardRandom`, `ops.unlockAtEndOfTurn`).
- Brutal Influence (100263): "[pot] [D] Bleed at +1 bleed. When the action is announced, this vampire may lock X Orun on him or her to get an additional +X bleed. [POT] +1 stealth action. Lock X Orun on this vampire to move X blood from the bank to a younger Laibon in your uncontrolled region." Spec has one [pot] mode with +1 stealth (not printed there), no superior mode, no Orun lock, no blood move; `limited: true` unverified. Ruling ANK 20221208 (7223.100263): Orun may be locked even if the vampire is not Laibon, then none burns.
- Business Pressure (100274): "Only usable during the polling step of a political action. [pre] Methuselahs can burn pool to get votes during the resolution of this card... +2 votes for each pool they burn. [PRE] As above, but +3 votes for each pool." Spec is `modifyStealth 1` — wrong card. Rulings RTR 19960530 (7234), RTR 20040501 (7235, not before terms are set), G00022 (not during an automatically passing referendum).
Checked: card-checker 2026-12-22; no tests exist for any of the three.
Decision: do it — no owner decision needed (three rebuilds incl. a new vote-burning prompt; too big to fit with the rest of this batch). Tick 3.240, 3.263, 3.274, 7223.100263, 7234.100274, 7235.100274 when whole + tested.

### 3.256 + 3.280 (+ 8891.200955, 9015.201446) | Brother in Arms, Call the Great Beast — vampire-creating actions
Question: both specs are stealth/prevent stubs; neither creates a vampire. Brother in Arms (100256): "Requires a ready, non-sterile Salubri antitribu with capacity above 2. Put this card in play; it becomes a 2-capacity non-unique Salubri antitribu ... with basic Valeren. Move 1 blood from the acting vampire to this vampire. This vampire cannot act this turn. During your unlock phase, burn excess ready Brothers in Arms." Call the Great Beast (100280): ritual counters = capacity, +1 stealth action to add a counter, at 11+ the Baali burns and the card becomes a 9-capacity unique clanless Independent infernal vampire with 3 chosen disciplines (rulings 7237/7238.100280: sterile cannot do it, LSJ 20101130 one at a time; ANK 20180723 on Mata Hari 8891.200955 / Vidal Jarbeaux 9015.201446: capacity above 10 -> vampire burns and card is put into play; G00054: created vampire not in ash heap (LSJ 20020115), stays a vampire in uncontrolled region (RTR 19990712), burned instead of crypt (LSJ 20041201-2)). Spec also sets `unique: true` on both with no unique marker in raw data — check the scan. Share one "action creates a vampire" mechanic; write `docs/created-vampire-design.md` first.
Checked: card-checker 2026-12-22; no tests.
Decision: do it — build (new mechanic: card becomes a vampire; too big for this batch).

### 3.251 + 3.259 + 3.282 (+ 7240-7242.100282) | Bribes, The Bruisers, Call the Wild Hunt — test gaps only
Question: specs look right; missing named tests. Bribes: PIB 20150105 / LSJ 19980107 (not usable in an automatically passing referendum — also G00022 for Business Pressure). Bruisers: G00036 / LSJ 20090324 (directed at a card = directed at its controller; name the id). Wild Hunt: LSJ 20040210 (no immunity to a Frenzy played earlier), LSJ 20060215 (animals drawn as replacements cannot be discarded), "only before range is determined", "one per vampire per combat", basic mode frenzy immunity — add positive + negative tests and break-check.
Checked: card-checker 2026-12-22.
Decision: do it — no owner decision needed (test fixtures for frenzy and referendum windows).


## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
