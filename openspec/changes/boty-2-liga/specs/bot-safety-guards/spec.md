# Spec Delta

## Purpose

Guarantees that no bot, whatever kind or tuning, makes a self-harming move that
a second-league player never makes, by applying one shared set of hard safety
rules to every bot decision.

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
A bot SHALL NOT choose an option whose cost or immediate effect reduces its
own pool to zero when any other option is offered.

#### Scenario: A card whose cost would oust the bot
- **GIVEN** the bot has 2 pool and a playable card costing 2 pool
- **WHEN** passing is offered
- **THEN** the bot does not play the card

### Requirement: Safety outranks every advisory input
The safety rules SHALL take precedence over learned weights, tuned weights,
turn intents, deck playbooks and LLM answers. No advisory input may cause a
guarded option to be chosen while an unguarded one exists.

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
