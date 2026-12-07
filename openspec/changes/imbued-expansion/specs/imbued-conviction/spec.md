# Spec Delta

## Purpose

Defines conviction, the imbued's resource: a library card type played onto
an imbued in the unlock phase and burned to pay conviction costs or for its
own printed effect.

## ADDED Requirements

### Requirement: Conviction is played in the unlock phase
During their unlock phase a Methuselah SHALL be able to play at most one
conviction card onto each imbued they control, from hand or from ash heap.
A card played from hand SHALL be replaced as normal; one taken from the ash
heap SHALL NOT draw a card.

#### Scenario: One per imbued per unlock phase
- **GIVEN** two ready imbued and three conviction cards in hand
- **WHEN** the unlock phase offers conviction plays
- **THEN** each imbued can receive one and no third play is offered

#### Scenario: Played from ash heap
- **GIVEN** Second Sight in its controller's ash heap
- **WHEN** it is played onto an imbued in the unlock phase
- **THEN** it moves onto the imbued and the hand size is unchanged

### Requirement: An imbued holds at most 5 conviction
Conviction gained above 5 by an imbued SHALL be burned instead.

#### Scenario: Sixth conviction burns
- **GIVEN** an imbued with 5 conviction
- **WHEN** an effect moves another conviction to it
- **THEN** the new conviction goes to the ash heap and the imbued still has 5

### Requirement: Conviction pays conviction costs
A cost printed as `[N CONVICTION]` SHALL be paid by burning N conviction
from the imbued named by the effect, and an effect whose conviction cost
cannot be paid MUST NOT be offered.

#### Scenario: Cannot afford
- **GIVEN** an imbued with 1 conviction and the power Champion (`[2 CONVICTION]`)
- **WHEN** a monster's action is directed at its controller
- **THEN** Champion's reaction is not offered

### Requirement: An imbued entering play with no conviction may gain one
When an imbued enters play with no conviction, its controller MAY move 1
conviction card to it from library, hand or ash heap, unless the imbued's
own text forbids it (Liz "Ticket312" Thornton). A library search SHALL
shuffle afterwards.

#### Scenario: Entering-play gain from library
- **WHEN** an imbued enters play with no conviction and the controller chooses library
- **THEN** the controller picks a conviction card from the library, it is moved to the imbued, and the library is shuffled

#### Scenario: Liz does not gain
- **WHEN** Liz "Ticket312" Thornton enters play
- **THEN** no entering-play conviction gain is offered

### Requirement: Conviction cards keep their own effects
A conviction card on an imbued SHALL offer its printed effect at its
printed timing, and using it SHALL burn it.

#### Scenario: Strike with Conviction as a bleed
- **GIVEN** an imbued with Strike with Conviction
- **WHEN** its controller announces the card's Ⓓ +1 bleed action and the action is blocked
- **THEN** Strike with Conviction is not burned [LSJ 20060421]
