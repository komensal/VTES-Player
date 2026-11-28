# Proposal

## Why

The VTES-Player platform claims every card does everything it prints
("no partial cards"), but there is no single, authoritative verification that
covers **every VTES game rule** and **every card in the game** (all 4,149 cards
in `data/vtes-raw.json`, including the 1,568 cards outside the V5 pool) against
the official rule sources: **all VEKN.net rulebooks** and **all rulings players
have asked about on usenet.krcg.org**. Without such a complete baseline,
regressions and unimplemented clauses can go undetected for cards outside the
current V5 pool.

## What Changes

- Create a verification change covering **all VTES game rules** (engine
  mechanics: combat, blocking, referendums, actions, unlock, victory points,
  etc.) from **all VEKN.net rulebooks**, with section citations for every rule
  group.
- Create a verification change covering **all 4,149 cards** in
  `data/vtes-raw.json` (library + crypt, V5 pool and outside pool) against
  their printed text and rulings.
- Gather and verify **all rulings players have asked about on usenet.krcg.org**
  and cite them per card and per rule.
- Produce a verification report documenting what is correctly implemented,
  what is missing, and what is discrepant versus the printed card text,
  the rulebook, and the rulings.
- Add tests (scenario tests in `tests/cards/`, engine/kernel tests in
  `tests/engine/`) covering verified rules and cards.
- For every card with a verified error or missing effect: repair the handler immediately and add scenario tests (positive + negative) in the same step — do not defer fixes to a later phase.
- Bump `src/version.ts` and `package.json` by 0.0.1 per wave of fixes.
- Regenerate `docs/card-status-by-set.md` and update `docs/partial-support.md`
  as needed after each wave.

## Capabilities

### New Capabilities

- `rules-verification`: Verification of VTES game rules and engine mechanics
  (combat, blocking, referendums, actions, unlock phase, victory points, etc.)
  against the official rulebook and rulings.
- `library-card-verification`: Verification of all library cards (Master,
  Action, Combat, Reaction, Political Action, Equipment, Ally, Retainer, Event)
  against their printed text and rulings.
- `crypt-card-verification`: Verification of all crypt cards (vampires) against
  their printed abilities, clan, sect, title, and capacity.
- `verification-report`: The consolidated report of all verification findings,
  with per-card and per-rule status (correct / missing / discrepant / fixed).

### Modified Capabilities

None — no existing OpenSpec capabilities exist in this project.

## Impact

- `src/engine/` — possible fixes to rule mechanics uncovered by verification.
- `src/cards/effects/cards.ts` — possible fixes to card handlers.
- `config/supported.json` — possible support-label changes if a card cannot be
  made correct.
- `tests/cards/` and `tests/engine/` — new verification tests.
- `docs/card-status-by-set.md` — regenerated after each wave.
- `docs/partial-support.md` — updated if any partial support is found.
- `src/version.ts` and `package.json` — version bumped per wave of fixes.
