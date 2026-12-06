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
bundled precon or a saved deck). The model SHALL receive the full deck list
and the printed text of its cards, with no other seat's information.

#### Scenario: Drafting for a precon
- **WHEN** the owner asks for a playbook for a bundled precon with a provider configured
- **THEN** a playbook is drafted, validated and shown for review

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
