# Spec Delta

## Purpose

Makes a bot a specialist of the deck it plays. A short playbook says what the
deck is for and how to play it. An LLM drafts it once per deck, the owner can
correct it, and both the strategist and the tactician read it.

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

### Requirement: A playbook is tied to its deck's contents
A playbook SHALL be keyed to the exact contents of its deck. When the deck's
contents change, its playbook SHALL be marked outdated. The owner can then
keep it, edit it or regenerate it.

#### Scenario: A deck is edited
- **WHEN** the owner adds a card to a deck that has a playbook
- **THEN** the playbook is marked outdated, and it is not silently replaced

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
request a playbook review. The playbook role's model SHALL receive the game
from that seat's perspective (its views, its own cards, public events, the
outcome) and the playbook, and SHALL return proposed amendments, each with a
reason.

#### Scenario: Reviewing after a loss
- **WHEN** the owner requests a review after a game in which the strategist was ousted early
- **THEN** a list of proposed amendments to that deck's playbook is shown, each with its reason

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
- **THEN** it contains no card from other seats' hands, libraries or face-down crypts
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
be kept with the project.

#### Scenario: Restarting the game
- **WHEN** the owner restarts the game and opens a deck that has a playbook
- **THEN** the playbook is still there, with the owner's edits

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
