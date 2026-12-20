# Spec Delta

## ADDED Requirements

### Requirement: Training reuses earlier generations' data
From generation 2, training SHALL use the self-play folders of the earlier
generations (all by default, a configurable window, or none when switched off)
together with the generation's own, when their encoding and vocabulary match.
The list SHALL be recorded in the generation's state, so a resumed generation
trains on the same set, and the report SHALL name it. Games marked as excluded
SHALL be left out.

#### Scenario: Generation 3 resumes
- **WHEN** generation 3 is stopped during training and started again
- **THEN** it trains on the same folders as before the stop

#### Scenario: Excluded games
- **WHEN** a folder has games listed in the excluded-games file
- **THEN** their samples are not trained on
