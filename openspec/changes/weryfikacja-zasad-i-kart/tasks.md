# Tasks

## 1. Rules verification setup

- [ ] 1.1 Inventory all VTES game rules from the official rulebook (combat, blocking, referendums, actions, unlock, victory points, etc.) and list them with rulebook section citations. Verification: inventory document exists with section citations for every rule group.
- [ ] 1.2 Map each rule to its engine implementation in `src/engine/` or document it as out of scope. Verification: mapping table exists with engine location or exclusion reason per rule.
- [ ] 1.3 Add scenario tests in `tests/engine/` for each verified rule that lacks one. Verification: `npm test` passes for new rule tests.

## 2. Library card verification — wave 1 (first mechanic group)

- [ ] 2.1 Select the first group of 3–6 library cards sharing a common mechanic/primitive from the supported pool. Verification: group defined with shared mechanic and card IDs.
- [ ] 2.2 Read each card's printed text from `data/vtes-raw.json` and check rulings via `npm run rules:lookup`. Verification: printed text and rulings recorded per card.
- [ ] 2.3 Compare each printed clause to its engine handler in `src/cards/effects/cards.ts`. Verification: per-card clause-to-handler mapping recorded.
- [ ] 2.4 Implement missing handlers or fix discrepancies found in 2.3. Verification: `npm run typecheck` passes.
- [ ] 2.5 Add scenario tests in `tests/cards/` for each card (positive + negative case). Verification: `npm test` passes for new card tests.
- [ ] 2.6 Flip cards in `config/supported.json`, run `npm run cards:registry`, bump `src/version.ts` and `package.json` by 0.0.1, regenerate `docs/card-status-by-set.md`. Verification: `npm run cards:registry` passes, version bumped, docs regenerated.

## 3. Library card verification — waves 2-N

- [ ] 3.1 For each subsequent group of 3–6 library cards sharing a mechanic: repeat tasks 2.1–2.6. Verification: each wave completes with green tests, bumped version, and regenerated docs.

## 4. Crypt card verification

- [ ] 4.1 Inventory all supported crypt cards and check which print an ability vs. only sect/title/clan text. Verification: inventory lists each crypt card with ability presence.
- [ ] 4.2 For each crypt card with a printed ability, read the ability text and check rulings. Verification: ability text and rulings recorded per card.
- [ ] 4.3 Match each crypt ability to its engine handler or document that no handler is needed. Verification: per-card ability-to-handler mapping recorded.
- [ ] 4.4 Implement missing handlers or fix discrepancies. Verification: `npm run typecheck` passes.
- [ ] 4.5 Add scenario tests in `tests/cards/` for each crypt card with an ability. Verification: `npm test` passes for new crypt card tests.
- [ ] 4.6 Run `npm run cards:registry`, bump version, regenerate `docs/card-status-by-set.md`. Verification: registry passes, version bumped, docs regenerated.

## 5. Verification report

- [ ] 5.1 Compile the consolidated verification report with per-rule and per-card status (correct / missing / discrepant / fixed), each with source citations. Verification: report file exists with all rules and cards listed.
- [ ] 5.2 Record any unfixed discrepancies in `docs/partial-support.md` with rationale. Verification: ledger updated or confirmed empty.
- [ ] 5.3 Re-verify after all fixes: `npm run typecheck`, `npm test`, `npx vite build`, `npm run simulate` all green. Verification: all four commands pass.

## Workflow follow-up

- Archive the change `weryfikacja-zasad-i-kart` after the project's review requirements are satisfied.
- Report to the owner: library / crypt / total card counts and rule coverage, re-derived from `data/registry-report.txt`.
