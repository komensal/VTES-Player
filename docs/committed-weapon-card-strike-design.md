# Card strikes with a weapon committed by its maneuver

Verify wave 164 (v0.13.59). Rulings: ANK 20180704, LSJ 20050304 — a minion who
maneuvers with a weapon (Blade of Bellona) may still use Blessed Blade (or
Anticipation) to strike with THAT weapon as the initial strike.

**Bug.** `combatDecision` / `chooseStrike` offered card strikes only on the
uncommitted branch, so a weapon maneuver (which commits the weapon's strike,
`.44` ruling) hid every `play:` option, including the card that strikes WITH the
committed weapon.

**Fix.** On the committed branch, keep only `playCard` options whose
`params.weapon` is the committed card. A different weapon, and the hand strike,
stay barred.

**Blessed Blade cancel.** The reflex variant prints no "cost is not paid", so it
sets `costIsStillPaid` (RBK cancel-a-card, ANK 20260216). The other
`cancelCombatCard` specs default to refunding — a sweep is queued in
`hard-cases.md`.
