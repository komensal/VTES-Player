# Spec Delta

## Purpose

Adds a bot kind that thinks like a player. A large language model plans a
round (or re-plans when the table changes sharply) from what that seat can
see. The fast tactician then plays the round's many decisions according to
the plan.

## ADDED Requirements

### Requirement: The strategist is a selectable bot kind
The strategist SHALL be selectable per bot seat, like the other bot kinds.
When no LLM provider is available, selecting it SHALL be refused with a
reason. A saved game with it SHALL fall back to the tactician alone with a
log notice.

#### Scenario: Choosing the strategist for a seat
- **WHEN** a provider is configured and the owner selects the strategist for a seat
- **THEN** that seat plays as the strategist

#### Scenario: Loading a save without a provider
- **WHEN** a saved game with a strategist seat is loaded with no provider configured
- **THEN** the seat plays as the tactician alone, and the log says so

### Requirement: The strategist plans at the start of its turn
The strategist SHALL produce an intent at the first decision of its own turn
and adopt it for the round. The same planning answer SHALL carry the
updated table read.

#### Scenario: A turn begins
- **WHEN** the strategist's turn starts
- **THEN** one planning request is made, and its answer gives both the round intent and the updated table read

### Requirement: The strategist re-plans on table-changing events
The strategist SHALL re-plan, at its next decision, after any of these:
- one of its minions is burned or sent to torpor;
- a seat is ousted;
- its pool falls below a configured threshold;
- another seat calls a referendum.

It SHALL make at most a configured number of planning requests per round.

#### Scenario: The predator is ousted
- **WHEN** a seat is ousted during a round and the strategist's prey or predator changes
- **THEN** the strategist re-plans before its next decision

#### Scenario: The per-round cap
- **WHEN** triggers would cause more planning requests than the configured cap in one round
- **THEN** no request beyond the cap is made, and the last intent stays in force

### Requirement: Between plans, no LLM request is made
Every decision while an intent is in force SHALL be made by the tactician
without an LLM request.

#### Scenario: The minion phase after planning
- **WHEN** the strategist has planned and its minion phase offers twenty decisions
- **THEN** none of those decisions makes an LLM request

### Requirement: The strategist sees only what its seat may see
The strategist's planning input SHALL contain only:
- the seat's view;
- its own deck composition, not its order;
- its own playbook;
- the printed text of cards visible to that seat;
- a summary of public events since its last plan;
- its table read from the previous plan;
- when precon recognition is on, the published list of a suspected precon,
  labelled as a guess.

It MUST NOT contain any card hidden from that seat, except as part of a
suspected precon's published list.

#### Scenario: Another seat's hand
- **WHEN** a planning request is built while other seats hold cards
- **THEN** the request contains none of those cards
- **AND** a boundary test over whole games checks every planning request built, with a positive control

### Requirement: The strategist's reason is shown in the game log
The reason line of each adopted intent SHALL appear in the game log as the
bot's own line, attributed to its seat.

#### Scenario: A plan is adopted
- **WHEN** the strategist adopts an intent with the reason "predator has three untapped vampires, hold Ruth back"
- **THEN** the game log shows that line for the strategist's seat

### Requirement: Failure falls back to the tactician
When a planning request fails, the strategist SHALL play the round with the
tactician alone, with no intent. Failures include a timeout, an invalid
answer or a provider error. The log SHALL carry a notice, and the game MUST
NOT stall beyond the request timeout.

#### Scenario: The provider times out
- **WHEN** the planning request at the start of the turn times out
- **THEN** the turn proceeds with the tactician alone, and the log says why

### Requirement: Rewinds cancel outstanding plans
A planning request still outstanding when the game is rewound, undone or
reloaded SHALL be cancelled. A late answer SHALL be discarded.

#### Scenario: Undo during planning
- **WHEN** the owner undoes a move while the strategist's planning request is outstanding
- **THEN** the request is cancelled, and its answer never becomes an intent

### Requirement: Strategist games replay without the LLM
A game played with the strategist SHALL replay from its setup and command log
alone, without contacting any LLM.

#### Scenario: Replaying a log
- **WHEN** the post-game report replays a game in which a strategist played
- **THEN** the replay completes with no LLM request
