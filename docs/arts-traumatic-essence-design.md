# Art's Traumatic Essence (100100)

Printed: "+1 stealth action. [aus] Ⓓ Lock an unlocked minion. [mel] Ⓓ As [aus]
above, and the target minion burns 1 blood or life. [MEL] Ⓓ Put this card on
a ready unlocked minion and lock them. The attached minion burns 1 blood or
life each time they announce an action or attempt to block. During their
master phase, they can lock and burn 1 pool to burn this card. A minion can
have only one Art's Traumatic Essence."

Rulings: group G00081 (ANK 20210124, LSJ 20070411, LSJ 20090514) — an action
whose target is locked at resolution fizzles (cost paid, successful, no
effect); group G00086 (LSJ 20011204-3, PIB 20130704) — multi-discipline.

## Built

- `lockVampire.fizzleIfLocked`: [aus] / [mel] modes do nothing (no lock, no
  burn) when the target is already locked at resolution. Jar the Soul does not
  set it: it targets a *ready* minion, locked or not.
- `putInPlayOnTarget.lockTarget` + `unlockedTargetsOnly`: [MEL] attaches and
  locks the target. `putsInPlayOnSuccess` returns `lockBearer`; the engine
  (`enterPermanentFromAction`) returns false (card burns as a normal action)
  when the bearer is locked/gone at resolution, otherwise locks them after the
  entry event.
- Statics `burnBloodOrLifeOnAction` / `burnBloodOrLifeOnBlockAttempt`, read in
  `notifyActionAnnounced` (all three announce sites) and `notifyBlockDeclared`
  (both block-declare sites) via `burnForAttachedToll`. A vampire burns blood;
  an ally loses life (emptied allies burn at the next settle); an empty minion
  burns nothing.
- `permanent.bearerMasterPhaseBurn`: ability `ability:<Name>:<id>:bearerBurn`,
  offered in the bearer's controller's own master phase when the bearer is
  ready and unlocked and the pool pays; locks the bearer, burns the pool, burns
  the card. `abilityAnySeat` because the bearer may be another Methuselah's.
