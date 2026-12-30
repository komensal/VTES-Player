# Crypt clauses of wave 530 (TWDA archetype vampires)

Three small perm clauses (`compile.ts`, the `perm?.` blocks) and one static.

- `feedUnlockingSeat` (Owain Evans): an ability in `turn.unlock`, offered to his
  controller while he is ready, targeting vampires of the seat whose unlock
  phase it is. The latch is `entry.usedThisPhase`, so it follows the card when
  control changes [LSJ 20040127]. Other seats get the window only after the
  acting seat's mandatory effects [LSJ 20100723] (existing order).
- `unlockAfterOwnReferendumPass` (Xaviar ADV): `referendum.afterEffects`, when
  `callingMinion` is the bearer and he is locked.
- `beforeRangeStrength` (Xaviar base): `combat.beforeRange`, once each combat
  (`usedThisCombat`), added to `strengthBonus` for the rest of the combat.
- `silencesFoeRetainers` (Stanislava): at combat start the opposing minion's
  retainers are silenced with the Olid Loa mechanism (`silenceRetainersOf`),
  restored at combat end. `abilityOptionsFor` now skips silenced entries too
  (it did not, so Olid Loa left retainer abilities usable).
