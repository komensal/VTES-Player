# Replacing a card with itself (Steely Tenacity, Roll)

"If you would replace this card, instead you can take this card from your
ash heap." Wave 259.

- Spec: `redrawFromAsh: true` plus the card's own `delayedReplace`.
  `queueSelfRedraw` files the offer on the frame that holds the delayed draw:
  the action for `afterAction` (Steely Tenacity), the combat for
  `afterCombat` (Roll). No new hold is created, the offer only swaps one.
- When the draw comes due, `offerSelfRedraw` asks `selfRedraw` take / draw.
  "Draw" is the ordinary replacement, so a counter sink (Visit from the
  Capuchin) answers it; "take" never touches the sink [ANK 20200905].
- Not offered when the card is gone from the ash heap [RBK
  targeting-of-cards] or was cancelled (`resolve` never runs) [LSJ 20080630].
- A minion-phase delay (The Meddling of Semsith) holds the whole offer on
  `seat.heldSelfRedraws` until the delay lifts [LSJ 20100527].
- With no action to wait for, the card is replaced at once, before it is in
  the ash heap, so there is no offer.

## "After this action" means after the after-resolution window

All `ActionFrame.drawAfter` draws now happen in `finishAction`
(`drawAfterAction`), not inside `resolveActionInner` [LSJ 20101021].

## Related changes in the same wave

- `endAction.cancelsAction` (Tangle Atropos' Hand, The Kiss of Ra): a
  cancelled action drops `afterResolutionDamage` [ANK 20220401].
- Blood steals by simultaneous strikes: amounts read first, then all losses,
  then all gains [ANK 20200123] [LSJ 20041027].
