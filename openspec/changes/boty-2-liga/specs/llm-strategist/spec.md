# Spec Delta

## Purpose

Adds a bot kind that thinks like a player. A large language model plans a
round (or re-plans when the table changes sharply) from what that seat can
see, and answers the tactician's questions on decisions that matter. The fast
tactician plays the round's many decisions according to the plan.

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
and adopt it for the round, even when that decision offers a single option.
The same planning answer SHALL carry the updated table read.

#### Scenario: A turn begins
- **WHEN** the strategist's turn starts
- **THEN** one planning request is made, and its answer gives both the round intent and the updated table read

#### Scenario: The first decision has one option
- **WHEN** the first decision of the strategist's turn offers only one option
- **THEN** the planning request is still made before that option is returned

### Requirement: The strategist re-plans on table-changing events
The strategist SHALL re-plan, at its next decision, after any of these:
- one of its minions is burned or sent to torpor;
- a seat is ousted;
- its pool falls below a configured threshold;
- another seat calls a referendum.

Triggers SHALL be detected from the public events since the last plan, so an
event that started and ended between two of the strategist's decisions still
triggers a re-plan. It SHALL make at most a configured number of planning
requests per round.

#### Scenario: The predator is ousted
- **WHEN** a seat is ousted during a round and the strategist's prey or predator changes
- **THEN** the strategist re-plans before its next decision

#### Scenario: A referendum settled between two decisions
- **WHEN** another seat calls a referendum and it is settled before the strategist's next decision
- **THEN** the strategist still re-plans at that next decision

#### Scenario: The per-round cap
- **WHEN** triggers would cause more planning requests than the configured cap in one round
- **THEN** no request beyond the cap is made, and the last intent stays in force

### Requirement: The tactician can consult the strategist
The tactician SHALL be able to consult the strategist at any decision, in or
out of its own turn, when the decision is consequential (committing a minion
to an action or keeping it back, a block, a vote, or a play costing pool or a
minion) and the tactician is unsure (the intent does not settle it, or its two
best candidates score within a configured margin).

#### Scenario: Act or stay back
- **GIVEN** the intent names no actor and no reserve, and acting with vampire V scores close to ending the phase with V unlocked
- **WHEN** the tactician reaches that decision
- **THEN** it consults the strategist before choosing

#### Scenario: A settled decision
- **WHEN** the intent lists V in reserve and the tactician's choice is clear
- **THEN** no consultation is made

### Requirement: Consultations are limited
A decision that the "changes nothing" gate passes SHALL NOT be consulted.
Consultations SHALL have their own configured cap per round.

#### Scenario: A reaction that cannot matter
- **WHEN** the gate passes a decision outside the strategist's turn
- **THEN** no consultation is made for it

#### Scenario: The consultation cap
- **WHEN** consultations in one round reach the configured cap
- **THEN** later decisions in that round are made by the tactician alone

### Requirement: A consultation chooses among the tactician's candidates
A consultation request SHALL carry the decision, at most five candidate
options left after the safety rules, each with the tactician's score and a
one-line summary, and the tactician's own pick. The answer SHALL choose one of
those candidates or defer to the tactician, and MAY update the intent for the
rest of the round. An answer naming anything else SHALL be ignored, and the
tactician's pick played.

#### Scenario: The strategist keeps a blocker back
- **WHEN** the strategist answers a consultation with "end the phase, keep V unlocked"
- **THEN** that candidate is played, and V stays unlocked

#### Scenario: An answer outside the candidates
- **WHEN** a consultation answer names an option that was not among the candidates
- **THEN** the tactician's own pick is played, and the log notes the ignored answer

### Requirement: Planning and consultations carry a computed table outlook
Every planning and consultation request SHALL include a table outlook
computed by code, not by the model. For each opponent it SHALL give:
- which of the opponent's ready minions the strategist's ready minions could
  block;
- the opponent's stealth, bleed and combat sources, and the chance that the
  opponent's hand holds at least one of each;
- the strategist's own intercept and wake cards in hand and in its library;
- whether a block by each ready minion could burn or torpor the actor.

#### Scenario: Deciding whether to keep a blocker
- **GIVEN** open decklists, a predator with eight unplayed stealth cards among the 37 cards of its hand (seven) and library (thirty), and the strategist holding no intercept
- **WHEN** the strategist plans its turn
- **THEN** the outlook gives the chance that the predator holds stealth, and states that the strategist has no intercept in hand

### Requirement: The outlook uses only what the seat may know
The outlook's chances SHALL be computed only from deck lists the seat may see,
public cards, and public hand and library sizes. With the open-decklists rule
off, chances for an opponent's hidden cards SHALL be reported as unknown.

