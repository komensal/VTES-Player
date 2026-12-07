# Spec Delta

## Purpose

Defines imbued as a playable crypt card type: how they come into play, what
they are (mortal allies with life, a creed and virtues), how they leave the
ready region without burning, and how vampire-only rules treat them.
Source: VEKN "Appendix: Imbued Rules" (`docs/rules-reference/vekn/VTES-Imbued-rules.pdf`).

## ADDED Requirements

### Requirement: An imbued is a mortal ally, not a vampire
An imbued in play SHALL count as a mortal ally for every rule and card
effect, with 1 strength and 1 bleed by default. Vampire-only rules (hunt,
torpor, diablerie, blood, Disciplines, titles) MUST NOT apply to it.

#### Scenario: Imbued cannot hunt
- **GIVEN** a ready imbued with 1 life
- **WHEN** its controller's minion phase offers actions
- **THEN** no hunt option is offered for the imbued

#### Scenario: "Burn a vampire" effects do not reach an imbued
- **WHEN** an effect may target only vampires
- **THEN** no imbued is offered as its target

### Requirement: An imbued has life, creed and virtues
An imbued SHALL have life counters starting at its printed cost, one creed
(Avenger, Defender, Innocent, Judge, Martyr, Redeemer or Visionary) and
virtues at a single level. A requirement for a creed or virtue SHALL be met
only by an imbued that has it; a virtue MUST NOT satisfy a Discipline
requirement and a creed MUST NOT satisfy a clan requirement.

#### Scenario: Virtue requirement met
- **GIVEN** a ready imbued with the virtue Vengeance
- **WHEN** its controller holds Smite (requires Vengeance) in combat
- **THEN** Smite is offered for that imbued

#### Scenario: Visceratika is not Vision
- **GIVEN** a ready imbued with the virtue Vision (`viz`)
- **WHEN** its controller holds a card requiring Visceratika (`vis`)
- **THEN** that card is not offered for the imbued

### Requirement: Imbued are influenced like vampires, with cost as capacity
An imbued SHALL be drawn from the crypt and influenced in the uncontrolled
region with transfers; it SHALL move into play when its counters reach its
cost, with life equal to its cost. An effect that only checks capacity SHALL
read an imbued's cost as its capacity.

#### Scenario: Influencing out an imbued
- **GIVEN** an imbued with cost 4 in the uncontrolled region with 3 counters
- **WHEN** its controller spends 1 transfer on it and moves it into play
- **THEN** it enters the ready region with 4 life and its counters leave the uncontrolled region

#### Scenario: Capacity comparison reads cost
- **WHEN** an effect compares the capacity of a crypt card that is an imbued with cost 6
- **THEN** the comparison uses 6

### Requirement: Effects on crypt cards match their parameters
When the acting Methuselah can see a crypt card (in play, in any
uncontrolled region of theirs, in an ash heap, or while searching), the card
SHALL have to match the effect's parameters. A card reached blind (unseen
crypt or another Methuselah's uncontrolled region) SHALL be worked with as
found.

#### Scenario: Seen imbued is not a vampire
- **GIVEN** an imbued in its controller's uncontrolled region
- **WHEN** that controller plays Dreams of the Sphinx to move blood to a vampire in their uncontrolled region
- **THEN** the imbued is not a legal recipient [LSJ 20070516]

#### Scenario: Blind target works with what is found
- **WHEN** Brainwash targets an unknown card in a prey's uncontrolled region and it is an imbued
- **THEN** the effect resolves on that imbued

### Requirement: An imbued at 0 life is incapacitated, not burned
An imbued with no life SHALL move to the incapacitated region (controlled,
not ready) with its cards. A "burn ally" effect SHALL still burn it. An
effect not usable by an ally being burned SHALL NOT be usable by an imbued
being incapacitated.

#### Scenario: Damage to zero
- **GIVEN** a ready imbued with 2 life in combat
- **WHEN** it takes 2 unprevented damage
- **THEN** it moves to the incapacitated region and is not in the ash heap

#### Scenario: Burn effect still burns
- **WHEN** an effect burns an ally that is an imbued with life remaining
- **THEN** the imbued goes to its owner's ash heap

### Requirement: Any minion may burn an incapacitated imbued
Any minion SHALL be able to take a Ⓓ action to burn an incapacitated imbued
and take its equipment. If that action is successful, each ready imbued MAY
burn 1 conviction to inflict 1 unpreventable damage on the acting minion.
No action that enters combat SHALL target an incapacitated imbued.

#### Scenario: Burn action succeeds
- **GIVEN** an opponent's incapacitated imbued carrying a weapon
- **WHEN** a vampire's burn action against it succeeds
- **THEN** the imbued is burned, the vampire gains the weapon, and each ready imbued is offered the 1-conviction retaliation

#### Scenario: No combat with incapacitated imbued
- **WHEN** a minion's controller looks for an action to enter combat
- **THEN** no incapacitated imbued is offered as a target

### Requirement: An imbued recovers by burning 3 conviction
During its controller's unlock phase an incapacitated imbued SHALL be able
to burn 3 conviction to move to the ready region and gain 1 life (not above
its starting life). Leaving the incapacitated region by any other effect
SHALL also gain 1 life.

#### Scenario: Recovery in the unlock phase
- **GIVEN** an incapacitated imbued with 3 conviction
- **WHEN** its controller's unlock phase offers recovery and it is chosen
- **THEN** 3 conviction are burned and the imbued is ready with 1 life

#### Scenario: Bond does not add a second life
- **WHEN** Bond moves an incapacitated imbued to the ready region
- **THEN** the imbued gains exactly 1 life [LSJ 20091118]
