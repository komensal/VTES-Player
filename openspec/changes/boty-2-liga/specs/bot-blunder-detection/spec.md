# Spec Delta

## Purpose

Measures bot quality without the owner having to play or see hidden hands, by
detecting obvious blunders automatically, judged on what the deciding seat
knew. The results are reported per bot kind over mass games, and per bot seat
for a game the owner played.

## ADDED Requirements

### Requirement: Detectors judge only what the deciding seat knew
A blunder detector SHALL judge a decision using only the information the
deciding seat could see when it decided. A hidden card held by another seat
MUST NOT turn a decision into a blunder.

#### Scenario: A bleed cancelled by a hidden reaction
- **GIVEN** a bot bleeds its prey with no blocker able to see the action
- **WHEN** the prey cancels the bleed with a card from its hand
- **THEN** no detector reports the bleed as a blunder

### Requirement: Each detector has a stable kind and severity
Every detector SHALL report hits under a stable kind name with a severity of
either `blunder` (a move a second-league player never makes) or `suspicious`
(a move worth a human look).

#### Scenario: A hit is classified
- **WHEN** a detector fires
- **THEN** the hit carries its detector kind and its severity

### Requirement: The initial detector catalogue
The detector suite SHALL include at least these kinds:
- `vote-burns-own-minion`
- `diablerie-own-vampire`
- `diablerie-likely-burns-diablerist`
- `card-without-effect`
- `permanent-never-used`
- `pool-to-brink`
- `hunt-at-full-blood`
- `bleed-not-prey`
- `hopeless-block`

#### Scenario: The owner's reported blunders are covered
- **WHEN** a bot diablerises its own vampire and then votes for the blood hunt on its own diablerist
- **THEN** both `diablerie-own-vampire` and `vote-burns-own-minion` report a hit

### Requirement: A card without effect is told apart from a card that was answered
The `card-without-effect` detector SHALL report a played card only when its
resolution changed nothing beyond paying its cost and moving the card, and no
other seat responded between the play and the resolution.

#### Scenario: A modifier that changed nothing
- **WHEN** a bot plays an action modifier, nobody responds, and the action resolves exactly as it would have without it
- **THEN** `card-without-effect` reports a hit

#### Scenario: A card countered by another seat
- **WHEN** another seat responds to the card and it fizzles
- **THEN** `card-without-effect` reports no hit

### Requirement: Card-defect suspects are reported separately
When a `card-without-effect` hit involves a card the engine resolves without
any effect event at all, the hit SHALL also be listed as a possible card
defect, so it can be handed to rules and card verification.

#### Scenario: An inert card
- **WHEN** a bot plays a card whose resolution emits no effect event in any game of the run
- **THEN** the report lists that card under possible card defects, with a reproducible position

### Requirement: Every hit is reproducible
Every hit SHALL carry a position reference: setup, command prefix and deciding
seat. It SHALL also carry the option the bot chose, so that replaying the
prefix reaches the same decision.

#### Scenario: Replaying a hit
- **WHEN** the setup and command prefix of a hit are replayed
- **THEN** the engine asks the same seat to decide, and the chosen option is on offer

### Requirement: Mass report per bot kind
A command SHALL play a seeded number of bot-vs-bot games on chosen decks and
bot kinds, rotating seats so every kind plays the same deals. It SHALL report,
per bot kind and per detector, hits per 100 games and per 1,000 decisions.

#### Scenario: Baseline across the existing bot kinds
- **WHEN** the mass report runs over the heuristic playstyles, a tuned profile, the neural policy and a local LLM bot
- **THEN** it prints one row per bot kind with its hit rates, and the run is repeatable from its seed

#### Scenario: Same seed, same report
- **WHEN** the mass report runs twice with the same seed and deterministic bot kinds
- **THEN** both reports are identical

### Requirement: Detectors are proven by controls
Every detector SHALL have a positive control (a position where the blunder is
made and the detector fires) and a negative control (a similar position with a
justified choice where it does not fire).

#### Scenario: The vote detector's controls
- **WHEN** the controls for `vote-burns-own-minion` run
- **THEN** the positive control is detected and the negative control is not

### Requirement: Post-game report from a game log
A command SHALL read a game log written by the dev server, replay it, and list
every detector hit made by a bot seat in turn order. Each hit SHALL be shown
with the narrated context and the bot seat's kind. Human seats SHALL be
excluded unless requested.

#### Scenario: The owner's last game
- **WHEN** the owner runs the post-game report on a log in `logs/`
- **THEN** the report lists each bot blunder with turn, seat, bot kind, what was chosen and why it was flagged
- **AND** the owner's own decisions are not judged

### Requirement: Game logs record each seat's bot kind
The game log header SHALL record, for every seat, whether it is human or a
bot, and which bot kind. A log without this information SHALL be reported with
the kind `unknown`, not rejected.

#### Scenario: A new log
- **WHEN** a game with an LLM bot and two heuristic playstyles starts
- **THEN** the log header names each seat's kind

#### Scenario: An older log
- **WHEN** the post-game report reads a log written before this change
- **THEN** it reports the bot kinds as `unknown` and still runs the detectors
