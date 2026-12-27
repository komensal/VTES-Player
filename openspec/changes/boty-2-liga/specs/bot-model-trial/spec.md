# Spec Delta

## Purpose

Lets the owner check whether an LLM model plays well enough to build on, by
having it play real games on the same tables as the standard Balanced bot,
without writing puzzles or judging moves by hand.

## ADDED Requirements

### Requirement: A trial compares models with Balanced on the same tables
A trial SHALL take a list of models and a number of deals, 100 by default. It
SHALL first play every deal with Balanced bots in all five seats. It SHALL
then play the same deals once per listed model, with that model in one seat
and Balanced bots in the other four.

#### Scenario: A trial of two models
- **WHEN** the owner runs a trial of two reliable models with 100 deals
- **THEN** 100 reference games and 100 games per model are played, 300 in total

### Requirement: Each deal is a random table that can be repeated
A deal SHALL fix, from its seed, five randomly chosen published precons, the
seating and every shuffle. Games SHALL start from the first turn with full
decks. The seat under test SHALL be the same in the reference game and in
every model's game of that deal, and SHALL rotate from deal to deal.

#### Scenario: The same table for the next model
- **WHEN** the second model plays deal 3
- **THEN** the decks, the seating, the opening hands and the seat under test match those of the reference game and of the first model's game of deal 3

#### Scenario: Seat rotation
- **WHEN** a trial of 100 deals completes
- **THEN** each of the five seats was the seat under test 20 times

### Requirement: The model makes every choice of its seat
The bot under test SHALL ask the model at every decision of its seat that has
more than one legal option, including influence, master cards, actions,
action modifiers, reactions, blocks, every combat choice, votes and discards.
No other bot SHALL decide for it. The shared safety layer SHALL stay active,
and each choice it replaces SHALL be counted.

#### Scenario: A choice in combat
- **WHEN** the seat under test may choose between two strikes or play a combat card
- **THEN** the model is asked

#### Scenario: An action modifier
- **WHEN** the seat under test may play an action modifier or pass
- **THEN** the model is asked

#### Scenario: A forced choice
- **WHEN** only one option is legal
- **THEN** it is taken, and no request is sent

### Requirement: The trial can run the strategist
Once the strategist exists, a trial SHALL also be able to run the strategist
with each model, on the same deals as the bot that asks the model at every
decision.

#### Scenario: Comparing the two ways of using a model
- **WHEN** the owner runs both bots with one model on the same deals
- **THEN** the report shows one row for each of them beside the Balanced reference

### Requirement: Unreliable models stop early
After the first 10 deals the trial SHALL stop a model that cannot complete
its games or exceeds the failure-rate limit. It SHALL NOT stop a model early
because of its victory points.

#### Scenario: A model that keeps failing
- **WHEN** a model exceeds the failure-rate limit in its first 10 games
- **THEN** it is marked as eliminated, and its remaining games are not played

#### Scenario: A weak start
- **WHEN** a reliable model scores below the reference in its first 10 games
- **THEN** it goes on to play the remaining deals

### Requirement: Opponents and hidden cards stay hidden
The model under test SHALL receive only what its seat may see, exactly as in
a game.

#### Scenario: Opponents' hands
- **WHEN** a trial game sends a request to the model
- **THEN** the request holds no card from another seat's hand

### Requirement: The report shows quality, reliability and result
For the reference and for each model the trial SHALL report: games completed,
request failures, mean latency, `blunder` and `suspicious` hits per 100
seat-games, how often the safety layer replaced the model's choice, wins and
mean victory points. For each model it SHALL also report the mean victory
point difference from the reference on the same deals, with its 95% margin.

#### Scenario: Reading the result
- **WHEN** a trial of three models completes
- **THEN** the report shows one row for Balanced and one row per model

### Requirement: A trial eliminates weak models and does not overclaim
The trial SHALL mark a model as eliminated, with the reason, when it cannot
complete its games, exceeds the failure-rate limit, makes more `blunder` hits
than the reference by more than the 95% margin, or has a victory point margin
entirely below zero. Every
other model SHALL be marked as kept. The report SHALL NOT call a kept model
better than Balanced or than another model unless the margin supports it. The
owner SHALL make the final choice.

#### Scenario: A close result
- **WHEN** a model scores 0.2 victory points above the reference with a margin of 0.9
- **THEN** it is marked as kept, and the report says that there are too few games to call it better

#### Scenario: A clearly weaker model
- **WHEN** a model's whole margin lies below zero
- **THEN** it is marked as eliminated, with that reason

### Requirement: Failed games are not scored
A game in which the model's request failed after its retries SHALL be set
aside, counted as a failure and left out of the victory point result.
Balanced SHALL NOT finish such a game under the model's name.

#### Scenario: The provider stops answering
- **WHEN** the provider stops answering in the middle of deal 4
- **THEN** that game is not scored, and the report counts the failure

A trial's request SHALL be patient: it waits out an overloaded provider, a
server error, a missing model and a dropped connection, retrying until its own
deadline (default 600 seconds, settable on the command line and in the lab,
without changing the deadline of play). The retries SHALL be counted in the
report as the provider's unreliability, not as the model's play.

A game in which the model needs more than 400 choices SHALL be stopped and
counted as not finished by the model, with the reason in the report; it SHALL
NOT be scored.

#### Scenario: A request that waits out an overload
- **WHEN** the provider answers "overloaded" twice and then answers
- **THEN** the game goes on, the report shows two retries and no failed request

#### Scenario: A game that never ends
- **WHEN** a game passes 400 choices of the model's seat
- **THEN** the game is stopped, counted as not finished by the model and left out of the victory point result

### Requirement: A trial can be stopped, resumed and extended
Finished games SHALL be stored as they end. The owner SHALL be able to
cancel a trial, resume it after a reload at the first missing game, and add
deals to a finished trial without replaying the earlier ones. The answers of
a game that did not finish SHALL be kept as well, and a resume SHALL replay
them without asking the model again before asking for the first missing one.
If a stored answer is no longer one of the offered options, the stored part
SHALL be dropped and the game started over.

#### Scenario: Resuming after a rate limit
- **GIVEN** a trial stopped after 14 finished games
- **WHEN** the owner resumes it
- **THEN** it continues with the missing games, and the 14 are kept

#### Scenario: Resuming a game cut in the middle
- **GIVEN** a game stopped after 30 of the model's answers
- **WHEN** the owner resumes the trial
- **THEN** the 30 are replayed without a request, and the model is asked from the 31st choice

#### Scenario: A stored answer that no longer fits
- **WHEN** a stored answer is not among the options offered at its choice
- **THEN** the stored answers of that game are dropped and the game is played from its start

#### Scenario: Adding deals for the finalists
- **WHEN** the owner extends a 100-deal trial to 200 deals for one model
- **THEN** only deals 101 to 200 are played, for the reference and for that model

### Requirement: The trial runs from the AI Training Lab
The AI Training Lab SHALL offer the trial: the list of models, the number of
deals, the seed, start, cancel and resume, and the report. Before a run
starts, it SHALL show the estimated number of requests and duration. A
command SHALL run the same trial from the terminal. Without a configured
provider the lab SHALL say so and SHALL NOT start a trial.

#### Scenario: Running from the lab
- **WHEN** the owner enters three model names, keeps 100 deals and starts the trial
- **THEN** the lab shows the progress per model, then the report

#### Scenario: The same trial from the terminal
- **WHEN** the same models, deals and seed are run from the terminal
- **THEN** the same tables are played
