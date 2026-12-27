# Spec Delta

## Purpose

Turns data, training and measurement into a repeatable improvement loop.
Each generation learns from games of the current best bot, and replaces it
only when a fair bench proves it is better.

## ADDED Requirements

### Requirement: One command runs one generation
The system SHALL provide one command, and a batch file the owner can
double-click, that runs a whole generation in order: self-play, training,
bench, report. It SHALL say at each step what it is doing and how long it
expects to take.

#### Scenario: Double-clicking the batch file
- **WHEN** the owner starts the generation batch file
- **THEN** a console window shows the current step, its progress and an estimated finish time, and ends with where the report is

#### Scenario: Python missing
- **WHEN** the training step starts and Python with PyTorch is not found
- **THEN** the run stops before training, names what is missing, and points to the setup instructions, keeping the self-play data

### Requirement: A generation is resumable
A generation that is stopped SHALL resume from the step and the point where it
stopped, without redoing finished work.

#### Scenario: Stopped during training
- **WHEN** a generation is stopped during training and started again
- **THEN** self-play is not repeated, and training restarts from its last checkpoint

### Requirement: Promotion needs a proven bench win
A new model SHALL become the champion only when a paired, seat-rotated mirror
bench proves it better than the current champion. The bench SHALL use at
least 100 deals and at least three precons of different archetypes, with VP
as the metric.

#### Scenario: A proven gain
- **WHEN** the candidate's VP gap over the champion is positive and outside its margin
- **THEN** it is promoted, and the previous champion is kept as a numbered file

#### Scenario: No proven gain
- **WHEN** the gap is inside its margin or negative
- **THEN** the champion is unchanged, and the report says the candidate was not promoted and why

#### Scenario: Too few deals
- **WHEN** a bench is requested with fewer than 100 deals for a promotion
- **THEN** the promotion is refused, and the run may still report the result as informational

### Requirement: The first generation is measured against the heuristic
The first trained model SHALL be benched, as the planner and as value search,
against the current heuristic bot. Its report SHALL state plainly whether
either beats the heuristic.

#### Scenario: Generation one
- **WHEN** generation one finishes
- **THEN** the report gives planner-versus-heuristic and value-search-versus-heuristic results, each with its gap, margin and verdict

### Requirement: The bench runs in parallel and covers several precons
The bench SHALL run its games across parallel worker processes. It SHALL
accept a list of precons. Its verdict SHALL be identical whatever the worker
count.

#### Scenario: Same bench, different worker counts
- **WHEN** the same bench is run with 1 worker and with 8
- **THEN** both report the same games, VP and verdict

### Requirement: Every generation writes a report
Each generation SHALL write a readable report. It SHALL hold the settings,
data size, training device and duration, validation error, bench results per
precon and overall, blunder-detector counts against the previous champion,
engine errors, and the promotion decision.

#### Scenario: Reading a report
- **WHEN** a generation finishes
- **THEN** a report file names every item above, and the console prints its path

### Requirement: Blunders do not rise
A candidate SHALL NOT be promoted if the `boty-2-liga` blunder detectors count
more blunders per game than for the champion, beyond the documented margin.

#### Scenario: Stronger but sloppier
- **WHEN** a candidate wins the bench but its blunders per game rise beyond the margin
- **THEN** it is not promoted, and the report names the detectors that rose

### Requirement: Progress is visible live
While a generation runs, a progress page SHALL show: the current step, games
played and planned, games per second, ETA, training loss so far, and the
latest bench results of the newest model against a random bot and against the
Balanced heuristic. The page SHALL refresh itself and open in a browser
without the game running.

#### Scenario: Watching a run
- **WHEN** the owner opens the progress page during self-play
- **THEN** it shows the step, games done out of planned, speed and ETA, refreshed at least every 30 s

#### Scenario: Seeing whether the network helps
- **WHEN** a model has been trained and benched
- **THEN** the page shows its VP gap, margin and verdict against the random bot and against Balanced, in plain words

### Requirement: Disk use stays within a budget
A run SHALL keep its data within a configured disk budget, and SHALL refuse to
start, or pause, when free space on the drive falls below a configured floor.
Intermediate caches SHALL be removable after training without losing the
model or the report.

#### Scenario: Low free space
- **WHEN** free space falls below the floor during self-play
- **THEN** the run stops cleanly after the current shard, keeps everything written so far, and the progress page and console say why and how much space is needed

#### Scenario: Budget planned up front
- **WHEN** a run starts
- **THEN** it estimates the space it will need, and refuses with that estimate if the estimate exceeds the budget or the free space minus the floor
