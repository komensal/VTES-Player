# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a rules question `rules-judge` was UNSURE
  about, a scope question, or missing data. Never "hard to build" — that
  is built (owner 2026-12-07). Batches never touch these. The owner answers by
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

### 3.1186 101186 | Massassi's Honor — built (v0.14.72), three edge points open
Question: "After this action, the chosen Osebo must attempt the same action…". (a) Does the repeat come before OTHER pending mandatory actions (a 0-blood minion's hunt), or does the player pick the order? (b) "Choose a ready unlocked Osebo you control who could take that action": may the blocked Osebo choose itself, if it is unlocked? (c) If the chosen Osebo is locked during the first action and unlocked again before it ends, is the repeat still possible?
Checked: card built and tested (tests/cards/library-verify-wave-254.test.ts, docs/forced-repeat-design.md). rules-judge 2026-12-13 (UNSURE on these three only) suggests, and the code does: (a) player's choice, rulebook p. 19; (b) yes, the text does not exclude it; (c) yes, only the state when the repeat is due counts. To close: confirm, or say what differs, then move to "Decided — do next" and tick 3.1186.
Decision: —

### 3.162 100162 | Biothaumaturgic Experiment — employer without the retainer's Discipline (ruling 7132)
Question: "[tha] Employ an animal retainer from your hand ignoring requirements (pay cost as normal)." May a vampire with no Animalism employ Raven Spy ("[ani] The employer gets +1 intercept. [ANI] As above, but Raven Spy has 2 life.") through it, and at which version?
Checked: rules-judge 2026-12-14 SURE: yes, at the basic version (1 life, +1 intercept), and a non-Ravnos may employ Feral Hound: "If you're not having to meet the requirements, then you use the basic level" [LSJ 20100302-1]. UNSURE only whether a vampire with superior Animalism may take [ANI]; suggested yes [LSJ 20080803]. The code does this (tests/cards/library-verify-wave-301.test.ts, play-from-hand.test.ts). The owner said on 2026-12-14 that a retainer with a Discipline or clan icon needs a vampire who has it — true for every normal play; not yet asked with the words "ignoring requirements" in front of them.
Decision: —

### 4.5 201529 | Alexa Draper (G6) — may she buy a vote while in torpor?
Question: "During the polling step of any referendum, Alexa can discard a card requiring Dominate [dom] to get +1 vote." Should a vampire in torpor be offered this discard (same for Yewon Ong and the other "discard for +1 vote" vampires)? Today the engine offers it, and the bought vote is added.
Checked: everything else on the card is tested and break-checked (tests/cards/library-verify-wave-261.test.ts). Rulebook p. 28 "A minion's votes and ballots can be used only when the minion is ready"; torpor: "cannot cast any votes or ballots (they must abstain)". KRCG group G00027 [LSJ 20011022] "usable in torpor" lists Yewon and Modius but not Alexa (tests/cards/library-verify-wave-248.test.ts pins it for Yewon). rules-judge 2026-12-13 (UNSURE) suggests: NO offer for any vote-buying vampire — the vote cannot be cast, so it only throws a card away; G00027 is a general "card text applies" answer, not about votes. To close: confirm or reject, then move to "Decided — do next" and tick 4.5.
Decision: —

## Imbued expansion — parked for its own change

Owner decision 2026-12-07: Imbued (and conviction) are IN SCOPE and must be
fully playable per the rules, whatever engine changes that needs. That is
a separate OpenSpec change. Verify batches NEVER take these entries.

### 3.198 + 3.248 + 3.612 | Blood Cult Awareness Network, Break the Code, Edge Explosion — IMBUED-only cards, supported but EMPTY
Question: BCAN: "Requires a ready imbued in play. Whenever there are any ready imbued in play, any action to put a vampire or ghoul in play or to add counters to an uncontrolled vampire gets -1 stealth and costs an additional blood or life." Break the Code: "Imbued get -1 intercept when attempting to block monsters. A ready monster can enter combat with an imbued as a Ⓓ action." Edge Explosion: "Each imbued can have (and use) one power card for which he or she doesn't meet the requirements. An imbued who performs a successful action may gain 1 conviction from his or her ash heap…" Imbued and conviction are out of scope (CLAUDE.md), so these can never do anything in this pool, yet supported.json lists them with empty handlers. Remove them from supported, or build them?
Checked: card-checker 2026-12-07; handlers cards.ts ~37875 / 37897 / 37941 empty; rulings LSJ 20060414, ANK 20240118-2 (BCAN) only.
Decision: owner 2026-12-07: the Imbued expansion is IN SCOPE and must be fully playable — built under its own change, not by verify batches.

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

### [sonnet] 7402.100519 Delaying Tactics + Bujo — Bujo clause needs Bujo

Ruling: "Will only retrieve a political action card played from hand; a referendum from a card in play (Rumors of Gehenna, Bujo) is only cancelled, nothing is retrieved."

Decision: do it — no owner decision needed (build the missing mechanic). The Rumors of Gehenna clause is done and tested (`7402.100519` in `tests/cards/library-verify-wave-300.test.ts`). The Bujo clause cannot be exercised: Bujo (3.265, supported.json true) has a spec of only +1 stealth and calls no referendum. Implement Bujo's referendum (with 3.265 / 7227.100265), then add the Bujo case to that test and tick 7402.100519.

### [sonnet] The Erciyes Fragments on an ACTION card — burned goes to the wrong place

Decision: do it — engine defect. A political action card played from The Erciyes Fragments (the prey's card) should be removed from the game when it is burned, instead of going to the acting seat's ash heap. Wave-186 covers masters only. Needs a scenario test with a political card and a fix where the action card is burned at resolution.

### 8269.101711 Secure Haven — only the Shattering Crescendo clause is left
Ruling: "Choosing is targeting … Actions that choose the vampire cannot be played against him (eg. Propaganda, Spirit Marionette, Shattering Crescendo)". Done and tested (waves 301, 302): the +1 pool for The Rack, Toreador Grand Ball, Piper and Tend the Flock, and the Spirit Marionette and Propaganda choices.
Decision: do it — no owner decision needed (build the card). Shattering Crescendo's spec is wrong (two "prevent" modes, not "inflict 2 unpreventable damage on each of up to two minions"). Build it with its own library item, exclude havened minions from its choice, then tick 8269.

### 3.2223 102226 Haqim's Law: Retribution — rulings 8638-8640 (listed under 3.2220 by a task-list parse artifact)
"Once per action (multiple...)", Mask of a Thousand Faces interaction, and "only by an acting bleeding minion": ticked as not applicable under Form of the Bat; verify them when 3.2223 is done.

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
