# Spec Delta

## Purpose

Defines the observable behavior that all library cards (Master, Action,
Combat, Reaction, Political Action, Equipment, Ally, Retainer, Event) must
implement against their printed text and rulings, and how card verification
is conducted and reported.

## ADDED Requirements

### Requirement: Every supported library card is verified
Each library card marked `supported` in `config/supported.json` SHALL be
checked against its printed text from `data/vtes-raw.json` and the official
rulings database.

#### Scenario: Card text is compared to implementation
- **WHEN** verification reads a supported library card's printed text
- **THEN** each printed clause is matched to an engine behavior or handler

#### Scenario: Unimplemented clauses are flagged
- **WHEN** a printed clause has no corresponding engine behavior
- **THEN** the card is recorded as having a missing clause in the report

### Requirement: Verified cards have scenario tests
Each library card verified as correctly implemented SHALL have a scenario
test in `tests/cards/` covering its positive and negative cases.

#### Scenario: Positive test exists
- **WHEN** a library card is verified correct
- **THEN** a test asserts the card's printed effect occurs when played

#### Scenario: Negative test exists
- **WHEN** a library card is verified correct
- **THEN** a test asserts the card's option is not offered when conditions fail

### Requirement: Card discrepancies are fixed or documented
Any discrepancy between a library card's implementation and its printed text
SHALL be either fixed in code or explicitly documented with rationale.

#### Scenario: Discrepancy is fixed
- **WHEN** verification finds a card implementation that differs from printed text
- **THEN** the handler is corrected and a regression test is added

#### Scenario: Discrepancy is documented
- **WHEN** a discrepancy cannot be fixed in this change
- **THEN** it is recorded in `docs/partial-support.md` with reason
