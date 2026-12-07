# Spec Delta

## Purpose

Guarantees that no bot, whatever kind or tuning, makes a self-harming move that
a second-league player never makes, by applying one shared set of hard safety
rules to every bot decision. Also makes every bot start clean when the game
is rewound, so no bot acts on an abandoned future.

## ADDED Requirements

### Requirement: Every bot kind applies the shared safety rules
Every bot kind (heuristic and its playstyles, tuned profiles, the neural
policy, local and cloud LLM bots, and the strategist) SHALL apply the same
safety rules to the options it is offered. When at least one option is not
guarded, the bot MUST NOT choose a guarded option.

#### Scenario: An LLM bot answers with a guarded option
- **GIVEN** an LLM bot whose model returns an option that a safety rule guards
- **WHEN** an unguarded option is also on offer
- **THEN** the bot plays an unguarded option instead
- **AND** the game log records that the safety layer overrode the model

#### Scenario: The same position across bot kinds
- **WHEN** the same position with a guarded option is put to every bot kind
- **THEN** none of them chooses the guarded option

### Requirement: The safety wrapper keeps the bot's identity
Wrapping a bot in the safety layer SHALL NOT change anything else about it:
its playstyle as recorded in saves, its telemetry (requests, fallbacks, last
error), whether it decides asynchronously, and whether it wants an
asynchronous decision even when a single option is offered.

#### Scenario: A wrapped Ollama bot with one option
- **WHEN** a wrapped Ollama bot is asked a decision with a single option
- **THEN** it is asked asynchronously, exactly as the unwrapped bot was

#### Scenario: A wrapped bot in a save
- **WHEN** a game with a wrapped Bruiser bot is saved and loaded
- **THEN** the save records the seat's playstyle as Bruiser

### Requirement: Every decision path gives the bot its masked state
Every path that asks a bot to decide, synchronous or asynchronous, in a game,
a comparison, a batch or a puzzle, SHALL pass the deciding seat's masked state
along with its view.

#### Scenario: An asynchronous decision
- **WHEN** the table asks a bot to decide asynchronously
- **THEN** the bot receives the seat's masked state as well as its view

### Requirement: Own-vampire diablerie is guarded
A bot SHALL NOT take an action to diablerise a vampire that its own seat
controls when any other option is offered.

#### Scenario: A torpid vampire of the bot's own
- **GIVEN** the bot controls a vampire in torpor and a ready vampire
- **WHEN** the minion phase offers diablerie of that torpid vampire, plus other actions or ending the phase
- **THEN** the bot does not choose the diablerie

#### Scenario: Another seat's torpid vampire
- **WHEN** the diablerie target is controlled by another seat
- **THEN** this rule does not apply, and the diablerie is judged as usual

### Requirement: Voting to burn the bot's own minion is guarded
A bot SHALL NOT cast votes in favour of a referendum whose declared effect
burns a minion its own seat controls, including a blood hunt aimed at its own
diablerist, when voting against or abstaining is offered.

#### Scenario: A blood hunt on the bot's own diablerist
- **GIVEN** the bot's vampire diablerised another vampire and a blood hunt targets it
- **WHEN** the bot is offered votes for and against
- **THEN** the bot does not vote for

#### Scenario: A directed grant that permits only "for"
- **WHEN** the only votes the bot can cast are in favour
- **THEN** the bot may cast them, because no alternative exists

### Requirement: Self-oust is guarded
A bot SHALL NOT choose an option that reduces its own pool to zero when any
other option is offered. This SHALL cover every way an option can cost pool
(a card's cost, an ability's cost, an influence transfer, a crypt draw, a
payment to cancel, burning pool for intercept, and any other pool cost an
option carries) and a vote in favour of a referendum whose declared effect
ousts the bot's own seat.

#### Scenario: A card whose cost would oust the bot
- **GIVEN** the bot has 2 pool and a playable card costing 2 pool
- **WHEN** passing is offered
- **THEN** the bot does not play the card

#### Scenario: A referendum that would oust the bot
- **GIVEN** the bot has 2 pool and a referendum declares that each seat loses 2 pool
- **WHEN** the bot is offered votes for and against
- **THEN** the bot does not vote for

#### Scenario: Every pool-cost shape
- **WHEN** the safety test puts one ousting option of each pool-cost shape to the safety rule
- **THEN** each one is guarded

### Requirement: Safety outranks every advisory input
The safety rules SHALL take precedence over learned weights, tuned weights,
turn intents, deck playbooks and LLM answers, including consultation answers.
No advisory input may cause a guarded option to be chosen while an unguarded
one exists.

#### Scenario: An intent that names a guarded move
- **GIVEN** a turn intent that asks a minion to diablerise its own torpid vampire
- **WHEN** the tactician applies the intent
- **THEN** the diablerie is still not chosen while any alternative exists

### Requirement: A forced choice still resolves
When every offered option is guarded, the bot SHALL still choose one, so a
game never stalls on a guarded decision.

#### Scenario: Only guarded options remain
- **WHEN** every option in a decision is guarded
- **THEN** the bot returns one of the offered options

### Requirement: Bots start clean after a rewind
When the game is undone, rewound to an action's start, restarted or loaded,
every bot seated at the table SHALL be reset: anything it remembers from the
replaced game state (plans, memories of earlier decisions, earlier views,
counters) SHALL be discarded.

#### Scenario: Undo with an Ollama bot
- **GIVEN** an Ollama bot remembers its last choices
- **WHEN** the owner undoes the last move
- **THEN** the bot's memory of choices made after the restored point is gone

### Requirement: A bot's memory belongs to its seat and its game
A bot that keeps memory between decisions SHALL keep it per seat and per
game. Two bot seats SHALL NOT share memory, and a new game SHALL start with
none.

#### Scenario: Two Ollama seats
- **WHEN** two seats at one table play as Ollama bots
- **THEN** each seat's prompt carries only its own earlier choices

### Requirement: Tuning cannot invert a safety-carrying weight
The heuristic tuner SHALL keep every weight that encodes a self-harm penalty
on the sign that penalises self-harm. A tuned profile loaded with an inverted
sign MUST be corrected before use.

#### Scenario: Mutation of the own-minion burn vote weight
- **WHEN** the tuner mutates the weight that prices voting to burn the bot's own minion
- **THEN** the result stays a penalty

#### Scenario: An old saved profile with an inverted sign
- **GIVEN** a tuned profile saved before this change with that weight above zero
- **WHEN** the profile is loaded for a game
- **THEN** the weight is clamped back to a penalty, and the game proceeds
