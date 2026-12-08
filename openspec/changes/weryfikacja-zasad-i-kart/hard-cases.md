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

(none)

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

### 3.173 100173 | Blackmail / lockVampire — may a locked vampire be targeted?
Question: Card: "Lock a ready vampire." A locked vampire is still in the ready region, so it seems a legal (if pointless) target; the engine's lockVampire enumerator hides already-locked minions (compile.ts ~1952). Should the basic be offered on a locked vampire (no effect)? Edged Illusion's damage half already lets a locked minion be chosen.
Checked: compile.ts lockVampire enumerator; no ruling on record. (batch v0.13.70)
Decision: owner 2026-12-07: yes — a locked vampire is still a legal target of "Lock a ready vampire" (no effect). Offer it and test.

### 3.205 100205 | Blood of the Cobra — does a "+N damage to ranged strikes" bonus apply to the copied hand/melee portion?
Question: Card: "(if the chosen strike is a hand strike, the hand strike's damage is not ranged and this strike is not a hand strike)". RTR 20010711: "the strike is ranged, but the hand or melee weapon portion of the strike is still only effective at close range." Should a bonus that adds damage to RANGED strikes (e.g. Noluthando's rangedDamageBonus) add to that hand / melee damage? The card's words point to no; no ruling covers it. Engine: engine.ts pushPendingDamage reads cf.strikes[side].ranged.
Checked: rules-judge 2026-12-07 (settled: the strike is ranged for range checks; hand-strike bonuses do not apply; only the hand/melee damage part is ineffective at long range).
Decision: owner 2026-12-07: yes — the rules-judge verdict stands: the strike is ranged for range checks; ranged-damage bonuses do NOT add to the copied hand/melee damage. Build and test.

### 3.37 100037 | Alamut — may a LOCKED vampire receive the votes?
Question: "you can burn X counters from this card to give a vampire you control +X votes." The handler offers only ready vampires (`isReady`); the card does not say ready. Should locked vampires be offered? Also the handler's `pool <= 1` guard on the gain is not printed.
Checked: card-checker v0.13.96; no ruling on the card.
Decision: owner 2026-12-07: yes — a LOCKED vampire you control may receive the votes; remove the unprinted `pool <= 1` guard. Test both.

### 3.41 100041 | Alvusia — in which action steps may the +1 bleed be burned?
Question: Group ruling G00117 (ANK 20231124, LSJ 19970718): "can only be used during a bleed action before Action Resolution." The handler allows every step except afterResolution, including "blocked" and steps A-C. Are all of those "before Action Resolution"?
Checked: card-checker v0.13.96.
Decision: owner 2026-12-07: yes — usable during a bleed action before the block resolves (steps before a block succeeds); NOT once the action is blocked, and not after resolution. Test each step.

### 3.285-ish + 3.84 100284 + 100084 | Camarilla Exemplary AND Archon (3.84 stays unticked for this alone) — LSJ 19970707 "a vampire with no blood can still block, they burn what they can"
Question: Card: "any vampire attempting to block that vampire burns 1 blood." The engine's block enumeration (tollAffordable) hides `block:` for a vampire whose blood is below the toll (and blood 0 = not ready), so a blocker with 0 blood (or 1 blood facing two copies) cannot block. Ruling LSJ 19970707 says it can block and burns what it can. Is that 1997 ruling still valid under current torpor rules (0 blood = torpor), or must a short-blooded blocker be allowed to block?
Checked: wave-203 pins every other Archon ruling (RTR 20030519 per-copy rush, LSJ 19980225, LSJ 20100909; LSJ 20080604 n/a); only the no-blood block is missing. wave-201 pins one copy, LSJ 19980225 cumulative, same-vampire-twice; the no-blood clause fails against the engine. Also affects Archon (same blockToll).
Decision: owner 2026-12-07: yes — LSJ 19970707 still applies: a vampire with too little blood (0 blood is still ready, p. 21) may block and burns what it can. Fix blockToll / tollAffordable for both Exemplary and Archon, test, then tick 3.84.

### 3.1781 101781 | The Signet of King Saul + Unleash Hell's Fury (102076) — UHF needs a pseudo-minion blocker: design review before kernel code
Question: UHF text: "[dai] Put this card in play. This card can attempt to block an action directed at you (or a card you control) and is considered a 9-capacity infernal vampire with +2 intercept during that attempt; if successful, the acting minion takes 1 unpreventable environmental aggravated damage and this card is burned." The spec in supported.json is `prevent 2 + actionStealth`, which is not the printed text. Building it means a blocker that is NOT a MinionState: `blockOptions`/`mayAttemptBlock`/`currentIntercept`/`declareBlock`/`BlockAttemptFrame.blocker` and every cancel/fail card are keyed by minion id. Rulings to honour: 0 blood while attempting (cannot pay blood costs, cannot "burn X blood to attempt to block" but CAN be blocked-by "any vampire attempting to block burns 1 blood"), can block even if locked, never locks, same minion for every attempt (ANK 20210627/20211207/20220116, LSJ 20100210/20100301/20091203, ANK 20230226/20211112-2/20230317), plus ANK 20190501 "cannot block the Signet's bearer" (9 capacity >= 8). Options: (a) a transient synthetic MinionState pushed for the attempt (touches every minion-array reader), (b) a `blocker: { pseudo: cardId }` variant on the frame, with derived reads taught the id. Or remove UHF from supported.json until built. Which, and may it be done as a design doc first (CLAUDE.md: design before kernel code)?
Checked: v0.14.29 (second pass of this item — first queued v0.14.28): cards.ts:37534 spec; engine.ts blockOptions ~16700 / declareBlock ~17845 / startAutoBlock ~6280; derived.ts mayAttemptBlock ~2420; rules:lookup 102076. Signet's `cannotBeBlockedBy.minCapacity` clause itself is right and tested.
Decision: owner 2026-12-07: yes — design the pseudo-minion blocker in a design doc, then build and test it without waiting for review.

## Resolved

Moved to `hard-cases-resolved.md` — append finished entries there.
