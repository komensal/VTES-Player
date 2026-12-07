# Tasks

Every wave below follows the CLAUDE.md card workflow: read text and rulings
(`npm run rules:lookup`), CardSpec or bespoke handler (never special-case
the loop), deterministic `runTrace` scenario test with negative space,
version bump +0.0.1, `npm run typecheck`, `npm test`, `npx vite build`,
`npm run simulate`, regenerate `docs/card-status-by-set.md`, update
`docs/partial-support.md` and `docs/pool-widening-design.md` §6. Re-run
`derive-counts.cjs` for every count you report.

## 1. Owner gate: design doc and answers

- [ ] 1.1 Get the owner's answers to design.md §7 Q1–Q5 and record them in design.md; verify each question has a dated "Decision:" line
- [ ] 1.2 Write `docs/imbued-design.md` (rules table, D1–D8, option ids, the classified list of every `inTorpor` / ally-zero-life / `kind ===` read site, the monster classification of every pool ally and retainer); verify the owner has reviewed it before any task in group 3 starts
- [ ] 1.3 If Q4 = (a): flip the 45 Imbued-dependent library cards to unsupported in `config/supported.json`, run `npm run cards:registry`, regenerate `card-status-by-set.md`; verify `no-partial-cards.test.ts` stays green and the deck builder no longer offers them

## 2. Audit the existing scaffolding

- [ ] 2.1 Audit every imbued/conviction/power line from commit `450f606` (`state.ts` `imbued`/`incapacitated`/types, `engine.ts` `isPowerCard` path, `cards.ts` Abjure, Ambulance, conviction specs, The Fourth Cycle burn) against design.md §1; record each as keep / fix / delete in `docs/imbued-design.md`, with a failing or passing test per line
- [ ] 2.2 Add a test that fails while any of the 45 cards is supported but inert (pins the reason, not the count); verify it fails on the current tree or after 1.3 passes

## 3. M1 — imbued minion core (kernel)

- [ ] 3.1 Registry: build imbued crypt defs (creed, virtues, life, group) behind a flag that keeps them out of the pool; verify a registry test reads all 20 with correct creed/virtues/life and the pool count is unchanged
- [ ] 3.2 Influence: imbued in the uncontrolled region, counters → life on entering, excess to bank (Q2), contest window for the entering-play conviction; verify scenario tests incl. a contested unique imbued
- [ ] 3.3 Mortal-ally status: imbued pass every ally gate and fail every vampire gate (hunt, torpor, diablerie, blood costs, titles, Disciplines); verify negative-space tests for hunt, blood-cost cards and "a vampire" targets
- [ ] 3.4 Zero life → incapacitated through one helper; "burn ally" still burns; effects barred for an ally being burned are barred here; verify tests for strike, environmental, unpreventable and steal-blood paths, plus Tension in the Ranks [LSJ 20060409-2] and The Book of Going Forth by Night [ANK 20220816]
- [ ] 3.5 Burn-an-incapacitated-imbued Ⓓ action (any minion; take equipment; 1-conviction retaliation by each ready imbued); no combat action may target an incapacitated imbued; verify tests incl. the retaliation offer and its absence on failure
- [ ] 3.6 Recovery: 3 conviction in the unlock phase; +1 life when leaving incapacitated by any effect (Bond counts once); verify tests and a fuzz invariant that an incapacitated imbued never acts or blocks
- [ ] 3.7 Crypt-card matching for seen vs blind targets and `capacityOrCost`; build the 22 appendix cards and the 5 ruled cards (design.md M9 list); verify one scenario test per card citing its source

## 4. M2 — conviction

- [ ] 4.1 Conviction as attached cards: unlock-phase play (≤1 per imbued, hand or ash heap, replacement draw only from hand), 5-cap, burning to pay `[N CONVICTION]`, burned to owner's ash heap; verify tests incl. sixth conviction burned and unaffordable effect not offered
- [ ] 4.2 Entering-play gain from library (shuffle), hand or ash heap; Liz exception; verify tests
- [ ] 4.3 Build React with Conviction, Second Sight, Strike with Conviction; Leech, The Fourth Cycle and Din of the Damned conviction clauses; verify scenario tests with the cited rulings

## 5. M3 + M4 — powers and requirements

