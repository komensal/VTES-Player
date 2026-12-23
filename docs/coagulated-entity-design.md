# Coagulated Entity (100369) — design

Printed: "Choose X other ready Blood Brothers you control who belong to the
same circle as this acting vampire. [san] Ⓓ Enter combat with a ready minion
controlled by another Methuselah. +X strength and +X capacity during this
action (if successful). Before the combat begins, each chosen vampire must
move 1 blood to the acting vampire or this action is canceled. [SAN] As
above, and this vampire may prevent up to X damage during that combat."

- New effect `circleTribute` beside `actionEnterCombat {othersOnly}`.
- X is picked before announcement with the optional `prePlayPicks` picker
  (candidates = `circleBrothers`: other ready Blood Brothers of the actor's
  controller with the same `vampireCircle`; no printed circle = circle of
  one, G00003 LSJ 20020609). Re-validated at announcement.
- Riders: strength X and (superior) `prevent` X, a new `RushRiders.prevent`
  filling the combat-long `preventCredits.acting` pool.
- `queueSuccessfulRushCombat`: if any chosen vampire has left play or has no
  blood, the action is canceled (nobody pays, no combat, no bonus). Else
  `MinionState.actionCapacityBonus = X` first (so the blood fits), then each
  chosen burns 1 and the actor gains 1. The bonus is read by `capacityOf`
  and cleared where the action ends (blood above capacity then drains, p. 6).
- Reading chosen: "(if this action is successful)" = the combat is entered;
  a canceled or blocked action gives neither strength nor capacity.
