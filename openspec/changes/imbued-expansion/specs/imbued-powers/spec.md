# Spec Delta

## Purpose

Defines the power card type: minion cards only imbued can play, gained by
action and placed on the imbued, with always-on effects and effects used by
locking the power.

## ADDED Requirements

### Requirement: A power is gained by a +1 stealth action
An imbued that meets a power's requirement SHALL be able to put it on
itself as a +1 stealth action, and SHALL unlock if that action succeeds.
Only an imbued SHALL play a power.

#### Scenario: Gaining a power
- **GIVEN** a ready imbued with Innocence and Hide in hand
- **WHEN** it takes the action to gain Hide and the action succeeds
- **THEN** Hide is on the imbued and the imbued is unlocked

#### Scenario: Vampires cannot play powers
- **WHEN** a vampire's controller holds a power card
- **THEN** no option plays it for that vampire

### Requirement: An imbued has at most one copy of each power
An imbued SHALL NOT gain a power it already has.

#### Scenario: Second copy refused
- **GIVEN** an imbued with Discern
- **WHEN** its controller holds another Discern
- **THEN** no action to gain it is offered for that imbued

### Requirement: Power effects with a type icon are used by locking the power
A power effect marked with a card-type icon SHALL be used by locking the
power card and paying its cost, in the window that card type would use,
under the normal rules for that window. Using a reaction effect SHALL NOT
count as playing a reaction card. Always-on effects SHALL stay on while the
power is locked.

#### Scenario: Reaction effect needs a ready unlocked imbued
- **GIVEN** a locked imbued with Discern
- **WHEN** a monster is acting
- **THEN** Discern's +1 intercept is not offered [LSJ 20070403]

#### Scenario: Wake effect enables a power reaction
- **GIVEN** a locked imbued with Discern that has used On the Qui Vive
- **WHEN** a monster is acting
- **THEN** Discern's +1 intercept is offered

#### Scenario: Locked power still always on
- **GIVEN** an imbued with Rejuvenate whose power card is locked and who is below starting life
- **WHEN** its controller's unlock phase begins
- **THEN** the imbued gains 1 life

### Requirement: Edge Explosion lifts one power requirement
While Edge Explosion is in play, each imbued SHALL be able to have and use
one power card whose requirements it does not meet.

#### Scenario: One unmet power
- **GIVEN** Edge Explosion in play and an imbued without Redemption
- **WHEN** its controller holds Shame and Respire (both require Redemption)
- **THEN** the imbued can gain one of them and, after that, not the other
