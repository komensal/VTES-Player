# Spec Delta

## Purpose

Adds an opt-in table rule that makes every deck's list public to every seat,
human and bot alike, as at a tournament where decklists are published. It
lets the strategist plan against known decks in this first phase, without
guessing opponents' decks from the cards they reveal.

## ADDED Requirements

### Requirement: Open decklists is an opt-in table rule
A game SHALL have an "open decklists" rule, set when the table is dealt and
recorded in the game setup. It SHALL be off for any setup that does not set
it, so existing saves, snapshots and logs replay unchanged. The lobby SHALL
offer a switch for it that remembers the last choice.

#### Scenario: An existing save
- **WHEN** a save made before this change is loaded
- **THEN** the rule is off, and the game replays exactly as before

#### Scenario: The lobby remembers the choice
- **GIVEN** the owner dealt the last game with open decklists on
- **WHEN** the owner opens the lobby again
- **THEN** the switch is on

### Requirement: With the rule on, every seat sees every deck's composition
With the rule on, each seat's view SHALL include every seat's deck list: its
crypt and library, with copy counts. The view MUST still hide what is hidden
under the normal rules: other seats' hands, the order of every library, and
which vampires lie face down in each uncontrolled region.

#### Scenario: A bot's view with the rule on
- **WHEN** a bot seat's view is built at a table with open decklists
- **THEN** it holds every seat's deck list, and no other seat's hand, library order or face-down crypt identity

#### Scenario: A bot's view with the rule off
- **WHEN** a bot seat's view is built at a table without open decklists
- **THEN** it holds only its own deck list, exactly as before this change

### Requirement: The rule is the same for humans and bots
With the rule on, a human seat SHALL be able to see every seat's deck list at
the table during the game. With it off, no seat sees another seat's list.

#### Scenario: The owner checks the predator's deck
- **WHEN** the owner plays at a table with open decklists
- **THEN** the owner can open the predator's deck list from the table

### Requirement: The rule travels through the information boundary
Every consumer of a seat's information (bots, the human UI, network peers,
detectors and puzzles) SHALL receive deck lists only through the seat's
masked view, so the rule has one implementation.

#### Scenario: The boundary test, both ways
- **WHEN** the information-boundary test runs whole games with the rule on and with it off
- **THEN** with it on, every view holds all deck lists and no hidden hand or library order; with it off, no view holds another seat's list
- **AND** a positive control that leaks a hand card with the rule on, and one that leaks a deck list with it off, are both caught
