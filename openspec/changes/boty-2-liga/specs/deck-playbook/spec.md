# Spec Delta

## Purpose

Makes a bot a specialist of the deck it plays. A short playbook says what the
deck is for and how to play it. An LLM drafts it once per deck, the owner can
correct it, and both the strategist and the tactician read it. For the
tactician, the playbook and the round intent are all the guidance it needs.

## ADDED Requirements

### Requirement: A playbook has a fixed, validated shape
A playbook SHALL have these fields:
- the deck's archetype: stealth-bleed, vote, rush, wall, toolbox or ally;
- a short plan;
- a crypt priority order;
- key cards, each with when to play it;
- cards to hold;
- combos;
- threats to fear;
- a default posture.

Fields that fail validation SHALL be dropped, and the rest kept.

#### Scenario: A valid playbook
- **WHEN** a playbook with every field valid is loaded
- **THEN** all its fields are available to the bots

### Requirement: A playbook names only cards from its deck
A card or vampire named in a playbook that is not in the deck SHALL be dropped
with a warning visible to the owner.

#### Scenario: A misspelled card
- **WHEN** a generated playbook names a card that is not in the deck
- **THEN** that entry is dropped, and the owner sees a warning naming it

### Requirement: A playbook belongs to a deck and records the contents it was made for
A playbook SHALL be stored under its deck's identity (a bundled precon's set
and name, or a saved deck), and SHALL record the exact contents of the deck it
was made for. When the deck's contents change, its playbook SHALL still be
found and SHALL be marked outdated. The owner can then keep it, edit it or
regenerate it.

#### Scenario: A deck is edited
- **WHEN** the owner adds a card to a deck that has a playbook
- **THEN** the old playbook is still found for that deck, marked outdated, and not silently replaced

### Requirement: A loaded game finds its seats' playbooks
A saved game SHALL record which playbook each strategist seat used. When the
game is loaded, each strategist seat SHALL get that playbook again. When the
save records none, the playbook SHALL be looked up by the exact contents of
the seat's deck.

#### Scenario: Resuming a precon game
- **GIVEN** a strategist seat played a precon with a playbook and the game was saved
- **WHEN** the owner loads the save
- **THEN** that seat plays with the same playbook

### Requirement: Bots receive playbooks from their caller
Bot code SHALL receive playbooks from whoever creates the bot. It SHALL NOT
read browser storage itself, so the same bots work in the page, in background
workers and in the command-line tools.

#### Scenario: A comparison in a background worker
- **WHEN** a bot comparison runs in a background worker for a deck with a playbook
- **THEN** the bots in the worker use that playbook

### Requirement: The LLM drafts a playbook on request
On the owner's request, a playbook SHALL be drafted for a chosen deck (a
bundled precon or a saved deck) by the playbook role's model. That model
SHALL receive the full deck list and the printed text of its cards, with no
other seat's information.

#### Scenario: Drafting for a precon
- **WHEN** the owner asks for a playbook for a bundled precon with a provider configured
- **THEN** a playbook is drafted, validated and shown for review

### Requirement: A strategist seat without a playbook gets a draft before the game
When a game starts with a strategist seat whose deck has no playbook, a draft
SHALL be made before the first turn and used in that game. It SHALL be stored
marked as unreviewed, with a notice to the owner. If drafting fails, the game
SHALL start without a playbook and with a notice.

#### Scenario: A new deck at the table
- **WHEN** the owner starts a game with a strategist seat on a deck that has no playbook
- **THEN** a playbook is drafted before the first turn, used for that seat, and listed as unreviewed

#### Scenario: Drafting fails
- **WHEN** the draft request times out before the game starts
- **THEN** the game starts with that seat playing without a playbook, and the log says why

### Requirement: An outdated playbook is never replaced automatically
When a strategist seat's deck has an outdated playbook, the game SHALL use it
as it is and notify the owner. It SHALL NOT draft a replacement on its own.

