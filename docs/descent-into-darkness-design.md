# Descent into Darkness (100528)

"+1 stealth action. [obt] Put this card on this vampire, then put this vampire
and any other cards and counters on them out of play (breaking any temporary
control effects; this card remains in play). During your influence phase, this
vampire can gain 2 blood and you can choose to burn this card to return the
vampire to play (in the same region as they were before), locked. [OBT] As
above, but the vampire is unlocked as they return to play."
Rulings: LSJ 20040526, LSJ 20040616, LSJ 20060124, LSJ 20060908, RTR 20000501,
TOM 19960211, LSJ 20010809-2/-3, LSJ 20080816.

## Build
- The spec lands the card on the acting minion (`attachSelf`), then
  `actionDescend { unlock }` runs in `resolveCardAction` (after the card is on
  the bearer, before the action frame ends). Success only: a blocked action
  burns the card like any action card.
- `ops.descendMinion` emits `MinionDescended`: the minion is taken out of its
  seat whole (blood, counters, every attached card) and held on the card as
  `PermanentInPlay.descended`; the card becomes a SEAT permanent of the
  minion's PERMANENT controller (`controlRevertsTo ?? controller`), the loan
  fields cleared [LSJ 20040526, RTR 20000501]. "Out of play" is literal, as for
  a contested card: no read, hook or enumerator can see the minion, so
  nothing needed to learn a new flag; its attached cards stop being in play
  too, so a unique card on it contests nothing [LSJ 20080816] until it returns
  (the global `settleContests` scan then re-contests it).
- The influence-phase half is the `descentIntoDarkness` handler: in its
  controller's influence phase (`onInfluencePhase`) two optional choices, the
  gain (+2 blood, up to capacity, via `DescendedBloodGained`) asked first and
  the return second. The return emits `MinionReturnedFromDescent`
  (ready region, locked or unlocked, every card on it unlocked
  [LSJ 20060908]) and burns the card to its owner's ash heap.
- An ally never comes back [LSJ 20060124]: no questions are raised for a held
  ally.
- Burning the card by any other effect while it holds a vampire returns the
  vampire (locked) and burns it too ("if it leaves play, the card on it is
  burned", the `stored` precedent).

## Judgement calls
- "can gain 2 blood" is an optional question each influence phase; the blood
  comes from the bank and never passes capacity (p. 21).
- The card is offered only with [obt]; the printed "+1 stealth action" with no
  discipline would do nothing, and its sibling Daemonic Possession is the same.
- "The same region as before": an acting vampire is always ready, so the
  return is always to the ready region.
