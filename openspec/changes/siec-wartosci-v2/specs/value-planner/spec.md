# Spec Delta

## MODIFIED Requirements

### Requirement: Simulation starts from the seat's masked view
Each simulation SHALL start from a COPY of the masked state of the planning
seat; no simulation SHALL write to the live game state. The seat's own library
SHALL be filled in from its deck list in a seeded order. Other seats' unknown
hand cards and library order SHALL be sampled only from what the masked state
contains: their deck list when the table publishes deck lists, otherwise a
seeded belief built from their face-up cards, their ash heap, public reference
decks and a per-discipline prior.

#### Scenario: Hidden cards changed
- **WHEN** another seat's hand or library is changed before the planner plans, with open deck lists off or on
- **THEN** the adopted intent is identical

#### Scenario: A seat without a deck list
- **WHEN** a planner seat whose deck has no deck list plans
- **THEN** the live game state is unchanged by the plan

## REMOVED Requirements

### Requirement: Simulated opponents never play hidden cards
**Reason**: the planner ignored bounce, wakes, hidden intercept and combat cards.
**Migration**: replaced by "Simulated opponents play only sampled cards"; the old behaviour stays available as `opponents=passive`.

## ADDED Requirements

### Requirement: Simulated opponents play only sampled cards
In a simulation, other seats SHALL vote, attempt blocks and choose strikes as
before, and MAY play cards from their SAMPLED hand in reaction windows and in
combat, decided by the heuristic's scores from their own view of the simulated
world, in which the planning seat's hand is masked. The value network SHALL
rate the masked end state, so no sampled card reaches it.

#### Scenario: A prey that can bounce
- **WHEN** the planner simulates a bleed against a prey with an unlocked Dominate vampire and a bounce card in its published deck list
- **THEN** in at least one sampled world the prey plays a card, and in passive mode it never does

### Requirement: Candidates are compared on the same worlds
Every candidate SHALL be rated on the same sampled worlds. The best candidates
SHALL be re-rated on more worlds within the work budget, and a plan SHALL be
adopted only when its mean is above the empty intent's on the same set of worlds.

#### Scenario: Shared worlds
- **WHEN** two candidates are rated
- **THEN** world k is built from the same seed for both
