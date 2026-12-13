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

### 3.2271 102274 | Amici Noctis
Question: Printed: "For each vote by which the referendum passed, distribute 1 blood from the blood bank among the ready Lasombra you control and your pool. A vampire cannot gain more than 1 blood this way. You cannot gain more than 1 pool this way or more than 2 pool this way if this acting Lasombra is titled." When enough capped recipients exist, must the player distribute the full margin rather than an arbitrary smaller amount? If the margin exceeds the combined caps, is the card unusable or does the player distribute the capped maximum?
Checked: Official raw card text; `npm run rules:lookup -- "Amici Noctis"` (no direct ruling; G00006 covers ordering and G00087 covers post-effect timing/automatic passes only); rulebook pp. 28 and 35; handler `distributePerVoteMargin` currently offers every subset/pool split up to the margin. `docs/referendum-margin-design.md` §4 calls partial distribution a reading, not an official ruling. Wave 239 tests automatic-pass zero, post-oust timing and a full two-point distribution, but deliberately does not assert that a partial positive-margin distribution is legal.
Suggested answer (rules-judge Opus 2026-12-13, Confidence: UNSURE): yes — hand out min(margin, ready Lasombra + pool cap), the player choosing only WHO receives; the excess is lost and the card stays playable. "Distribute" has no "up to"/"can", unlike Erlik (200434) "can distribute up to 5 blood" and Voter Captivation (102131) "move up to 2"; the caps limit the gain, not the play. No direct ruling exists.
Earlier suggestion (kimi, UNSURE): the printed "for each vote" suggests distributing as close to the full margin as the caps permit, not freely choosing less; the excess-cap case is not settled by the checked sources. Citations: Amici Noctis printed text; G00087 RTR 19951110, LSJ 19980107 and PIB 20150105 address different questions.
Decision: —

### 3.1240 101240 | Monocle of Clarity — is a menu of questions enough?
Question: Printed: "you can ask any Methuselah a yes-or-no question pertaining to the game." The engine offers a fixed menu of 6 questions (docs/monocle-question-design.md), not any question. Keep the menu, or let a human type a question to a human (an AI answering only the menu)?
Checked: review of the kimi commits 2026-12-13; LSJ 20021122-4, LSJ 20030908, LSJ 20021212. The menu is correct for what it offers, but it is a subset of the card (no-partial-cards rule).
Suggested answer: free text between human seats, menu when an AI asks or answers.
Decision: —

### 3.678 100678 | Eye of Hazimel — the recorded decision contradicts rulings
Question: Printed: "it inflicts 5 unpreventable environmental damage on the bearer." The owner decided on 2026-12-07 that this bypasses immunity and reduction, on a question that said "no ruling on record". There are rulings, and they say the opposite. Keep the decision, or follow the rulings?
Checked: G00026 "Immune means damage is not inflicted, even if non-preventable or outside combat" [LSJ 20010627, LSJ 20010629, LSJ 20090304-1]; LSJ 20100514 (reducing or being immune works on unpreventable damage, said of Talbot's Chainsaw). Talbot's Chainsaw and Gnaeus Aemilius Augustinus follow the rulings since v0.14.64; only Eye of Hazimel still bypasses them.
Suggested answer (rules-judge Opus, SURE on the rulings): follow the rulings.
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

### 3.515 + 7395.100515 + 7396.100515 | Deep Song — Obedience and Nar-Sheptha combat-role timing
Question: Printed: "[ani] Ⓓ Bleed with +1 bleed. [ANI] Frenzy. Ⓓ Enter combat with and lock a vampire. The target vampire is considered the acting minion during that combat." Finish the card and both ruling assertions: ANK 20200702 requires the simultaneous lock/combat effects to be lost when Obedience ends the action; ANK 20211022 requires a later acting-minion change, specifically Nar-Sheptha, to take precedence.
Checked: Official raw text and `npm run rules:lookup -- "Deep Song"` and `"Nar-Sheptha"`; existing ordinary basic/superior scenarios in `last-buildable.test.ts` and cancellation coverage in wave 181. `src/cards/effects/cards.ts` gives Nar-Sheptha only `retainerLife: 1`, omitting its printed +2 hand size and dynamic role override; `CombatFrame.acting` has no later-effect override or burn-restoration mechanism. No named tests yet assert either Deep Song ruling.
Decision: do it — no owner decision needed (a dynamic combat-role override with burn restoration, Nar-Sheptha's hand-size and new-combat lifecycle, and multi-card kernel fixtures; write the design note first).

### 3.476 100476 + 100476 siblings | Crypt's Sons — "continue as if unblocked" needs the action card in the ash heap
Question: LSJ 20070808-1 (G00099): the continuation moves the action card from the ash heap back to limbo; "if the action card is not in the ash heap, then the action cannot be continued". Crypt's Sons never checks this. It can only be seen with Reinforcements (101590, removed from the game even if blocked) and Massassi's Honor (101186, takes the cards out of the ash heap); Wamukota (201463) prints the same clause and also meets Swarm (101914, goes onto the acting minion when blocked).
Checked: rules-judge Opus 2026-12-13, SURE (rulebook p. 27: the card is burned AND THEN the block is resolved); it overrules kimi's v0.14.44 verdict. Reinforcements, Massassi's Honor and Wamukota are stubs today, so the condition cannot be tested before they are built.
Decision: do it — no owner decision needed (big: build Reinforcements, Massassi's Honor and Wamukota's ability, then refuse breakBlock when the action card would not be in the ash heap; 3.476 was un-ticked for this)

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