#### Scenario: Lists hidden
- **WHEN** the open-decklists rule is off
- **THEN** the outlook reports the opponents' hidden-card chances as unknown and still gives the strategist's own figures

### Requirement: The tactician is Balanced or a model
The tactician's engine SHALL be Balanced by default. The player MAY choose a
configured model for it instead. A model as tactician SHALL be asked at every
decision with more than one legal option, SHALL receive the intent in force,
and SHALL make no consultations.

#### Scenario: A model as tactician
- **GIVEN** an intent is in force and the tactician's engine is a model
- **WHEN** the seat may play a reaction or pass
- **THEN** that model is asked, and its request holds the intent

### Requirement: Between plans and consultations, no LLM request is made
With Balanced as the tactician, every decision while an intent is in force
SHALL be made by the tactician without an LLM request, unless it is a
consultation under the rules above.

#### Scenario: The minion phase after planning
- **WHEN** the strategist has planned and its minion phase offers twenty decisions, none of them unsure
- **THEN** none of those decisions makes an LLM request

### Requirement: The strategist sees only what its seat may see
The strategist's planning and consultation input SHALL contain only:
- the seat's view;
- its own deck composition, not its order;
- every seat's deck list, only when the open-decklists rule is on;
- its own playbook;
- the printed text of cards in those lists and of cards visible to that seat;
- a summary of public events since its last plan;
- its table read from the previous plan;
- the computed table outlook.

It MUST NOT contain any card hidden from that seat.

#### Scenario: Another seat's hand
- **WHEN** a planning request is built while other seats hold cards
- **THEN** the request contains none of those cards
- **AND** a boundary test over whole games checks every planning and consultation request built, with the rule on and off, with a positive control

### Requirement: The tactician works from guidance, not from deck lists
The tactician SHALL decide from the intent, the playbook and its own scoring.
The deck lists, card texts and outlook SHALL go only to the strategist's
requests.

#### Scenario: A tactician decision
- **WHEN** the tactician makes a decision with an intent in force
- **THEN** it reads the intent and the playbook, and no deck list of another seat

### Requirement: The strategist's reasons are shown in the game log
The reason line of each adopted intent and of each consultation answer SHALL
appear in the game log as the bot's own line, attributed to its seat. A
reason that names a card in the bot's hand or a face-down vampire SHALL be
replaced at the table by a line that says only that a plan was made.

#### Scenario: A reason that names a face-down vampire
- **WHEN** the reason names a vampire in the bot's uncontrolled region
- **THEN** the table reads only that the strategist made a plan, and the log file keeps the whole plan

#### Scenario: A plan is adopted
- **WHEN** the strategist adopts an intent with the reason "predator has three untapped vampires, hold Ruth back"
- **THEN** the game log shows that line for the strategist's seat

### Requirement: Failure falls back to the tactician
When a planning or consultation request fails for good, the strategist SHALL
play on with the tactician alone: without an intent after a failed plan, or
with the tactician's pick after a failed consultation. Failures include a
timeout, an invalid answer or a provider error. The log SHALL carry a notice.

With a player at the table, a request has failed for good only when the
player answers the engine offer (`bot-engine-panel`) with Balanced. With
nobody at the table it has when its tries and its deadline are used up, and
the game MUST NOT stall beyond that deadline.

#### Scenario: The provider times out in an unattended game
- **WHEN** the planning request at the start of the turn uses up its deadline in a bot comparison
- **THEN** the turn proceeds with the tactician alone, and the log says why

#### Scenario: The provider fails at the owner's table
- **WHEN** planning fails three times and the player chooses Balanced for the strategist
- **THEN** the turn proceeds with the tactician alone, and the log says why

### Requirement: Rewinds reset the strategist
When the game is rewound, undone, restarted or reloaded, the strategist SHALL
discard its intent, table read, consultation and planning counters, and every
record of earlier views. An outstanding request SHALL be cancelled, and a late
answer SHALL be discarded before it is adopted.

#### Scenario: Undo during planning
- **WHEN** the owner undoes a move while the strategist's planning request is outstanding
- **THEN** the request is cancelled, and its answer never becomes an intent

#### Scenario: Undo after planning
- **GIVEN** the strategist adopted an intent after seeing the prey's new vampire
- **WHEN** the owner undoes the game to before that vampire came out
- **THEN** the strategist holds no intent and no table read from the abandoned future

### Requirement: Strategist games replay without the LLM
A game played with the strategist SHALL replay from its setup and command log
alone, without contacting any LLM.

#### Scenario: Replaying a log
- **WHEN** the post-game report replays a game in which a strategist played
- **THEN** the replay completes with no LLM request
