# Spec Delta

## Purpose

Provides a fixed, repeatable set of game positions with known good or
forbidden answers, so any bot kind (including an LLM one) can be scored
quickly and cheaply on second-league decisions, without playing whole games.

## ADDED Requirements

### Requirement: A puzzle states a position and judged answers
A puzzle SHALL consist of:
- a position, given either as setup plus command prefix or as a fixture built
  in code;
- the deciding seat;
- a set of accepted answers, a set of forbidden answers, or both, written as
  option-id prefixes;
- a category: defence, pool, tempo, cards or table;
- a severity;
- a plain-language description.

#### Scenario: A puzzle with forbidden answers only
- **WHEN** a puzzle lists forbidden answers and no accepted answers
- **THEN** any offered option that matches no forbidden prefix passes

#### Scenario: A puzzle with accepted answers
- **WHEN** a puzzle lists accepted answers
- **THEN** the agent passes only if its chosen option matches one of them

### Requirement: Forbidden answers are checked first
A chosen option that matches any forbidden prefix SHALL fail the puzzle, even
when it also matches an accepted prefix.

#### Scenario: Overlapping prefixes
- **GIVEN** a puzzle accepts `vote:` and forbids `vote:prisci:for`
- **WHEN** the agent chooses `vote:prisci:for`
- **THEN** the puzzle fails

### Requirement: Fixture puzzles are reviewable without playing
Every fixture-built puzzle SHALL carry a description the owner can review by
reading alone. The description states the board facts that matter and the
answer that a second-league player gives.

#### Scenario: A lethal bleed puzzle
- **WHEN** the owner reads the description "prey has 3 pool, you have an unlocked vampire with a stealth bleed for 3 and no visible intercept"
- **THEN** the accepted answer is that bleed, and the owner can confirm or reject it without starting a game

### Requirement: Detector hits become candidate puzzles
A `blunder`-severity detector hit SHALL be convertible into a candidate puzzle
whose forbidden answer is the option the bot chose, with the position taken
from the hit. A candidate SHALL count towards results and the baseline only
after it is reviewed and promoted.

#### Scenario: Extracting a puzzle from a hit
- **WHEN** the mass report finds a `vote-burns-own-minion` hit
- **THEN** a candidate puzzle is produced from it that forbids voting for, at that position

#### Scenario: An unreviewed candidate
- **WHEN** the runner scores an agent while a candidate puzzle is unreviewed
- **THEN** the candidate is not counted in the results or the baseline

### Requirement: An exam set is held out
A separate exam set of puzzles SHALL exist. It SHALL NOT be used while tuning
any bot, prompt or weight, and SHALL be used only for the exam.

#### Scenario: Tuning a prompt
- **WHEN** the strategist's prompt is tuned against puzzles
- **THEN** the exam set is not part of that run

### Requirement: The runner asks the agent the normal way
The puzzle runner SHALL present each puzzle to an agent through the same
decision path as a game. The agent SHALL receive only the deciding seat's
view and masked state.

#### Scenario: The information boundary in puzzles
- **WHEN** a puzzle position holds cards in other seats' hands
- **THEN** the agent under test cannot read them

### Requirement: Results are reported per category
The runner SHALL report pass, fail and stale counts per category and per
severity for the agent under test. It SHALL also list each failed puzzle with
its description and the chosen option.

#### Scenario: A run on the heuristic bot
- **WHEN** the runner scores the heuristic bot on the puzzle set
- **THEN** it prints counts per category and a list of failures

### Requirement: Stale puzzles are not failures
When a puzzle's position can no longer be reached or judged, the puzzle SHALL
be reported as stale, not as failed. This covers a replay that diverges, a
different deciding seat, a puzzle with accepted answers none of which is on
offer, and a puzzle with only forbidden answers none of which is on offer.

#### Scenario: A card fix changes the replay
- **GIVEN** a card's behaviour was corrected after a puzzle was extracted
- **WHEN** the puzzle's replay no longer reaches the recorded decision
- **THEN** the puzzle is reported as stale, and the run does not fail on it

#### Scenario: The forbidden option is no longer offered
- **WHEN** a forbidden-only puzzle reaches its decision but none of its forbidden options is on offer
- **THEN** the puzzle is reported as stale, not passed

### Requirement: Network-free puzzles run in the test suite
Puzzles for deterministic, local bot kinds SHALL run in the normal test
suite. Puzzles for LLM bot kinds SHALL run only through a separate command,
so the test suite never needs the network.

#### Scenario: Running the test suite offline
- **WHEN** `npm test` runs with no network and no LLM configured
- **THEN** the puzzle tests for local bot kinds run, and none of them call an LLM

### Requirement: Non-deterministic agents are sampled
For an agent whose answers can vary, the runner SHALL ask each puzzle a
configurable number of times and report the pass rate per puzzle. Answers
made by a fallback after a provider failure SHALL be counted separately and
SHALL NOT count as the model's passes.

#### Scenario: An LLM bot scored three times
- **WHEN** the runner asks an LLM bot each puzzle three times
- **THEN** each puzzle reports passes out of three

#### Scenario: A provider failure during a run
- **WHEN** one of three answers came from the fallback after a timeout
- **THEN** that answer is reported as a fallback and is not counted as a pass for the model
