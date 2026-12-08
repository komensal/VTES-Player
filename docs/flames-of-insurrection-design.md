# Flames of Insurrection — combat-leave grant

## Printed clauses

Flames of Insurrection (100740) is a unique master requiring a ready Anarch.
When a minion opposing an Anarch in combat leaves the ready region, that
Anarch's controller may move a counter from the bank to one of their
uncontrolled vampires. Any vampire may call a +1 stealth political action
whose referendum burns the card.

## Implementation

The existing `vulnerableTo: { via: "politicalAction", stealth: 1 }`
primitive handles the removal clause. A spec-plus-bespoke handler handles
the trigger through `onCombatLeave`, whose `other` id is the opposing
combatant even when both combatants leave ready in the same damage step.
The handler checks that `other` is an Anarch and raises an optional choice
for **that Anarch's controller**, not necessarily the controller of Flames.

The choice enumerates only vampires in the deciding seat's uncontrolled
region. Its answer emits `UncontrolledBloodAdded` for one counter; the bank
is inexhaustible and no pool moves. No target means no empty prompt.

[ANK 20180627-2] requires both controllers to benefit when two Anarchs in
combat both go to torpor. The test uses an actual combat with simultaneous
hand-strike damage, rather than calling the handler directly, and answers
both choices.
