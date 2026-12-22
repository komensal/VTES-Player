# Nergal (G5) — once-each-turn cost reduction

Printed: "Once each turn, Nergal can reduce the cost of a card he plays by 1
blood." Rulings: LSJ 20091021-2 (x4), ANK 20180719-4 ("once each turn" =
once during each player's turn).

## Model

`PlayCostMod.onceEachTurn` on the vampire's own entry (`statics.playCostMod`,
`minions: "bearer"`, `onlyBloodCost`). `activePlayCostMods` skips it while the
entry's `usedThisTurn` is set; `consumeOncePlayCostMods` — the ONE place every
payment passes through — sets `usedThisTurn` when the payer carries such a mod
that applies to the card. `TurnBegan` clears `usedThisTurn` on every minion's
attachments for every seat, which is "each player's turn".

## Rulings

- Only payable with it → the discount is read at enumeration and payment, so the
  card is offered and the payment uses it (LSJ 20091021-2 a).
- Unpayable even with it → never offered, so never "used" (c).
- Cancelled as played / blocked action: an action's cost is paid at resolution
  on success (p. 27), a cancelled card never reaches payment, so nothing is
  spent (d).
- Lost blood mid-action and may CHOOSE (b): the discount is applied
  automatically. Using it is never worse than keeping it (it saves exactly 1
  blood whichever card it is spent on), so the elective choice is not
  modelled — recorded in the batch log.
