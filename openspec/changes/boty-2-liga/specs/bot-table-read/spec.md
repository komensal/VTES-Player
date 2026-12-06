# Spec Delta

## Purpose

Gives the strategist a memory of the game it is playing. It keeps notes on
each opponent and its own plan for this game, built only from what is public
at the table, so each round's plan builds on the last instead of starting
over.

## ADDED Requirements

### Requirement: A table read has a fixed, validated shape
A table read SHALL hold:
- for each other seat still in the game: an inferred archetype, a threat
  level, key cards revealed so far, and a short note;
- the strategist's own plan for this game.

Fields that fail validation SHALL be dropped, and the rest kept.

#### Scenario: A partly invalid table read
- **WHEN** a table read names an unknown archetype for one seat
- **THEN** that seat's archetype is dropped, and the rest of the table read is kept

### Requirement: The table read is built from public information only
A table read SHALL be built only from the seating order, pools, face-up
minions, cards played face up, public ash heaps and the strategist's own
cards. It MUST NOT use another seat's deck list, hand, library or
uncontrolled region.

#### Scenario: An opponent's face-down crypt
- **WHEN** an opponent holds face-down vampires in their uncontrolled region
- **THEN** the table read contains nothing about their identity

### Requirement: The table read starts at the first plan and updates at each plan
The strategist SHALL produce a table read at its first plan of the game. At
every later plan it SHALL update the read with the public information that
appeared since the previous plan, in the same request as the round intent.

#### Scenario: An opponent reveals a vampire
- **GIVEN** the prey brings out a vampire with Obfuscate after the strategist's last plan
- **WHEN** the strategist plans again
- **THEN** the planning input includes that reveal, and the updated table read can change the prey's inferred archetype

### Requirement: Every plan receives the current table read
Each planning request SHALL include the table read as it stood after the
previous plan.

#### Scenario: Plan continuity
- **GIVEN** the table read says "prey is a wall deck with intercept; plan: build stealth before bleeding"
- **WHEN** the strategist plans its next round
- **THEN** that table read is part of the planning input

### Requirement: The table read lives for one game
A table read SHALL belong to one game. After a saved game is loaded, the
strategist SHALL rebuild its table read from the public state at its next
plan.

#### Scenario: Loading a save
- **WHEN** a saved game with a strategist seat is loaded
- **THEN** that seat's next plan starts a fresh table read from the current public state

### Requirement: The table read is logged
Every adopted table read SHALL be written to the game log as a comment line
for its seat, ignored by replay.

#### Scenario: Reading a past game
- **WHEN** the owner opens the log of a game with a strategist
- **THEN** each table read the strategist adopted is visible there

### Requirement: Precon recognition is an opt-in setting
A setting "bots recognise precons" SHALL exist and SHALL be off by default.
When it is off, no precon list is ever part of a table read or a planning
input.

#### Scenario: The setting is off
- **WHEN** an opponent's revealed cards match a bundled precon and the setting is off
- **THEN** the planning input contains no precon list

### Requirement: A precon is suspected only on a unique public match
With the setting on, a seat SHALL be suspected of playing a bundled precon
only when its public cards fit exactly one bundled precon's published list
and enough distinct public cards have been seen. The planning input SHALL
then carry that published list, labelled as a guess.

#### Scenario: A unique match
- **WHEN** an opponent's revealed vampires and played cards fit exactly one bundled precon
- **THEN** the planning input carries that precon's published list, labelled as a suspicion

#### Scenario: An ambiguous match
- **WHEN** the revealed cards fit two bundled precons
- **THEN** no precon list is attached for that seat

### Requirement: A contradicted suspicion is dropped
A precon suspicion SHALL be dropped as soon as a public card of that seat
does not fit the suspected list, including a card beyond the list's copy
count.

#### Scenario: A customised deck
- **GIVEN** a seat is suspected of a precon
- **WHEN** it plays a card the precon does not contain
- **THEN** the suspicion is dropped, and the seat is read from the table alone

### Requirement: Recognition never reads the real deck list
Precon recognition SHALL compare public cards with the bundled precon lists
only. It MUST NOT read, compare against or reveal another seat's actual deck
list, hand or library.

#### Scenario: The boundary test
- **WHEN** a boundary test runs whole games with the setting on
- **THEN** no planning input contains a card from another seat's actual hidden zones, unless that card also appears in the suspected precon's published list
- **AND** a positive control that leaks a real deck list is caught
