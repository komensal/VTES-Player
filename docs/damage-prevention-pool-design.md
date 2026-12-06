# Damage-prevention pools (Kevlar Vest)

Card: "Once each combat, the bearer can prevent 2 damage from gun strikes or
1 damage from any other source."

Rulings: LSJ 20081210 (two separated gun strikes of 1 damage each can both
be prevented); RTR 20041202 (fewer points than the effect → prevents all of
them); ANK 20200318 / LSJ 20001114 (unused points carry over when the card
says "can/may prevent" — Kevlar does). Rules-judge verdict (v0.13.28):

- The first use picks a branch (the printed "or").
- Gun branch: a pool of 2 points, GUN strikes only, lasting the whole combat
  (across rounds). Each use prevents min(points left, damage) and is a fresh
  optional offer. The vest is "used" only once the pool is empty.
- Other branch: 1 point, spent whole; nothing is left for a later gun strike.
- Not settled by any source (conservative reading taken): gun points are not
  usable against non-gun damage.

Engine: `CombatFrame.gunPreventionLeft[cardId]` holds the remaining points;
`preventDamageAbility(..., poolLeft)` records them. Offer:
`addLocationAbilities` (compile.ts, `vest`).
