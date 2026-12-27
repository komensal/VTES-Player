# Spec Delta

## Purpose

A learned judgement of a position. Given what one seat can see, it estimates
the victory points that seat will finish with. It is trained locally on
self-play data and runs in the game without a GPU, Python or network access.

## ADDED Requirements

### Requirement: The encoding is seat-relative and carries card identity
The value network SHALL read a position as the seat sees it, with the other
seats in table order relative to it (prey, grand-prey, and on round to the
predator). Every visible card SHALL be identified by its card, not only by
counts or types.

#### Scenario: Two positions that differ by one card
- **WHEN** two positions are identical except that a minion carries a different equipment card
- **THEN** their encodings differ

#### Scenario: Rotating the table
- **WHEN** the same position is encoded for a seat after renaming every seat while keeping table order
- **THEN** the encoding is identical

### Requirement: The encoding uses only visible information
The encoding SHALL be computed from the masked state for the deciding seat and
that seat's own deck list. Opponents' deck lists SHALL NOT be read, even when
open decklists are on.

#### Scenario: Open decklists on and off
- **WHEN** the same position is encoded with open decklists on and with them off
- **THEN** the encoding is identical

#### Scenario: Hidden cards changed
- **WHEN** another seat's hand or any library order is changed
- **THEN** the encoding is identical

### Requirement: The model answers in VP and oust risk
For a position, the network SHALL return the expected final VP of the seat and
the probability that the seat is ousted. Its answer SHALL be deterministic for
a given model file and position.

#### Scenario: Asking twice
- **WHEN** the same position is evaluated twice with the same model
- **THEN** both answers are identical

### Requirement: The model file is versioned and validated
A model SHALL be a single file that names its format version, encoding
version, card vocabulary, training summary and creation date. A file that
does not match the running encoding SHALL be refused with a reason, never
partly used.

#### Scenario: An outdated model file
- **WHEN** a model trained for an older encoding is loaded
- **THEN** it is refused, and the reason names both versions

#### Scenario: A card unknown to the model
- **WHEN** a position contains a card that was not in the model's vocabulary
- **THEN** the card is encoded through a documented unknown-card path, and the use is counted

### Requirement: Training runs locally on the GPU when available
Training SHALL run from one command on local data. It SHALL use the NVIDIA GPU
when PyTorch with CUDA is installed, and the CPU otherwise. It SHALL report the
device it used, the data size, validation loss and duration.

#### Scenario: GPU present
- **WHEN** training starts with CUDA available
- **THEN** the report names the GPU and the run uses it

#### Scenario: Validation held out
- **WHEN** a model is trained
- **THEN** a share of games, not just samples, is held out, and the report gives the validation error in VP and the oust-prediction accuracy

### Requirement: Inference is fast and needs nothing installed
Evaluating one position SHALL run in plain TypeScript in Node and in the
browser, with no GPU, Python or network. It SHALL take at most 5 ms on the
owner's machine.

#### Scenario: Evaluation speed
- **WHEN** 1,000 positions from a real game are evaluated in the browser
- **THEN** the mean time per position is at most 5 ms

#### Scenario: Python and Node agree
- **WHEN** the same positions are evaluated by the training code and by the TypeScript code
- **THEN** the answers agree within a documented tolerance
