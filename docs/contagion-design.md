# Contagion (100418) — a vampire that drains the table and corrupts what it fights

Printed: "+1 stealth action. Requires an infernal vampire. Unique. [dai] Put this
card on this vampire. During each other Methuselah's unlock phase, they burn 1
pool if this vampire is ready. [DAI] As [dai] above, and once each combat, this
vampire can strike: put 1 corruption counter on the opposing minion; if the
number of your corruption counters on the minion equals or exceeds their
capacity or cost, you can burn those counters to steal the opposing minion
after the resolution of this strike (ending combat)."

Rulings: [ANK 20200909] [LSJ 20040130] — stealing is part of the strike
resolution; it does not happen if the strike is not selected and it can be
dodged.

## 1. Shape
Card-level `requiresInfernal`; two `attachSelf` modes ([dai], [DAI]) tagged
`Contagion`. The old handler printed only the +1 stealth.

## 2. Unlock-phase pool burn
New static `othersUnlockBurnPool: N`, read in the unlock sweep next to
`onAnyUnlock` (`engine.ts`, "During each other Methuselah's unlock phase"):
for every entry carrying it, whose CARD controller is not the unlocking seat and
whose bearer is READY (ready region — locked counts, torpor does not), the
unlocking seat burns N pool (`PoolBurned`, capped at the pool it has).

## 3. The corruption strike
New static `corruptionStrike` on the attached card, new `StrikeKind` `"corrupt"`.
The `combat.chooseStrike` enumerator offers `strike:corrupt:<cardId>` for each
such card on the striker, unless `handStrikesOnly` or the card is in
`cf.usedThisCombat` (the latch is written when the strike is TAKEN — "once each
combat"). The strike is `{ damage: 0, corruptFrom: cardId }`; it resolves after
the dodge check (so a dodge cancels both halves) in the non-damage strike family
beside `stealEquipment`: +1 corruption counter for the card's controller, then,
if their counters on the minion >= capacity (vampire) or pool cost (ally), the
counters are burned, control changes and `combatEndsAfterDamage` ends the combat
after the round's damage — the same end Autonomic Mastery [DOM] uses.

## 4. Deviation (intentional)
"You CAN burn those counters to steal" is optional. The steal is automatic: a
Methuselah who has corrupted the minion this far never has a reason to refuse
(the minion is the opposing combatant, so it is not their own). No choice
frame is raised.

Tests: `tests/cards/library-verify-wave-413.test.ts`.