- [ ] 5.1 Creed/virtue requirements (creed ≠ clan, virtue ≠ Discipline, `viz` ≠ `vis`); verify a test that no Gargoyle `vis` card is offered to an imbued and no virtue card to a vampire
- [ ] 5.2 Power gain action (+1 stealth, unlock on success, one copy), lock-to-use effects in their icon's window, always-on while locked, reaction effects under "can react" but not "playing a reaction card"; verify tests incl. On the Qui Vive and Blind Spot [LSJ 20070403]
- [ ] 5.3 Build the 14 powers in mechanic batches of 3–6 (reaction: Discern, Champion, Hide, Surge, Vigilance; action: Inspire, Rejuvenate, Respire; modifier: Donate, Project; combat: Abjure, Foresee, Shame; static: Illuminate); verify a scenario test per mode
- [ ] 5.4 Build Edge Explosion and the creed cards (Living Wood Staff, Unity, Vigil: The Thin Line); verify tests

## 6. M5 + M6 — monster/mortal and entering combat

- [ ] 6.1 One `isMonster`/`isMortal` helper from registry type-line tags per Q3; verify a test pinning the classification of every pool ally and retainer
- [ ] 6.2 Build Break the Code, Illuminate's intercept, Lock, Vigil, Lupe; verify intercept/stealth tests with monster and non-monster actors
- [ ] 6.3 Enter-combat actions and redirection: Break the Code, Illuminate, Muse of Flame, Champion, John O'Malley, Erick Franco; verify tests incl. Champion's "action fails" with Form of Mist [LSJ 20070214-2]

## 7. M7 + M8 — combat and cancels

- [ ] 7.1 Combat cards: Cleave, Living Wood Staff, The Crusader Sword, Smite, Imprison, Inflict, Expiate, Punish; verify scenario tests incl. Cleave's weapon-is-equipment ruling [LSJ 20060608]
- [ ] 7.2 Cancels and redirects: Determine, React with Conviction, Hide reaction, Vigilance; verify tests incl. React with Conviction leaving the actor unlocked [LSJ 20060425]

## 8. M9–M12 and the 20 imbued abilities

- [ ] 8.1 Uncontrolled-region cards: Blood Cult Awareness Network, The Church of Vindicated Faith, Inspire, Exile [PRE], Antithesis; verify tests incl. BCAN's conditional counter actions [LSJ 20060414]
- [ ] 8.2 Reveals: Augur, Foresee, Anna's top three, shown to one seat only through `playerView`; verify a redaction test that other seats never see the cards
- [ ] 8.3 Politics: The Rose Foundation, Maman Boumba votes; verify tests and `npm run simulate:politics`
- [ ] 8.4 Recursion: Unity, Leaf, Edge Explosion's ash-heap gain; verify tests
- [ ] 8.5 Every one of the 20 imbued crypt abilities, batched by the mechanic above; verify `no-partial-cards.test.ts` would admit each (whole) and a scenario test per ability
- [ ] 8.6 Remaining library: Angel of Berlin [LSJ 20060410], Moise Kasavubu, Ambulance, Bond; verify tests; re-run `derive-counts.cjs` and confirm all 45 have a passing scenario test

## 9. Play surface and AI

- [ ] 9.1 Table UI: life, creed, virtues, conviction stack, powers with lock state, incapacitated region; every new option drawn on its card; verify UI tests and a manual check in `npm run dev`
- [ ] 9.2 Deck builder and search: creed/virtue filters, crypt group rule per Q1; verify `tests/ui/` cases
- [ ] 9.3 AI: heuristic values for conviction stock, powers, recovery and burn-incapacitated; ML features and Ollama prompt text cover the new options; verify measurement on two decks with negative and positive controls
- [ ] 9.4 Fuzz: add imbued decks per Q5; verify seeded 4-seat fuzz is green and every imbued option kind is taken at least once (tally offers)

## 10. Admission (owner approval) and close-out

- [ ] 10.1 **Owner approval required:** change `config/crypt-groups.json` and the builder's "Vampire, never Imbued" gate to admit imbued; verify the owner's written yes is recorded first, then `npm run cards:registry` and `data/registry-report.txt` show 20 imbued and `no-partial-cards.test.ts` is green
- [ ] 10.2 Flip the 45 library cards back to supported if 1.3 removed them; regenerate `card-status-by-set.md`; verify counts from `data/registry-report.txt`
- [ ] 10.3 Update CLAUDE.md status (Imbued built), `docs/partial-support.md`, `docs/pool-widening-design.md` §6, and mark the six parked entries in `weryfikacja-zasad-i-kart/hard-cases.md` resolved; verify the files stay under their size rules
- [ ] 10.4 Full green: `npm run typecheck`, `npm test`, `npx vite build`, `npm run simulate`, `npm run simulate:politics`; verify all pass and record the test count

## Workflow follow-up

- Archive the change after the owner has played an imbued game and signed off.
