# VTES Game Rules Inventory

Inventory of all VTES game rules from the official Fifth Edition rulebook
(usenet.krcg.org / VEKN), with section citations and engine implementation
status. Sources: `docs/impulse-design.md` §10 (rulebook citations), plus
individual `docs/*-design.md` files for each mechanic.

## 1. Sequencing and impulse

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 1.1 | Universal sequencing rule ("impulse") — acting Methuselah first, then defenders/prey/predator, then all others clockwise | p. 8 (Advanced Rules — Sequencing) | `src/engine/` impulse cycle | implemented |
| 1.2 | Playing any effect rewinds impulse to the acting Methuselah | p. 8 | `src/engine/` impulse cycle | implemented |
| 1.3 | Window closes at quiescence (everyone passes consecutively) | p. 8 | `src/engine/` impulse cycle | implemented |
| 1.4 | Passing does not burn the right to play later (impulse rewinds) | p. 8 | `src/engine/` impulse cycle | implemented |
| 1.5 | Block-declaration pass is sticky per seat until target changes | p. 27 A.3, p. 25 | `src/engine/` ActionFrame | implemented |

## 2. Action lifecycle (states A / B / C)

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 2.1 | Action announced with target(s), cost, effects defined at announcement | p. 25 | `src/engine/` ActionFrame announce | implemented |
| 2.2 | Acting minion locks at announcement | p. 19, p. 25 | `src/engine/` ActionFrame | implemented |
| 2.3 | Action card set aside out of play until resolution | p. 25 | `src/engine/` ActionFrame | implemented |
| 2.4 | Directed vs undirected fixed at announcement | p. 25 | `src/engine/` ActionFrame | implemented |
| 2.5 | Political actions are always undirected | p. 25 | `src/engine/` ActionFrame | implemented |
| 2.6 | Action cost paid at resolution, only on success | p. 27 | `src/engine/` ActionFrame resolution | implemented |
| 2.7 | State A: one impulse cycle in `action.effects` | p. 27 | `src/engine/` ActionFrame state A | implemented |
| 2.8 | Declining block in state A sets `declinedBlocks` flag (final unless target changes) | p. 27 A.3, p. 25 | `src/engine/` ActionFrame | implemented |
| 2.9 | State B: block attempt in progress, target cannot change | p. 27 B | `src/engine/` BlockAttemptFrame | implemented |
| 2.10 | State C: blocks declined by all, one more impulse cycle | p. 27 C | `src/engine/` ActionFrame state C | implemented |
| 2.11 | Target change → back to state A, `declinedBlocks` cleared | p. 26, FAQ p. 46 | `src/engine/` ActionFrame | implemented |
| 2.12 | Resolution: cost paid, effects happen (success); card burned, cost unpaid, no effects (blocked) | p. 27 | `src/engine/` ActionFrame resolution | implemented |
| 2.13 | Modifier/reaction costs always paid when played, win or lose | p. 27 | `src/engine/` card play | implemented |

## 3. Blocking

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 3.1 | Directed: only targeted Methuselahs may block, clockwise if several | p. 25 | `src/engine/` block eligibility | implemented |
| 3.2 | Undirected: prey blocks first, then predator | p. 25 | `src/engine/` block eligibility | implemented |
| 3.3 | Block attempts repeatable at will; a minion may retry | p. 25 | `src/engine/` BlockAttemptFrame | implemented |
| 3.4 | Blocked if blocker's intercept ≥ acting minion's stealth | p. 26 | `src/engine/` stealth/intercept comparison | implemented |
| 3.5 | Stealth playable only "when needed" (blocked and intercept ≥ stealth) | p. 26, Rulings p. 47 | `src/engine/` legality predicates | implemented |
| 3.6 | Intercept playable only "when needed" (blocking minion, stealth > intercept) | p. 26 | `src/engine/` legality predicates | implemented |
| 3.7 | All stealth/intercept modifications last for duration of the action | p. 26 | `src/engine/` action-scoped state | implemented |
| 3.8 | Blocker locks on success, simultaneous with entering combat | p. 27 | `src/engine/` BlockAttemptFrame | implemented |
| 3.9 | Failed block attempt does not lock the blocking minion | p. 25, Rulings p. 48 | `src/engine/` BlockAttemptFrame | implemented |
| 3.10 | If action ends before block resolution, neither consequence occurs | Rulings p. 48 | `src/engine/` BlockAttemptFrame | implemented |

## 4. Card plays and "as played" window

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 4.1 | Playing any card/effect pushes a `CardPlayFrame` | p. 7 | `src/engine/` CardPlayFrame | implemented |
| 4.2 | `card.asPlayed` window: only cancel-as-played and wake effects legal | p. 7, p. 44 | `src/engine/` CardPlayFrame | implemented |
| 4.3 | Canceled card still "considered played" (once-per-action limits count) | p. 16 | `src/engine/` CardCanceled | implemented |
| 4.4 | Canceled action card: no lock, no cost, may replay it | p. 16 | `src/engine/` CardCanceled | implemented |
| 4.5 | Canceled non-action card: cost still paid | p. 16 | `src/engine/` CardCanceled | implemented |
| 4.6 | Canceled strike card: choose another strike | p. 16 | `src/engine/` CardCanceled | implemented |
| 4.7 | Wake effects playable in as-played window; waking ≠ unlocking | p. 44, Rulings p. 48–49 | `src/engine/` wake handling | implemented |
| 4.8 | "Lock X to do Y" barred while locked; "Lock X. Do Y" allowed while locked | p. 44, Rulings p. 48 | `src/engine/` legality predicates | implemented |