#### Scenario: A deck edited since its playbook
- **WHEN** a game starts with a strategist seat whose deck changed after its playbook was made
- **THEN** the existing playbook is used, the owner is notified that it is outdated, and no new draft is made

### Requirement: A finished game can be reviewed to improve the playbook
After a game in which a strategist played a deck, the owner SHALL be able to
request a playbook review for each strategist seat separately. The playbook
role's model SHALL receive the game from that seat's perspective (its views,
its own cards, public events, the outcome) and the playbook, and SHALL return
proposed amendments, each with a reason.

#### Scenario: Reviewing after a loss
- **WHEN** the owner requests a review after a game in which the strategist was ousted early
- **THEN** a list of proposed amendments to that deck's playbook is shown, each with its reason

#### Scenario: Two strategist seats
- **WHEN** a game had two strategist seats and the owner requests reviews
- **THEN** each seat's review is built from its own perspective and lists amendments for its own deck's playbook

### Requirement: Amendments apply only with the owner's approval
Each proposed amendment SHALL be accepted or rejected by the owner one by one.
An accepted amendment SHALL update the playbook and count as an owner edit. A
rejected one SHALL leave the playbook unchanged.

#### Scenario: Accepting one of two amendments
- **WHEN** the owner accepts the first proposed amendment and rejects the second
- **THEN** only the first is applied, and the playbook counts as edited by the owner

### Requirement: A review sees only its seat's perspective
A playbook review SHALL NOT contain any card that was hidden from the
reviewed seat during the game.

#### Scenario: Opponents' hands after the game
- **WHEN** a review request is built for a finished game
- **THEN** it contains no card from other seats' hands, library order or face-down crypts
- **AND** a boundary test with a positive control checks review requests

### Requirement: The owner's edits are never overwritten silently
The owner SHALL be able to view and edit any playbook. An edited playbook
SHALL NOT be replaced by a regeneration without the owner's confirmation.

#### Scenario: Regenerating an edited playbook
- **WHEN** the owner requests a new draft for a deck whose playbook they edited
- **THEN** the owner is asked to confirm before the edited version is replaced

### Requirement: Playbooks persist on the owner's machine
Playbooks SHALL persist across sessions on the owner's machine. Playbooks for
bundled precons SHALL be storable as project files, so a reviewed playbook can
be kept with the project. A precon playbook's file name SHALL be derived
safely from its deck identity, whatever characters the deck's name contains.

#### Scenario: Restarting the game
- **WHEN** the owner restarts the game and opens a deck that has a playbook
- **THEN** the playbook is still there, with the owner's edits

#### Scenario: A deck name with a slash
- **WHEN** the owner saves a playbook for a deck whose name contains "/" and ":"
- **THEN** it is stored as one file inside the playbooks folder

### Requirement: Saving a precon playbook is guarded
The endpoint that saves a precon playbook as a project file SHALL accept only
the local game page, as the LLM bridge does. It SHALL write only inside the
playbooks folder, only for a precon the server knows, and atomically, so an
interrupted save never leaves a broken file.

#### Scenario: A path outside the folder
- **WHEN** a save request names a deck whose derived path would leave the playbooks folder
- **THEN** the request is refused and nothing is written

### Requirement: The tactician uses the playbook without an LLM
A bot with a playbook and no strategist SHALL still use it:
- the crypt priority order chooses which vampire to influence;
- cards to hold are kept unless needed for survival.

#### Scenario: Influence follows the crypt priority
- **GIVEN** a playbook lists vampire A before vampire B
- **WHEN** the tactician is offered influence on both, with no other difference
- **THEN** it influences A

### Requirement: No playbook means unchanged behaviour
A bot without a playbook SHALL behave exactly as it does today.

#### Scenario: A deck without a playbook
- **WHEN** a bot plays a deck that has no playbook
- **THEN** its decisions match the same bot kind with no playbook support
