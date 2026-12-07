# Spec Delta

## Purpose

Gives the strategist a memory of the game it is playing. It keeps notes on
each opponent and its own plan for this game, built only from what is public
at the table, so each round's plan builds on the last instead of starting
over.

## ADDED Requirements

### Requirement: A table read has a fixed, validated shape
A table read SHALL hold:
- for each other seat still in the game: an archetype, a threat level, key
  cards, what of note it has already spent, and a short note;
- the strategist's own plan for this game.

Fields that fail validation SHALL be dropped, and the rest kept.

#### Scenario: A partly invalid table read
- **WHEN** a table read names an unknown archetype for one seat
- **THEN** that seat's archetype is dropped, and the rest of the table read is kept

### Requirement: The table read is built from information public at the table
A table read SHALL be built only from information public at the table: the
seating order, pools, face-up minions, cards played face up, ash heaps, the
strategist's own cards and, when the open-decklists rule is on, every seat's
deck list. It MUST NOT use another seat's hand, library order or
uncontrolled region, and with the rule off it MUST NOT use another seat's deck
list.

#### Scenario: An opponent's face-down crypt
- **WHEN** an opponent holds face-down vampires in their uncontrolled region
- **THEN** the table read contains nothing about which of their vampires those are

#### Scenario: Open decklists
- **GIVEN** the open-decklists rule is on
- **WHEN** the strategist builds its first table read
- **THEN** each opponent's archetype and key cards can come from that opponent's deck list

### Requirement: Key cards are checked against what the seat could know
A key card named for an opponent SHALL be dropped unless it is in that
opponent's deck list (rule on) or has been seen in public for that seat (rule
off).

#### Scenario: A hallucinated card
- **WHEN** a table read names a key card that is not in the opponent's deck list
- **THEN** that card is dropped from the table read, and the rest is kept

### Requirement: The table read starts at the first plan and updates at each plan
The strategist SHALL produce a table read at its first plan of the game. At
every later plan it SHALL update the read with the public information that
appeared since the previous plan, in the same request as the round intent.

#### Scenario: An opponent reveals a vampire
- **GIVEN** the prey brings out a vampire with Obfuscate after the strategist's last plan
- **WHEN** the strategist plans again
- **THEN** the planning input includes that reveal, and the updated table read can change the prey's threat level

### Requirement: Every plan receives the current table read
Each planning and consultation request SHALL include the table read as it
stood after the previous plan.

#### Scenario: Plan continuity
- **GIVEN** the table read says "prey is a wall deck with intercept; plan: build stealth before bleeding"
- **WHEN** the strategist plans its next round
- **THEN** that table read is part of the planning input

### Requirement: The table read lives for one game
A table read SHALL belong to one game. After the game is rewound, restarted
or a save is loaded, the strategist SHALL discard it and rebuild it from the
public state at its next plan.

#### Scenario: Loading a save
- **WHEN** a saved game with a strategist seat is loaded
- **THEN** that seat's next plan starts a fresh table read from the current public state

#### Scenario: Undo past a reveal
- **GIVEN** the strategist's table read notes a card the prey played
- **WHEN** the owner undoes the game to before that card was played
- **THEN** the old table read is discarded, and the next plan does not mention that card

### Requirement: The table read is logged
Every adopted table read SHALL be written to the game log as a comment line
for its seat, ignored by replay.

#### Scenario: Reading a past game
- **WHEN** the owner opens the log of a game with a strategist
- **THEN** each table read the strategist adopted is visible there
