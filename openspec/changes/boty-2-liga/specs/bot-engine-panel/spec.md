# Spec Delta

## Purpose

Shows the people at the table what a model-driven bot is doing, and lets them
replace the engine behind it when it keeps failing. An engine is what decides
for a layer of a bot: a named model at a named endpoint, or Balanced.

## ADDED Requirements

### Requirement: The game panel shows what a bot is doing
While a bot's decision waits for a model, the game panel SHALL show the seat,
the engine, how long it has been waiting, and one of these states: thinking,
waiting for a free request slot, waiting for an overloaded provider, or asking
again after a failed try, with the number of the try and why the last one
failed in plain words.

#### Scenario: A bot is thinking
- **WHEN** a bot's request has been out for 40 seconds with no failure
- **THEN** the panel names the seat and the engine, says that it is thinking, and shows the time

#### Scenario: A try is cut off
- **WHEN** the model reasons to its token limit without a choice and the question is asked again
- **THEN** the panel says that the answer had no move and that try 2 is running

#### Scenario: The provider is overloaded
- **WHEN** the provider refuses a request for now and the client waits to repeat it
- **THEN** the panel says that the provider is busy and that the bot is waiting for it

### Requirement: The status gives away nothing hidden
The status SHALL NOT name the options, the cards, the kind of choice or the
model's reasoning. It SHALL NOT show provider text or the API key.

#### Scenario: A bot holds a reaction
- **WHEN** a bot's model decides whether to play a reaction from its hand
- **THEN** the panel shows the same words as for any other choice of that bot

### Requirement: Repeated failure offers another engine
When three tries in a row for one decision fail, the table SHALL stop at that
decision and offer the players three choices: try again, use another engine
from the list, or use Balanced. A failure that a repeat cannot mend, such as a
rejected key, SHALL bring the offer at once. A busy provider is waited for,
and one minute of refusals counts as one failed try. The game SHALL wait for
the player's answer, and SHALL NOT change the engine by itself beyond the
backup models the owner configured for it.

#### Scenario: Three failed tries
- **GIVEN** a bot's model has failed three times on one decision
- **WHEN** the third failure arrives
- **THEN** the panel names the seat, the engine and the reason, and offers to try again, pick another engine, or use Balanced

#### Scenario: Picking another engine
- **WHEN** the player picks another engine
- **THEN** that engine is asked the same decision, and the game goes on from there

#### Scenario: Trying again
- **WHEN** the player chooses to try again
- **THEN** the same engine is asked the same decision, with a new count of tries

#### Scenario: A rejected key
- **WHEN** the provider rejects the engine's key
- **THEN** the offer appears after that one failure

### Requirement: An engine can be changed for the strategist and for the tactician
Each bot seat SHALL have one engine for its strategist and one for its
tactician, and each SHALL be replaceable on its own. The offer SHALL be about
the layer that failed. The player SHALL be able to open the same choice from
the game panel at any time, and choose whether it applies to that seat or to
every bot seat using the same engine. For the strategist, Balanced means no
plans: the tactician plays alone.

#### Scenario: The strategist's model fails
- **GIVEN** a bot with a model as strategist and Balanced as tactician
- **WHEN** planning fails three times and the player picks another model
- **THEN** the new model plans, and the tactician is unchanged

#### Scenario: The tactician's model fails
- **GIVEN** a bot whose tactician is a model
- **WHEN** it fails three times and the player picks Balanced
- **THEN** Balanced makes that decision and the later ones, and the strategist goes on planning

#### Scenario: Four bots on one failing engine
- **WHEN** the player picks a new engine for every bot seat using the failed one
- **THEN** all of those seats use it, and no second offer appears for them about the old one

### Requirement: The replacement list shows what can be used
The list SHALL hold Balanced and every engine configured on the owner's
machine, with its name and whether the owner marked it as paid. Balanced SHALL
always be available. An engine that failed earlier in this game SHALL be
marked. A paid engine SHALL be used only after a player picks it in a game or
chooses it for a seat before the game.

#### Scenario: Only one engine is configured
- **WHEN** the only configured engine fails three times
- **THEN** the player can still try again or use Balanced

#### Scenario: A paid engine
- **WHEN** the list holds an engine marked as paid
- **THEN** it is shown as paid, and the game never switches to it by itself

### Requirement: An engine change is recorded and kept
Every engine change SHALL appear in the game log with the seat, the layer, the
old and the new engine. A saved game SHALL remember each seat's engines. A
game with engine changes SHALL replay from its command log without any model.

#### Scenario: Saving after a change
- **WHEN** the player changes a seat's tactician, saves and loads the game
- **THEN** the seat plays with the engine chosen last

#### Scenario: A saved engine that is gone
- **WHEN** a loaded game names an engine that is no longer configured
- **THEN** the engine choice is offered before that bot's first decision

### Requirement: Undo withdraws an offer
When the game is rewound, restarted or loaded, an open offer SHALL close, its
requests SHALL be cancelled, and the count of failed tries SHALL start again.
The chosen engines SHALL stay.

#### Scenario: Undo while the offer is open
- **WHEN** the player undoes a move while the offer is shown
- **THEN** the offer closes, and a late answer of the old request changes nothing

### Requirement: Games with nobody at the table do not wait
A bot comparison, a trial, a bench or a puzzle run SHALL NOT show an offer.
It SHALL fall back or set the game aside by its own rules.

#### Scenario: A model fails during a trial
- **WHEN** a model fails in an unattended trial game
- **THEN** no offer is made, and the game is set aside as the trial's rules say
