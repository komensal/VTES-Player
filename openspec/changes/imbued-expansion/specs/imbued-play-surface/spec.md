# Spec Delta

## Purpose

Defines what a human player sees and can do with imbued in the deck builder
and at the table, and that AI seats handle every imbued decision from the
same legal options without seeing hidden information.

## ADDED Requirements

### Requirement: The deck builder handles imbued crypts
Once imbued are admitted, the deck builder SHALL list imbued with their
creed, virtues and cost, search them by creed and virtue, and apply the
normal crypt group rule to them.

#### Scenario: Group rule with imbued
- **WHEN** a crypt mixes group 4 imbued with group 6 vampires
- **THEN** the deck builder reports a crypt group problem

### Requirement: The table shows imbued state
The table SHALL show each imbued's life, creed, virtues, conviction cards
and powers (locked or not), and an incapacitated region per Methuselah,
distinct from torpor.

#### Scenario: Incapacitated imbued is visible
- **WHEN** an imbued is incapacitated
- **THEN** it is drawn in its controller's incapacitated region with its cards, not in torpor

### Requirement: Every imbued option is discoverable
Every legal imbued option (playing conviction, gaining a power, using a
power effect, recovering, burning an incapacitated imbued, the retaliation
damage) SHALL be reachable from the UI as an option drawn where the card is.

#### Scenario: Power effect offered on the power
- **GIVEN** a ready imbued with Discern while a monster is acting
- **WHEN** the reacting Methuselah looks at the table
- **THEN** Discern's +1 intercept is offered on the Discern card

### Requirement: AI seats decide every imbued option
AI seats SHALL choose among imbued options using only the legal options and
their redacted view, and MUST NOT stall or crash on any of them.

#### Scenario: Fuzz with imbued decks
- **WHEN** seeded 4-seat fuzz games include imbued decks
- **THEN** every game ends without an invariant failure and every imbued option kind is taken at least once across the run
