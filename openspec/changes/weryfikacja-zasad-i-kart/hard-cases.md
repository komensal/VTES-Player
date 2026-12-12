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
Suggested answer (rules-judge kimi, Confidence: UNSURE): the printed "for each vote" suggests distributing as close to the full margin as the caps permit, not freely choosing less; the excess-cap case is not settled by the checked sources. Citations: Amici Noctis printed text; G00087 RTR 19951110, LSJ 19980107 and PIB 20150105 address different questions.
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

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
