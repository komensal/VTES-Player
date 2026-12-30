# Gift of Bellona (100825)

"[aus] If this action is blocked, your hand size is one card larger during the
resulting combat. [val] Only usable when an action to equip with a weapon is
successful. Unlock this acting vampire. [VAL] Only usable when an action to
equip with a weapon from your hand is blocked. Before combat begins, equip this
vampire with the weapon instead of placing it in your ash heap (pay cost as
normal). During the first round of this combat, that weapon cannot be used."

## 1. [aus]
The existing `combatHandBonus` on the action frame, with `onlyIfBlocked`, so a
rush's own combat gets nothing.

## 2. [val]
`applySuccessEffects` compares the actor's weapons before and after a successful
equip action (card from hand, equip from a minion, granted library equip) and
sets `equippedWeapon`. A weapon among other equipment counts [ANK 20170326].
The mode is an after-resolution mode with `afterWeaponEquip`.

## 3. [VAL]
`equipBlockWindow`: right after the blocker is locked and before anything else
the block does, only for a weapon card played from hand whose cost can be paid.
The price is computed outside an action (G00131: reductions that speak of an
equip action do not apply). The card is then on the minion, so the action never
files it in the ash heap and a continued action does not equip it twice.
`MinionState.barredWeapon` makes `cannotUseEquipmentEntry` refuse that one
weapon; it is lifted at the round boundary (handing back the per-combat
maneuver/press credits left out when the combat was built), at combat end and
at action end.

## 4. Dagger
Its second-copy clause already existed for an equip action (and so covers [VAL],
which happens inside one). An equip from hand outside its own action now asks
too [LSJ 20100421].
