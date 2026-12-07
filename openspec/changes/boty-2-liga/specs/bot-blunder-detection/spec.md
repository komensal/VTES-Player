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

### Requirement: Each detector has a stable kind and a fixed severity
Every detector SHALL report hits under a stable kind name and a severity fixed
per detector: `blunder` (a move a second-league player never makes) or
`suspicious` (a move worth a human look, which can be right in context). Only
`blunder` hits SHALL count towards the exam.

#### Scenario: A hit is classified
- **WHEN** a detector fires
- **THEN** the hit carries its detector kind and that detector's severity

### Requirement: The initial detector catalogue
The detector suite SHALL include at least these kinds: `vote-burns-own-minion`,
`diablerie-own-vampire`, `self-oust`, `card-without-effect`,
`diablerie-likely-burns-diablerist`, `permanent-never-used`, `pool-to-brink`,
`hunt-at-full-blood`, `bleed-not-prey` and `hopeless-block`. Each detector's
firing condition SHALL be written down in its design doc.

#### Scenario: The owner's reported blunders are covered
- **WHEN** a bot diablerises its own vampire and then votes for the blood hunt on its own diablerist
- **THEN** both `diablerie-own-vampire` and `vote-burns-own-minion` report a hit

### Requirement: Only self-harm and wasted plays are blunders
The `vote-burns-own-minion`, `diablerie-own-vampire`, `self-oust` and
`card-without-effect` detectors SHALL report severity `blunder`. Every other
detector in the initial catalogue SHALL report severity `suspicious`.

#### Scenario: A bleed on a seat other than the prey
- **WHEN** `bleed-not-prey` fires
- **THEN** the hit is `suspicious`, and it does not count towards the exam

### Requirement: A card without effect is judged at the moment of the play
The `card-without-effect` detector SHALL judge a card play at the moment it
was chosen, on the deciding seat's masked state, by comparing the play with
passing one ply ahead under the same rules as the "changes nothing" gate. It
SHALL report a hit only when the two outcomes match, the card resolved, and
no other seat responded between the play and its resolution. A card the
playbook marks for cycling SHALL NOT be reported.

#### Scenario: A modifier that changed nothing
- **WHEN** a bot plays an action modifier, nobody responds, and playing it was no different from passing on the seat's masked state
- **THEN** `card-without-effect` reports a hit

#### Scenario: A card countered by another seat
- **WHEN** another seat responds to the card and it fizzles
- **THEN** `card-without-effect` reports no hit

#### Scenario: A card that draws
- **WHEN** a bot plays a card whose only effect is to draw it cards
- **THEN** `card-without-effect` reports no hit

### Requirement: Card-defect suspects are reported separately
A card SHALL be listed as a possible card defect when, in any game of the run,
it resolved without any effect event across its whole resolution, including
an action it started, up to that action's end. Draws that replace a played
card SHALL count as bookkeeping. Draws the card itself causes SHALL count as
an effect. The list SHALL be handed to rules and card verification.

#### Scenario: An inert card
- **WHEN** a bot plays a card whose resolution emits no effect event in any game of the run
- **THEN** the report lists that card under possible card defects, with a reproducible position

#### Scenario: An action card
- **WHEN** a bot plays an action card whose effect events arrive only when the action resolves
- **THEN** the card is not listed as a possible defect

### Requirement: Every hit is reproducible
Every hit SHALL carry a position reference: the game setup, the command prefix
and the deciding seat. It SHALL also carry the option the bot chose, so that
replaying the prefix reaches the same decision.

#### Scenario: Replaying a hit
- **WHEN** the setup and command prefix of a hit are replayed
- **THEN** the engine asks the same seat to decide, and the chosen option is on offer

### Requirement: Mass report per bot kind
A command SHALL play a seeded number of bot-vs-bot games on chosen decks and
bot kinds, rotating seats so every kind plays the same deals. It SHALL report,
per bot kind and per detector, hits per 100 seat-games (one seat of that kind
in one game) and per 1,000 decisions. Decisions that an LLM bot's fallback
made after a provider failure SHALL be reported separately and SHALL NOT count
as that model's decisions.

#### Scenario: Baseline across the existing bot kinds
- **WHEN** the mass report runs over the heuristic playstyles, a tuned profile, the neural policy and a local LLM bot
- **THEN** it prints one row per bot kind with its hit rates, and the run is repeatable from its seed

#### Scenario: Two seats of one kind
- **WHEN** a game seats two Balanced bots
- **THEN** that game counts as two seat-games for Balanced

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
excluded unless requested. Decisions abandoned by an undo SHALL be dropped
from the replay at the log's rewind marker.

#### Scenario: The owner's last game
- **WHEN** the owner runs the post-game report on a log in `logs/`
- **THEN** the report lists each bot blunder with turn, seat, bot kind, what was chosen and why it was flagged
- **AND** the owner's own decisions are not judged

#### Scenario: A log with an undo
- **WHEN** the log holds decisions, a rewind marker to decision N, and new decisions
- **THEN** the report replays the first N decisions followed by the new ones

### Requirement: A game log holds exactly one game
Loading a different game at the table SHALL start a new game log with its own
header. A log SHALL never continue one game's decisions under another game's
setup.

#### Scenario: Loading game B after game A
- **WHEN** the owner loads game B from a file while game A is on the table
- **THEN** game B's decisions go into a new log headed by game B's setup

### Requirement: Game logs record each seat's bot kind
The game log header SHALL record, for every seat, whether it is human or a
bot, and which bot kind, as seated when the game begins. A log without this
information SHALL be reported with the kind `unknown`, not rejected.

#### Scenario: A new log
- **WHEN** a game with an LLM bot and two heuristic playstyles starts
- **THEN** the log header names each seat's kind

#### Scenario: An older log
- **WHEN** the post-game report reads a log written before this change
- **THEN** it reports the bot kinds as `unknown` and still runs the detectors
