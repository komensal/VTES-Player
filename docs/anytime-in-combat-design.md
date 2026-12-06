# Played at any time in combat (Apparition)

Ruling LSJ 20010315 (Apparition): "Can be played at any time in combat, even
if there is no damage to prevent yet."

- New `UsabilityRule` `anyCombatWindow` (spec.ts). A mode carrying it is
  offered, by the combat-card enumerator in compile.ts, in every window of
  `ANY_COMBAT_WINDOWS` to the seat being asked (`cf.awaiting === side`);
  in `combat.damageResolution` only to the minion whose damage is pending.
  It bypasses the per-window gates, which belong to effects naming a window.
- Used by Apparition only. Armor of Caine's Fury etc. keep `roundPrevent`
  before range (their own text says so).
- Tests: `tests/cards/library-verify-wave-151.test.ts`.
