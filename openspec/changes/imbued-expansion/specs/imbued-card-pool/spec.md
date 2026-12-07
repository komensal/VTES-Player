# Spec Delta

## Purpose

Governs which Imbued-related cards the pool admits and when, so that no
card that needs imbued is listed as supported while it does nothing, and
imbued crypt cards enter decks only with the owner's approval.

## ADDED Requirements

### Requirement: Imbued crypt cards are admitted only by the owner
Imbued crypt cards SHALL enter the registry's crypt pool only after the
owner approves the change to the crypt admission config, and each admitted
imbued MUST be whole (its printed text implemented).

#### Scenario: Before approval
- **WHEN** the registry is built without the owner-approved admission
- **THEN** the crypt pool contains no imbued

#### Scenario: A partial imbued is refused
- **WHEN** admission is approved and an imbued's printed ability has no implementation
- **THEN** the builder refuses that imbued and the no-partial-cards test fails

### Requirement: Every Imbued-dependent library card is whole when supported
A library card that requires an imbued, a creed, a virtue, conviction or a
power, or whose text names imbued, conviction or monsters, SHALL be listed as
supported only when every printed clause works and a scenario test covers
it, including its negative space.

#### Scenario: Parked card built
- **WHEN** Blood Cult Awareness Network is supported and a ready imbued is in play
- **THEN** an action to put a vampire in play gets -1 stealth and costs 1 additional blood or life

#### Scenario: Requirement with no imbued in play
- **GIVEN** Angel of Berlin in hand and no ready imbued in play
- **WHEN** master-phase options are listed
- **THEN** Angel of Berlin is not offered

### Requirement: Existing-pool cards treat imbued as the rules say
Each existing-pool card the Imbued appendix or a ruling names SHALL resolve
against imbued as that source says.

#### Scenario: Illusions of the Kindred draws an imbued
- **WHEN** Illusions of the Kindred draws an imbued
- **THEN** no new combat begins and the imbued is removed from the game [LSJ 20060323]

#### Scenario: Pressing Flesh on an imbued
- **WHEN** Pressing Flesh returns a burned imbued
- **THEN** it is a zombie ally with no creed, virtues or conviction [LSJ 20100211]

### Requirement: Monster and mortal are queryable for every minion
Every minion in play SHALL be classifiable as monster or not: a vampire, or
an ally or retainer that is neither mortal nor animal, is a monster.

#### Scenario: Werewolf ally is a monster
- **WHEN** Break the Code asks whether a werewolf ally is a monster
- **THEN** the answer is yes

#### Scenario: Imbued is not a monster
- **GIVEN** a ready imbued with Discern ("+1 intercept. Only usable when a monster is acting.")
- **WHEN** another Methuselah's imbued is the acting minion
- **THEN** Discern's +1 intercept is not offered
