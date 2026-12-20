# Spec Delta

## Purpose

A strategist that needs no language model. It plays the coming turn out under
several candidate round intents, on copies of what its seat can see, and
adopts the intent whose result the value network rates highest. It plans in
about a second, at no cost.

## ADDED Requirements

### Requirement: The planner is a selectable strategist engine
The planner SHALL appear in the strategist engine list beside the language
model engines. It SHALL be selectable only when a valid value model is
present. Otherwise the entry SHALL be shown disabled, with the reason.

#### Scenario: A model is present
- **WHEN** a valid model file is present and the owner opens a seat's engine choice
- **THEN** the planner is listed and can be chosen

#### Scenario: No model
- **WHEN** no valid model file is present
- **THEN** the planner is listed disabled, with "no trained value model" as the reason

#### Scenario: Loading a save without a model
- **WHEN** a saved game with a planner seat is loaded and no valid model is present
- **THEN** that seat plays as its tactician alone, and the log says so

### Requirement: The planner plans at the start of its turn
At the first decision of its own turn, the planner SHALL build a bounded set
of candidate intents and simulate the turn under each one. It SHALL adopt the
best by the value network's estimate of the seat's final VP.

#### Scenario: A turn begins
- **WHEN** the planner's turn starts
- **THEN** it compares at least the four postures and the documented target and reserve variants, and adopts the intent whose simulated end-of-turn position has the highest estimated VP

#### Scenario: Doing nothing is a candidate
- **WHEN** candidates are built
- **THEN** the empty intent (the tactician on its own) is always one of them, so a plan is adopted only if it is rated above playing without one

### Requirement: Simulation starts from the seat's masked view
Each simulation SHALL start from the masked state of the planning seat. Only
that seat's own library SHALL be filled in, from its deck list in a seeded
order. Opponents' hands and libraries SHALL stay unknown.

#### Scenario: Hidden cards changed
- **WHEN** another seat's hand or library is changed before the planner plans
- **THEN** the adopted intent is identical

### Requirement: Simulated opponents never play hidden cards
In a simulation, other seats SHALL make only decisions that are visible-info
decisions: votes, block attempts with ready minions, and strikes from the
hand. They SHALL pass everywhere else. They SHALL NOT play cards from hand.

#### Scenario: An opponent with untapped minions
- **WHEN** the simulated turn includes a bleed against a prey with a ready minion
- **THEN** the prey may attempt to block, decided from what the planning seat can see, and plays no card

### Requirement: Planning has a time budget
Planning SHALL be bounded by a deterministic work budget, calibrated to about
1 s on the owner's machine. A wall-clock cap, 2 s by default, SHALL stop
planning if the work budget overruns it. The planner SHALL adopt the best
candidate rated so far, and the game SHALL NOT wait past the cap.

#### Scenario: Work budget reached
- **WHEN** the simulations use up the work budget
- **THEN** planning stops, the best candidate so far is adopted, and the log records how many candidates were rated

#### Scenario: Wall-clock cap reached
- **WHEN** the wall-clock cap fires before the work budget is used up
- **THEN** the best candidate so far is adopted, and the log marks this plan as cut by the clock

#### Scenario: The page stays responsive
- **WHEN** the planner plans in the browser
- **THEN** the table keeps responding to input while it thinks

### Requirement: The planner re-plans on the same triggers as the LLM strategist
The planner SHALL re-plan after the triggers `boty-2-liga` defines for the
strategist: a minion burned or sent to torpor, an oust, a referendum called by
another seat, or pool falling below the threshold. It SHALL respect the same
per-round cap.

#### Scenario: An own minion is burned
- **WHEN** one of the planner's minions is burned during another seat's turn
- **THEN** at its next decision the planner re-plans within its budget

### Requirement: Plans are deterministic and explained
For the same masked state, seed and model, the planner SHALL adopt the same
intent, unless the wall-clock cap cut the plan. Each plan SHALL be logged as a
comment with every rated candidate and its estimate. A short line SHALL say
what it chose and why.

#### Scenario: The same position twice
- **WHEN** the planner plans twice from the same state, seed and model, and the clock cap fires in neither
- **THEN** it adopts the same intent, and the logged candidate list is identical

### Requirement: Failures fall back to the tactician
If the model cannot be used, or every simulation fails, the planner SHALL let
the tactician play without an intent. It SHALL post a notice naming the
reason. A failure SHALL never stop the game.

#### Scenario: All simulations throw
- **WHEN** every candidate's simulation throws an engine error
- **THEN** the seat plays its tactician without an intent, a notice says why, and the errors are counted

### Requirement: Planner and search obey the shared safety layer
The planner's tactician and the value-based search agent SHALL both play
behind the shared safety layer, like every other bot kind.

#### Scenario: A guarded option
- **WHEN** the safety layer forbids an option
- **THEN** neither the planner's tactician nor the value-based search agent picks it

### Requirement: The search agent can judge by the value network
The one-ply search agent SHALL be able to rate positions with the value
network instead of its hand-written weights. It SHALL be available as a bench
policy.

#### Scenario: Benching value search
- **WHEN** the bench is run with the value-based search agent as challenger
- **THEN** the run labels it as such and reports its result against the baseline
