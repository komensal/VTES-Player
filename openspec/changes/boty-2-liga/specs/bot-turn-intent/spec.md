# Spec Delta

## Purpose

Gives a bot a plan that persists across the many decisions of a round. A
small, validated turn intent is produced by any strategist and applied by the
fast tactician, under the safety rules. The tactician also passes cheaply
when nothing it could play would change anything.

## ADDED Requirements

### Requirement: An intent has a fixed, validated shape
An intent SHALL have these fields:
- posture: build, pressure, defend or race;
- an optional pressure target seat;
- acting minions, each with a preferred action kind;
- reserve minions;
- a block policy;
- an influence target and a pool floor for influencing;
- cards to hold and cards to avoid;
- a politics stance;
- a one-line reason.

Fields that fail validation SHALL be dropped, and the rest kept.

#### Scenario: A partly invalid intent
- **WHEN** an intent has a valid posture and a block policy with an unknown value
- **THEN** the posture is applied and the block policy is ignored

### Requirement: References are checked against the seat's own view
An intent's minion, card and seat references SHALL be checked against the
deciding seat's view. A reference to something absent, not controlled, or not
visible to that seat SHALL be dropped.

#### Scenario: A minion that was burned
- **GIVEN** an intent lists a minion as an actor
- **WHEN** that minion has been burned since the intent was made
- **THEN** the reference is dropped, and the rest of the intent still applies

### Requirement: The intent is advice, not a command
The tactician SHALL choose only among the options the engine offers, apply
the safety rules first, and treat the intent as preferences and soft
prohibitions. When following the intent would leave no acceptable option, it
SHALL decide without the conflicting part of the intent.

#### Scenario: A preferred action that is not offered
- **WHEN** the intent prefers a bleed by a minion that is locked
- **THEN** the tactician picks among the actions actually offered

### Requirement: Reserve minions stay unlocked to block
A minion listed as reserve SHALL NOT be chosen to take an action during its
controller's minion phase while the intent is in force. Blocking with it
remains allowed.

#### Scenario: Holding a blocker against a predator
- **GIVEN** an intent with posture `defend` and minion M in reserve
- **WHEN** the bot's minion phase offers an action for M and ending the phase
- **THEN** M takes no action, and M can block during the predator's turn

### Requirement: Acting minions and preferred actions are favoured
An option in which a listed acting minion takes its preferred action kind
SHALL be preferred over other actions of comparable value.

#### Scenario: A designated bleeder
- **WHEN** the intent lists minion B to bleed and both B and C can bleed
- **THEN** the tactician chooses the bleed by B

### Requirement: Cards to avoid are held
A card listed under avoid SHALL NOT be played while the intent is in force,
unless playing it is needed to prevent the bot's own oust or the burning of
its own minion.

#### Scenario: A combat card saved for later
- **WHEN** the intent avoids card X and X is playable but not needed for survival
- **THEN** the bot does not play X

### Requirement: Intent lifetime is one round or until a re-plan
An intent SHALL stay in force from the moment it is adopted until the start
of its seat's next turn, or until a re-plan trigger replaces it. An expired
intent SHALL NOT influence any decision.

#### Scenario: The next turn begins
- **WHEN** the bot's next turn starts and no new intent has been adopted
- **THEN** decisions are made as if no intent existed

### Requirement: No intent means unchanged behaviour
With no intent in force, the tactician SHALL choose exactly as the heuristic
bot does with the same weights and seed. This is the control that every
intent measurement rests on.

#### Scenario: The empty-intent control
- **WHEN** a bench runs the tactician with no intent against the heuristic bot with the same seed
- **THEN** the difference is zero

### Requirement: Out-of-turn decisions that change nothing pass cheaply
Outside its own turn, the bot SHALL first check, on its own masked state, one
ply ahead, whether any non-pass option changes the outcome of the current
action or combat compared with passing. If none does, the bot SHALL pass
without consulting a strategist or LLM.

#### Scenario: A reaction that cannot matter
- **GIVEN** another seat's action against a different seat that the bot's playable reactions cannot affect
- **WHEN** the bot is asked to decide
- **THEN** it passes immediately, and no LLM request is made

### Requirement: Cards that achieve nothing are not preferred over passing
The tactician SHALL NOT prefer a card play whose simulated effect, on the
seat's masked state, equals passing except for the card's cost and its own
movement, unless the playbook marks cycling that card as intended.

#### Scenario: A modifier with no effect
- **WHEN** a modifier would change nothing in the simulated resolution of the bot's own action
- **THEN** the bot passes rather than playing it
