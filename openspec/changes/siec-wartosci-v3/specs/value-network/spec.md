# Spec Delta

## ADDED Requirements

### Requirement: Training targets have a λ setting that defaults to today's label
Training SHALL accept a λ setting in [0, 1]. With λ = 1 (the default) the target
SHALL be the final result, and training on the same data and seed SHALL give the
same weights as before this change, to within the trainer's own run-to-run difference. The λ used SHALL be recorded in the summary
and the model file's training record.

#### Scenario: Default unchanged
- **WHEN** training runs without a λ setting on the same data and seed as before
- **THEN** the exported weights differ from those of the trainer before this change by no more than two runs of that trainer differ from each other

### Requirement: Bootstrapped targets with λ below 1
With λ < 1, the VP target SHALL be the λ-return over each chain of samples of one
seat in one game of one folder, ordered by observation index, using the recorded
estimates and ending in the final result. Samples without seat, index or estimate
SHALL be left out of the chains and keep the final result, as SHALL the oust head.

#### Scenario: Bootstrapped run
- **WHEN** training runs with λ = 0.7 on shards with seats, indexes and estimates
- **THEN** each sample's target is (1 − 0.7) × the next sample's estimate + 0.7 × the next sample's target

#### Scenario: Last sample of a chain
- **WHEN** a sample is the last of its chain
- **THEN** its target is the final result

#### Scenario: A sample without an estimate inside a chain
- **WHEN** a seat's samples A, B, C are in order and B has no estimate
- **THEN** B keeps the final result and A's target uses C's estimate

#### Scenario: Same game number in two folders
- **WHEN** game 17 exists in both generation 3 and generation 4 folders
- **THEN** their samples form two separate chains

### Requirement: Validation stays against the final result
Validation error, and the choice of the best epoch, SHALL be measured against the
final result whatever λ is.

#### Scenario: λ = 0.7 run
- **WHEN** a λ = 0.7 run reports its validation VP error
- **THEN** the error is against the final VP, comparable with a λ = 1 run

### Requirement: A checkpoint belongs to its targets
The training checkpoint's signature SHALL include λ and the generator identities
of the data, so a run with other targets does not resume from it.

#### Scenario: λ changed between runs
- **WHEN** training is started with λ = 0.7 where a λ = 1 checkpoint exists
- **THEN** it trains from scratch and says the checkpoint is for different settings
