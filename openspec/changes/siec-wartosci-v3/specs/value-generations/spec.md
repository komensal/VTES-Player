# Spec Delta

## ADDED Requirements

### Requirement: Self-play uses a generator model, separate from the champion
The runner SHALL keep two roles: the champion (the model proven best, used for
play) and the generator (the model self-play planner tables use). With no
generator recorded, the champion SHALL be the generator.

#### Scenario: No generator yet
- **WHEN** a generation starts and no generator has been recorded
- **THEN** its planner tables use the champion's model

### Requirement: A candidate not proven worse becomes the generator
After a candidate's bench against the champion, the candidate SHALL become the
generator when the lower bound of its gap is above the non-inferiority limit
(default −0.05 VP, configurable), whether or not it is promoted. A promoted
candidate SHALL also become the generator.

#### Scenario: Not promoted but not worse
- **WHEN** a candidate is ahead of the champion by 0.047 VP with margin ±0.070
- **THEN** the champion stays, and the candidate becomes the generator (lower bound −0.023 > −0.05)

#### Scenario: Proven worse
- **WHEN** a candidate's gap is −0.10 VP with margin ±0.07
- **THEN** neither the champion nor the generator changes

### Requirement: A generation records its generator
Each generation's state and report SHALL name the generator its self-play used,
and a resumed generation SHALL keep it even if the generator changed meanwhile.

#### Scenario: Resume keeps the generator
- **WHEN** a generation is stopped during self-play and started again after the generator changed
- **THEN** it continues with the generator recorded in its state

### Requirement: The promotion bench is sequential
The promotion bench SHALL be played in looks of a fixed number of deals (default
200) up to a maximum (default 1,000), on the promotion set with seat rotation,
with boundaries corrected for the number of looks (O'Brien–Fleming), so that the
chance of promoting a candidate that is not better stays at 5%.

#### Scenario: Large gain stops early
- **WHEN** the candidate is ahead beyond the first look's boundary after 200 deals
- **THEN** the bench stops after 200 deals and the candidate is promoted

#### Scenario: Small real gain
- **WHEN** the gap stays near +0.05 VP
- **THEN** the bench continues to further looks instead of deciding at the first look

### Requirement: The sequential bench stops on worse or futile candidates
The bench SHALL stop without promotion at the first look where the candidate is
proven worse, or, from the second look on, where the gap is at or below zero. A
bench with engine errors SHALL refuse promotion. Every look SHALL appear in the report.

#### Scenario: Futility
- **WHEN** the gap is −0.01 VP after the second look
- **THEN** the bench stops without promotion, and the report shows both looks
