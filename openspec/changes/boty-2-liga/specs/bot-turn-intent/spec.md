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
- a block policy (whose actions to block, and a minimum bleed);
- an influence target and a pool floor for influencing;
- cards to hold and cards to avoid;
- a politics stance per seat;
- a one-line reason.

Fields that fail validation SHALL be dropped, and the rest kept.

#### Scenario: A partly invalid intent
- **WHEN** an intent has a valid posture and a block policy with an unknown value
- **THEN** the posture is applied and the block policy is ignored

### Requirement: Conflicting entries in one intent are resolved at validation
A minion listed both as an actor and in reserve SHALL count as reserve only.
A card listed both to hold and to avoid SHALL count as avoided only.

#### Scenario: A minion both acting and in reserve
- **WHEN** an intent lists minion M as an actor and in reserve
- **THEN** M is treated as reserve only

### Requirement: References are checked against the seat's own view
An intent's minion, card and seat references SHALL be checked against the
deciding seat's view at the moment each decision uses them. A reference to
something absent, not controlled, or not visible to that seat SHALL be
dropped.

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

### Requirement: Intent fields have a fixed precedence
When intent fields pull in different directions, the tactician SHALL apply
them in this order, highest first: the safety rules; reserve and avoid (soft
prohibitions); the pool floor; then hold, actors, pressure target, influence
target, block policy and politics (preferences). A higher rule SHALL win over
every lower one.

#### Scenario: Influence target below the pool floor
- **GIVEN** an intent with influence target V and a pool floor of 6
- **WHEN** the bot has 6 pool and a transfer to V is offered (one transfer costs one pool, which would leave 5)
- **THEN** the transfer is not chosen, and with 7 pool, which would leave 6, it is not penalised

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

### Requirement: The pressure target is favoured
Among options of comparable value, an option whose target is the pressure
target seat SHALL be preferred. Where no option names a target seat, the
pressure target SHALL have no effect.

#### Scenario: A vote against the pressure target
- **WHEN** the intent names seat P as pressure target and a referendum would cost P pool
- **THEN** the tactician favours voting for it over abstaining, all else being comparable

### Requirement: The block policy shapes blocks
The tactician SHALL favour blocking actions from the seats the block policy
names, SHALL disfavour blocks the policy excludes, and SHALL NOT favour
blocking a bleed below the policy's minimum bleed.

#### Scenario: Predator only
- **WHEN** the block policy is "predator only" and a non-adjacent seat's action can be blocked
- **THEN** the tactician does not favour that block

### Requirement: Cards to avoid are not played; cards to hold are kept for later
A card listed under avoid SHALL NOT be played while the intent is in force,
unless playing it is needed to prevent the bot's own oust or the burning of
its own minion. A card listed under hold SHALL be disfavoured on the bot's own
actions, but MAY be played when it is clearly the best option. Against another
seat's action, combat or referendum it SHALL NOT be disfavoured.

#### Scenario: A reaction card saved for the predator
- **GIVEN** the intent holds a reaction card
- **WHEN** the predator bleeds the bot and the card is playable
- **THEN** the tactician scores the card as it would without the intent

#### Scenario: A combat card saved for later
- **WHEN** the intent avoids card X and X is playable but not needed for survival
- **THEN** the bot does not play X

#### Scenario: A held card that wins the game
- **WHEN** the intent holds card Y and playing Y now ousts the prey
- **THEN** the bot may play Y

### Requirement: Politics stance shapes votes
A vote that helps a seat the stance supports SHALL be favoured, and a vote
that helps a seat the stance opposes SHALL be disfavoured.

#### Scenario: Opposing the predator's referendum
- **WHEN** the stance opposes the predator and the predator's referendum would gain it pool
- **THEN** the tactician favours voting against it

### Requirement: Intent lifetime is one round or until a re-plan
An intent SHALL stay in force from the moment it is adopted until the start
of its seat's next turn, or until a re-plan or a consultation answer replaces
it. An expired intent SHALL NOT influence any decision.

#### Scenario: The next turn begins
- **WHEN** the bot's next turn starts and no new intent has been adopted
- **THEN** decisions are made as if no intent existed

### Requirement: No intent means unchanged behaviour
With no intent in force and the "changes nothing" gate switched off, the
tactician SHALL choose exactly as the heuristic bot does with the same weights
and seed. This is the control that every intent measurement rests on.

#### Scenario: The empty-intent control
- **WHEN** a bench runs the tactician with no intent and the gate off against the heuristic bot with the same seed
- **THEN** the difference is zero

### Requirement: The "changes nothing" gate is a separate switch
The gate SHALL have its own on/off switch, measured on its own against the
control before it is switched on by default.

#### Scenario: Measuring the gate
- **WHEN** a bench runs the tactician with the gate on against the tactician with the gate off, both with no intent
- **THEN** the report gives the gate's own effect

### Requirement: Out-of-turn decisions that change nothing pass cheaply
With the gate on, outside its own turn, the bot SHALL first check, on its own
masked state, one ply ahead, whether any non-pass option changes the outcome
of the current action or combat compared with passing. If none does, the bot
SHALL pass without consulting a strategist or LLM. A change SHALL include a
change to any seat's hand, library, ash heap, crypt or uncontrolled region,
and to any lasting effect, not only pools, blood and minions.

#### Scenario: A reaction that cannot matter
- **GIVEN** another seat's action against a different seat that the bot's playable reactions cannot affect
- **WHEN** the bot is asked to decide
- **THEN** it passes immediately, and no LLM request is made

#### Scenario: A card that draws
- **WHEN** a playable card's only effect is to draw the bot two cards
- **THEN** the gate counts it as a change

### Requirement: Cards that achieve nothing are not preferred over passing
With the gate on, the tactician SHALL NOT prefer a card play whose simulated
effect, on the seat's masked state, equals passing except for the card's
cost, its own movement and the draw that replaces it, unless the playbook
marks cycling that card as intended.

#### Scenario: A modifier with no effect
- **WHEN** a modifier would change nothing in the simulated resolution of the bot's own action
- **THEN** the bot passes rather than playing it
