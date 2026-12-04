# Proposal

## Primary Goal

**Make the game consistent with the original VTES rules — not with the notes of
an earlier developer.**

Authority comes only from official sources: official card text and errata (the
Golden Rule: card text overrides the rulebook), official rulings, and official
rulebooks.

The following are **not evidence** that behaviour is correct. They may help to
locate code, and every claim in them is re-verified against an official source:

- earlier developer notes: `docs/*-design.md`, `docs/partial-support.md`,
  `docs/card-audit/`, code comments, archived changes and this change's
  `archiwum/` folder;
- factual claims about rules or card behaviour in `CLAUDE.md` (its working
  rules, such as architecture, testing and versioning, remain binding);
- existing passing tests. A test that asserts behaviour contrary to an official
  source is corrected.

Recorded "known deviations" and out-of-scope notes are not accepted
automatically: each one is re-checked and put to the owner.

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

- Collect **all VTES rulebooks from VEKN.net** (all editions, all rulebook PDFs) and store them in `docs/rules-reference/`. Verification: list of rulebook files with URLs and dates exists.
- Convert the local Fifth Edition rulebook PDF to markdown in `docs/rules-reference/rulebook-fifth-edition.md`. Verification: markdown file exists with all rulebook sections and section citations.
- Create a verification change covering **all VTES game rules** (engine
  mechanics: combat, blocking, referendums, actions, unlock, victory points,
  etc.) from **all VEKN.net rulebooks**, with section citations for every rule
  group.
- Collect **all rulings players have asked about on usenet.krcg.org** (all
  rulings threads, LSJ, RTR, PIB, ANK, etc.) and store them locally.
  Verification: downloaded rulings files exist with source URLs and dates.
- Verify **every ruling** (2,294 rulings in `docs/rules-reference/vtes-rulings/rulings.yaml` plus any additional from usenet.krcg.org) against the engine implementation. Each ruling gets its own task with status (correct / missing / discrepant / fixed), engine location, and ruling ID citation.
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
- `docs/rules-reference/rulebook-fifth-edition.md` — markdown extract of the Fifth Edition rulebook PDF (V5 rules only).
- `docs/rules-reference/vtes-rulings/rulings.yaml` — 2,294 rulings from usenet.krcg.org / VEKN, each verified against the engine.
- `docs/rules-reference/vekn/` — downloaded VEKN.net pages (general-rulings, detailed-play-summary) if access is available.
- `src/version.ts` and `package.json` — version bumped per wave of fixes.
