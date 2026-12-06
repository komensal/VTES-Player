# Bestial Vengeance (100153)

Decided hard case (OpenSpec `weryfikacja-zasad-i-kart`, 3.153). The spec was a
bare `maneuver`: no retainer choice, no damage, no frenzy immunity, no
before-range gate, no per-vampire limit.

Printed text: *"Requires a Laibon. [ani] Only usable before range is
determined. Choose a retainer on this Laibon. This combat, this Laibon is
immune to frenzy cards and the opposing minion takes 1 damage during strike
resolution if the retainer is ready. A vampire can play only one Bestial
Vengeance each combat. [ANI] As above, but for 2 damage."* Rulings: damage is
environmental (RTR 19970630); inflicted whether or not the opposing strike
burns the retainer (LSJ 20090616); effective at long range (LSJ 20090610).

## Build

- Mode gates: `onlyBeforeRange`, new `oncePerCombatByVampire` (name-keyed per
  vampire over `playedHistory`, any mode — unlike `…ByVampireAtSuperior`).
- New effect `retainerEnvironmentalDamage{damage}`: one option per retainer on
  the player's vampire (`retainer` param); no retainer → not offered.
  Arms `CombatFrame.retainerBlows`; `frenzyShield` (existing) gives the
  immunity.
- Each normal strike resolution, beside the retainer loop in the engine: if
  the chosen retainer is still on the Laibon and not silenced, push an
  environmental (`source: null`, `fromRetainer`) packet on the opposing
  minion. Any range; checked before damage resolves, so a retainer burned by
  the foe's strike still delivers its blow.
- "Ready" is read as "still attached and not silenced" — retainers have no
  lock state. Per-round repetition follows the retainer sentence
  ("each round during normal strike resolution", p. 31).

Untested: long range (ruling LSJ 20090610) and the burned-by-the-strike case
(LSJ 20090616); both follow from the engine placement but have no scenario.
