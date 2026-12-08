# Eye of Hazimel — verification decisions

The equipment's static block already supplies +1 bleed, +1 strength,
superior Potence and Chimerstry, a 1-blood combat-card discount, the rush
and the unlock upkeep. The burn hook inflicts 5 environmental damage.

Owner decision (2026-12-07): "unpreventable" here bypasses damage reduction
and immunity too; the bearer always takes all 5. The burn hook therefore
passes `bypassLimits` to `applyEnvironmentalDamage`, skipping the static
limit/reduction/cap layer and Bloodform's prevention shield. This is an
Eye-specific call to the shared helper, not a global reinterpretation of
"immune" (compare Mictlantecuhtli's weapon immunity).

Verification also pins the ordinary paths rather than changing them:

- a combat card's modified price is 1 blood lower, never below zero;
- the granted rush needs the Eye attached at resolution or fizzles
  [RTR 19960221];
- a ready bearer blocks control-change and equip-from-minion movement; a
  locked bearer permits it;
- the unlock choice burns exactly 1 pool or the equipment.
