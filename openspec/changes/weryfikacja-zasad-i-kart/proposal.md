# Proposal

## Why

The VTES-Player platform claims every supported card does everything it prints
("no partial cards"), but there is no single, authoritative verification that
covers **all** VTES game rules and **all** cards across **all** editions against
the official rule sources (usenet.krcg.org / VEKN rulebook and rulings). The
existing `naprawa-blednych-kart` change fixes individual wrong cards, but it
does not establish a complete, auditable baseline of rule and card correctness.
Without such a baseline, regressions and unimplemented clauses can go undetected.

## What Changes

- Create a verification change covering all VTES game rules (engine mechanics:
  combat, blocking, referendums, actions, unlock, etc.) and all cards with
  their printed mechanics, across all editions (V5 product line plus any
  legacy card admitted via `config/supported.json`).
- Produce a verification report documenting what is correctly implemented,
  what is missing, and what is discrepant versus the printed card text and the
  rulebook.
- Add tests (scenario tests in `tests/cards/`, engine/kernel tests in
  `tests/engine/`) covering verified rules and cards.
- Implement fixes for any verified gaps or bugs found during verification.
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
