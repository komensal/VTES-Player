# Eye of Hazimel — verification decisions

The equipment's static block already supplies +1 bleed, +1 strength,
superior Potence and Chimerstry, a 1-blood combat-card discount, the rush
and the unlock upkeep. The burn hook inflicts 5 environmental damage.

Owner decision (2026-12-13, replacing that of 2026-12-07): follow the
rulings. "Unpreventable" rules out damage PREVENTION only. Immunity means the
damage is not inflicted at all, even unpreventable and outside combat
(G00026: LSJ 20010627, LSJ 20010629, LSJ 20090304-1), and reduction works on
unpreventable damage too (LSJ 20100514). The burn hook is an ordinary
`applyEnvironmentalDamage` call; the `bypassLimits` option existed only for
the earlier decision and is gone.

Verification also pins the ordinary paths rather than changing them:

- a combat card's modified price is 1 blood lower, never below zero;
- the granted rush needs the Eye attached at resolution or fizzles
  [RTR 19960221];
- a ready bearer blocks control-change and equip-from-minion movement; a
  locked bearer permits it;
- the unlock choice burns exactly 1 pool or the equipment.
