# Spec Delta

## Purpose

Defines the observable behavior that all crypt cards (vampires) must implement
against their printed abilities, clan, sect, title, and capacity, and how
crypt card verification is conducted and reported.

## ADDED Requirements

### Requirement: Every supported crypt card is verified
Each crypt card in the supported pool SHALL be checked against its printed
ability text, clan, sect, title, and capacity from `data/vtes-raw.json`.

#### Scenario: Crypt ability is matched to implementation
- **WHEN** verification reads a supported crypt card's printed ability
- **THEN** each ability is matched to an engine behavior or handler

#### Scenario: Crypt cards with no ability need no code
- **WHEN** a crypt card prints only sect/title/clan text with no ability
- **THEN** the card requires no handler and is marked correct

### Requirement: Verified crypt cards have scenario tests
Each crypt card with a printed ability that is verified correct SHALL have a
scenario test in `tests/cards/` covering its ability.

#### Scenario: Crypt ability test exists
- **WHEN** a crypt card's ability is verified correct
- **THEN** a test asserts the ability resolves as printed

### Requirement: Crypt card discrepancies are fixed or documented
Any discrepancy between a crypt card's implementation and its printed text
SHALL be either fixed in code or explicitly documented with rationale.

#### Scenario: Crypt discrepancy is fixed
- **WHEN** verification finds a crypt card implementation that differs from printed text
- **THEN** the handler is corrected and a regression test is added
