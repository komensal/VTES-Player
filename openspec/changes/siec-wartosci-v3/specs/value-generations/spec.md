# Spec Delta

## ADDED Requirements

### Requirement: Self-play uses a generator model, separate from the champion
The runner SHALL keep two roles: the champion (the model proven best, used for
play) and the generator (the model self-play uses). With no generator recorded,
the champion SHALL be the generator; with neither, self-play has no model.

#### Scenario: No generator yet
- **WHEN** a generation starts, a champion exists and no generator has been recorded
- **THEN** its planner tables use the champion's model

### Requirement: A generation plays with a frozen copy of its generator
At the start of self-play the runner SHALL copy the generator's model into the
generation's folder and record its generation number and content hash in the
generation's state. Self-play and its estimates SHALL use that copy. A resume
SHALL check the copy's hash and refuse to continue if it differs.

#### Scenario: Resume after the generator changed
- **WHEN** a generation is stopped during self-play and the generator changes before it is started again
- **THEN** it continues with its own copy, and its state still names the old generator

#### Scenario: Copy altered
- **WHEN** the copy's content no longer matches the recorded hash at resume
- **THEN** the runner stops with a message naming the file and both hashes

### Requirement: Who becomes the generator
After the promotion bench against a champion, the candidate SHALL become the
generator when it is promoted, or when the bench reached its last look without
stopping and its blunders did not rise beyond the blunder margin. Without a
champion, only a promoted candidate SHALL become the generator.

#### Scenario: Not proven, not rejected
- **WHEN** a candidate is ahead at every look from the second on, but the gap never crosses a boundary
- **THEN** the champion stays and the candidate becomes the generator

#### Scenario: Stopped for futility
- **WHEN** the bench stops at the second look because the gap is at or below zero
- **THEN** neither the champion nor the generator changes

#### Scenario: Last look with risen blunders
- **WHEN** the bench reaches its last look with no boundary crossed and blunders risen beyond the margin
- **THEN** the champion stays (no proven gain) and the generator does not change

#### Scenario: Stronger but sloppier
- **WHEN** the gap crosses the promotion boundary but blunders rose beyond the blunder margin
- **THEN** the candidate is neither promoted nor made the generator

### Requirement: The generator decision is made once
The generator decision SHALL be recorded in the generation's state when it is
made; running a finished generation again SHALL NOT change the generator.

#### Scenario: Rerun of a finished generation
- **WHEN** a finished generation is started again after a later generation changed the generator
- **THEN** the generator stays as the later generation left it

### Requirement: The promotion bench is sequential
The promotion bench SHALL be played in looks of a fixed number of deals (default
200) up to a maximum (default 1,000), with O'Brien–Fleming boundaries, so that
the chance of promoting a candidate that is not better is at most 2.5%. The
other benches SHALL keep a fixed number of deals.

#### Scenario: Large gain stops early
- **WHEN** after 200 deals the gap is +0.25 VP and the first look's boundary is 4.56 standard errors (about 0.20 VP)
- **THEN** the bench stops after 200 deals and the candidate is promoted

#### Scenario: Small real gain
- **WHEN** the gap stays near +0.05 VP
- **THEN** the bench does not decide at the first look, and is promoted at the last look if the gap exceeds 2.04 standard errors there

#### Scenario: Informational benches
- **WHEN** a generation with a champion runs its benches
- **THEN** only the bench against the champion is sequential; against Balanced and Random keep their fixed deals

### Requirement: Look settings are validated
The maximum deals SHALL be a whole multiple of the look size, giving 1 to 5
looks, and the look size SHALL be at least the promotion set's minimum deals;
other settings SHALL be refused with a message naming both. The boundary
constant SHALL be the O'Brien–Fleming one for that number of looks.

#### Scenario: Uneven looks refused
- **WHEN** a generation is started with 300-deal looks and a 1,000-deal maximum
- **THEN** it is refused before any game is played, naming both settings

#### Scenario: One look
- **WHEN** the look size equals the maximum
- **THEN** the bench is a fixed bench with the ordinary 1.96 boundary

### Requirement: The sequential bench stops on errors, worse or futile candidates
The bench SHALL stop after the look in which an engine error occurred, at the
first look where the candidate is proven worse, or, from the second look on,
where the gap is at or below zero. Every look SHALL appear in the report with its
deals, gap, standard error, boundary and decision.

#### Scenario: Futility
- **WHEN** the gap is −0.01 VP after the second look
- **THEN** the bench stops without promotion, and the report shows both looks

#### Scenario: Engine error
- **WHEN** a game in the first look breaks on an engine error
- **THEN** the bench stops after the first look and nothing is promoted

### Requirement: The bench's standard error is per deal
The sequential bench SHALL treat the games of one deal (its seat rotations) as one
observation: its standard error SHALL come from the per-deal mean differences.

#### Scenario: Rotations are not independent games
- **WHEN** a look has 200 deals of five rotations each
- **THEN** its standard error is computed from 200 values, not 1,000

### Requirement: A stopped bench resumes by look
After each look the runner SHALL save what the next looks need (per-deal
differences, errors, blunder counts); a bench stopped during a look SHALL replay
only that look, from its first deal.

#### Scenario: Killed during the third look
- **WHEN** the runner is stopped while the third look is being played and started again
- **THEN** looks 1 and 2 are kept, and look 3 is played again from deal 400

### Requirement: Runner settings for v3 are frozen
The look size, the maximum deals and λ SHALL be recorded in the generation's state
when it starts; starting it again with a different value SHALL be refused with a
message naming the setting.

#### Scenario: Look size changed on resume
- **WHEN** a generation started with 200-deal looks is started again with 100-deal looks
- **THEN** the runner refuses and names the setting and both values

#### Scenario: λ changed on resume
- **WHEN** a generation started with λ = 1 is started again with λ = 0.7
- **THEN** the runner refuses and names the setting and both values
