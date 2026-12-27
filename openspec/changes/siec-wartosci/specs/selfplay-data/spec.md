# Spec Delta

## Purpose

Produces the training data for the value network: large batches of seeded
bot-versus-bot games, sampled from each seat's own masked view and labelled
with that seat's final result.

## ADDED Requirements

### Requirement: Self-play runs as one local command
The system SHALL provide one command that plays a requested number of seeded
5-seat games, split across a chosen number of parallel worker processes. It
SHALL report progress, throughput and an estimated finish time while it runs.

#### Scenario: Running a batch
- **WHEN** the owner runs self-play for 1,000 games on 8 workers
- **THEN** 1,000 games are played, progress shows games done, games per second and an estimated finish time, and the run ends with a summary

#### Scenario: Worker count above the machine
- **WHEN** more workers are requested than the machine has logical processors
- **THEN** the run uses at most the processor count and says so

### Requirement: Self-play is reproducible
Every game SHALL be fully determined by the run's seed, its index, and the
recorded table setup. The same run settings SHALL produce the same games and
the same samples whatever the worker count.

#### Scenario: Same settings, different worker counts
- **WHEN** the same run is played once with 1 worker and once with 8 workers
- **THEN** both produce identical samples, in a stable order

### Requirement: Samples come only from the seat's masked view
Every sample SHALL be built from what the sampled seat could see at that
moment: the masked state for that seat and its own deck list. Nothing hidden
from that seat SHALL influence a sample.

#### Scenario: Changing a hidden card
- **WHEN** a card in another seat's hand or in any library is swapped for a different card at a sampled moment
- **THEN** the sample recorded for the sampled seat is byte-identical

#### Scenario: Own hidden library order
- **WHEN** the order of the sampled seat's own library is shuffled differently
- **THEN** the sample is identical, because only the library's composition is known to its owner

### Requirement: Samples are labelled with the final result
Each sample SHALL be labelled with the sampled seat's final victory points
and whether that seat was ousted. A game that ends at the turn cap SHALL be
marked as unfinished and labelled by a documented rule.

#### Scenario: A finished game
- **WHEN** a game ends with the sampled seat holding 2 VP and not ousted
- **THEN** every sample from that seat in that game carries VP 2 and "not ousted"

#### Scenario: A game reaching the turn cap
- **WHEN** a game reaches its turn cap before one seat remains
- **THEN** its samples are marked unfinished, and the run summary reports how many games ended that way

### Requirement: Tables vary on purpose
Self-play tables SHALL draw decks, playstyles, bot kinds and standing intents
from configured mixes. A configured share of decisions SHALL be exploration
moves taken among safe legal options. The mix SHALL be recorded with the run.

#### Scenario: A mixed run
- **WHEN** a run uses the default mix
- **THEN** its summary lists how many games each deck, playstyle and bot kind took part in, and the exploration share

#### Scenario: Exploration stays safe
- **WHEN** an exploration move is taken
- **THEN** it is chosen only from options the shared safety layer allows

### Requirement: Runs are resumable and sharded
A run SHALL write its samples in shards and SHALL resume after an interruption
without repeating or losing games. Data SHALL be stored locally in a
git-ignored folder.

#### Scenario: Interrupted and resumed
- **WHEN** a run of 10,000 games is stopped after 4,000 and started again with the same settings
- **THEN** it continues from game 4,001, and the final data equals an uninterrupted run

#### Scenario: Data is never committed
- **WHEN** a run finishes
- **THEN** its data folder is ignored by git

### Requirement: Engine failures are reported, not hidden
A game that throws, or breaks an engine invariant, SHALL be recorded with its
seed and its log, excluded from the data, and counted in the summary. A run
SHALL NOT silently drop games.

#### Scenario: A game throws
- **WHEN** one game throws an engine error
- **THEN** its seed and a replayable log are saved, its samples are excluded, and the summary counts one error
