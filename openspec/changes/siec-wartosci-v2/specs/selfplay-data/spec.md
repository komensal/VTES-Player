# Spec Delta

## ADDED Requirements

### Requirement: The masked projection is computed once per decision
The game loops SHALL compute a seat's masked state once per decision and build
its view from it. The result SHALL be identical to the previous functions on
real games. A decision with a single option SHALL skip the projection only for
agents that declare they need none.

#### Scenario: Parity on real games
- **WHEN** seeded games are played and every decision's view and masked state are compared with the previous implementation
- **THEN** they are deeply equal
