# Spec Delta

## Purpose

Defines the observable behavior that VTES game rules and engine mechanics
(combat, blocking, referendums, actions, unlock phase, victory points, etc.)
must implement, and how verification of those rules against the official
rulebook and rulings is conducted and reported.

## ADDED Requirements

### Requirement: Rule coverage is complete
Every VTES game rule from the official rulebook (usenet.krcg.org / VEKN) that
applies to the V5 product line and admitted legacy cards SHALL be represented
in the engine or explicitly documented as out of scope.

#### Scenario: Combat rules are covered
- **WHEN** verification reviews the combat rules section of the rulebook
- **THEN** each rule (strike, maneuver, press, damage, range, end of round)
  has a corresponding engine behavior or a documented exclusion

#### Scenario: Blocking rules are covered
- **WHEN** verification reviews the blocking rules section of the rulebook
- **THEN** each rule (intercept, block attempt, wake, block resolution)
  has a corresponding engine behavior or a documented exclusion

#### Scenario: Referendum rules are covered
- **WHEN** verification reviews the referendum rules section of the rulebook
- **THEN** each rule (call, vote, tally, pass, fail, outcomes)
  has a corresponding engine behavior or a documented exclusion

#### Scenario: Unlock phase rules are covered
- **WHEN** verification reviews the unlock phase rules of the rulebook
- **THEN** each rule (unlock, stun counters, mandatory hunt)
  has a corresponding engine behavior or a documented exclusion

### Requirement: Rule verification is testable
Each verified rule SHALL have at least one scenario test that exercises the
rule's behavior end-to-end through the engine.

#### Scenario: Combat rule test exists
- **WHEN** a combat rule is verified as implemented
- **THEN** a test in `tests/engine/` or `tests/cards/` exercises that rule

#### Scenario: Blocking rule test exists
- **WHEN** a blocking rule is verified as implemented
- **THEN** a test exercises blocking behavior through the engine

### Requirement: Rule discrepancies are reported
Any rule whose engine implementation differs from the official rulebook text
SHALL be recorded in the verification report with rulebook citation.

#### Scenario: Discrepancy is recorded
- **WHEN** verification finds a rule implementation that differs from the rulebook
- **THEN** the discrepancy is logged with rulebook section and card/ruling source
