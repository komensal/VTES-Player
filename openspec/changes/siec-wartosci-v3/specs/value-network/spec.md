# Spec Delta

## ADDED Requirements

### Requirement: Training targets have a λ setting that defaults to today's label
Training SHALL accept a λ setting in [0, 1]. With λ = 1 (the default) the target
SHALL be the final result, exactly as before. The λ used and the model that
produced the estimates SHALL be recorded in the training summary.

#### Scenario: Default unchanged
- **WHEN** training runs without a λ setting on the same data and seed as before
- **THEN** the resulting model is identical to the one trained before this change

### Requirement: Bootstrapped targets with λ below 1
With λ < 1, for samples that name their seat, the VP target SHALL blend the final
result with the generator's estimates recorded at that seat's later samples in
the same game (TD(λ)). Samples without a seat, and the oust head, SHALL keep the
final result. The model file format and the in-game forward pass SHALL NOT change.

#### Scenario: Bootstrapped run
- **WHEN** training runs with λ = 0.7 on shards that name their seat
- **THEN** each such sample's VP target lies between its final VP and the generator's later estimates, and the summary records λ = 0.7 and the generator

#### Scenario: Last sample of a seat
- **WHEN** a sample is the seat's last one in its game
- **THEN** its target is the final result
