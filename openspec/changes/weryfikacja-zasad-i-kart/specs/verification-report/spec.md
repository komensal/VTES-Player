# Spec Delta

## Purpose

Defines the consolidated verification report format and content, covering all
VTES game rules and all cards across all editions, with per-card and per-rule
status (correct / missing / discrepant / fixed).

## ADDED Requirements

### Requirement: Report covers all rules and cards
The verification report SHALL include every verified game rule and every
verified card, with a status for each.

#### Scenario: Report lists rule statuses
- **WHEN** the verification report is generated
- **THEN** each game rule has a status: correct, missing, discrepant, or fixed

#### Scenario: Report lists card statuses
- **WHEN** the verification report is generated
- **THEN** each card has a status: correct, missing, discrepant, or fixed

### Requirement: Report cites sources
Each finding in the verification report SHALL cite its source (rulebook
section, card ID, ruling ID, or KRCG data).

#### Scenario: Rule finding has citation
- **WHEN** a rule finding is recorded
- **THEN** it includes the rulebook section or ruling source

#### Scenario: Card finding has citation
- **WHEN** a card finding is recorded
- **THEN** it includes the card ID and printed text reference

### Requirement: Findings rest on official sources only
Every status in the verification report SHALL be established against an official
source (card text and errata, ruling, or rulebook). Earlier developer notes and
existing passing tests SHALL NOT be accepted as evidence on their own.

#### Scenario: Project note is not enough
- **WHEN** only a project note or an existing test supports a behavior
- **THEN** the item stays unverified until it is checked against an official source

#### Scenario: Test contradicts a source
- **WHEN** an existing test asserts behavior contrary to an official source
- **THEN** the test and the implementation are corrected to match the source

### Requirement: Report is regenerated after each wave
The verification report SHALL be updated after each wave of fixes and
re-verified against `npm run typecheck`, `npm test`, `npx vite build`, and
`npm run simulate`.

#### Scenario: Report is current after fixes
- **WHEN** fixes are applied for verified gaps
- **THEN** the report is updated and all checks pass