## 5. Combat

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 5.1 | Combat: seven steps per round | p. 29 | `src/engine/` CombatFrame | implemented |
| 5.2 | Step 1: Before Range — "before range is determined" cards | p. 29 | `src/engine/` CombatFrame | implemented |
| 5.3 | Step 2: Determine Range — default close; maneuvers offset; no two in a row | p. 29 | `src/engine/` CombatFrame | implemented |
| 5.4 | Step 3: Before Strikes — cards after range, before strikes | p. 29 | `src/engine/` CombatFrame | implemented |
| 5.5 | Step 4: Strike — acting minion chooses first, then opponent (ordered, public) | p. 30 | `src/engine/` CombatFrame | implemented |
| 5.6 | Default strike: hand strike for strength damage (default strength 1) | p. 30 | `src/engine/` CombatFrame | implemented |
| 5.7 | Strikes resolve simultaneously, except combat-ends first, then first strike | p. 33–34 | `src/engine/` CombatFrame | implemented |
| 5.8 | Step 5: Damage Resolution — prevent (one card at a time), then mend | p. 31–32 | `src/engine/` CombatFrame | implemented |
| 5.9 | Vampire burns 1 blood per unprevented normal damage; unmendable → wounded → torpor | p. 31–32 | `src/engine/` CombatFrame | implemented |
| 5.10 | Aggravated damage cannot be mended; normal damage handled before aggravated | p. 31–32 | `src/engine/` CombatFrame | implemented |
| 5.11 | Additional strikes: after first pair, acting decides first, one source per round ("limited"), same range | p. 30 | `src/engine/` CombatFrame | implemented |
| 5.12 | Step 6: Press — offsetting alternation, no two presses in a row | p. 32 | `src/engine/` CombatFrame | implemented |
| 5.13 | Step 7: End of Round — runs even if combat ended prematurely | p. 32 | `src/engine/` CombatFrame | implemented |
| 5.14 | Combat ends immediately if a combatant is no longer ready | p. 30 | `src/engine/` CombatFrame | implemented |
| 5.15 | Only combat cards playable by minions during combat (except cards explicitly playable by minions not involved) | p. 29 | `src/engine/` CombatFrame | implemented |

## 6. Referendums

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 6.1 | Political action succeeds → referendum frame | p. 28 | `src/engine/` ReferendumFrame | implemented |
| 6.2 | Votes castable in any order, immutable once cast | p. 28 | `src/engine/` ReferendumFrame | implemented |
| 6.3 | Ties fail | p. 28 | `src/engine/` ReferendumFrame | implemented |

## 7. Edge

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 7.1 | Successful bleed of amount ≥ 1 → acting minion's controller takes the Edge | p. 21 | `src/engine/` EdgeTaken | implemented |
| 7.2 | Edge can be taken from any target, including deflected | p. 21 | `src/engine/` EdgeTaken | implemented |
| 7.3 | Bleed of 0: successful action but no Edge | FAQ p. 46 | `src/engine/` EdgeTaken | implemented |
| 7.4 | Unlock phase: Edge holder may gain 1 pool | p. 17 | `src/engine/` unlock phase | implemented |
| 7.5 | Edge burnable for 1 vote | p. 28 | `src/engine/` referendum | implemented |

## 8. Unlock phase

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 8.1 | Minions unlock in unlock phase | p. 17 | `src/engine/` TurnFrame unlock | implemented |
| 8.2 | Stun counters: minion with stun counters does not unlock as normal; all counters from beginning of turn burned during unlock | p. 21 (stun rule) | `src/engine/` stun handling | implemented |
| 8.3 | Mandatory hunt when a minion has 0 blood | p. 21 | `src/engine/` hunt | implemented |

## 9. Victory points

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 9.1 | Oust window and one VP award | p. 34 (oust) | `src/engine/` victory points | implemented |

## 10. Card-type-specific rules

| # | Rule | Rulebook citation | Engine location | Status |
|---|------|-------------------|-----------------|--------|
| 10.1 | Master cards: one master phase action per turn (unless modified) | p. 14 | `src/engine/` master phase | implemented |
| 10.2 | Clan icon on a minion card is a requirement | p. 10 | `src/cards/` registry | implemented |
| 10.3 | No per-card copy limit in deck construction | p. 14 | deck builder | implemented |
| 10.4 | No crypt maximum in deck construction | p. 14 | deck builder | implemented |

## Notes

- Rulebook page references cite the Fifth Edition rulebook PDF.
- "FAQ" and "Rulings" refer to the rulebook's FAQ / Card Rulings chapters (p. 45–50).
- `docs/*-design.md` files hold the detailed design decisions for each mechanic.
- `docs/rules-reference/README.md` lists official rule sources and the local rulings database.
