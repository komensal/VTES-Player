# Chill of Oblivion (100341)

- Target: any ready vampire in play, chosen at announcement [LSJ 20040126, p. 25]. Spec: `putInPlayOnTarget` `target: "anyMinion"`, `onePerBearer`, new `directedIfOther` (sets `targetMinion` only when the vampire belongs to another seat, so the engine's existing rule directs the action at them).
- Burn in combat: static `burnInCombatForNormal`; `useAbility act=chill` in any window of a combat in which the bearer is a combatant burns the card and calls `ops.treatMinionAggravatedAsNormalInCombat` (the existing `aggravatedAsNormalCombat` list, until the combat ends).
- Superior: `actionUnlockSelf nextDiscard` — the acting vampire, independent of the card [LSJ 20060621].
