# The actor cancels the block combat; a toll that spares its own action

## Stone Travel [MYT]

"This vampire can choose to cancel the resulting combat if this action is
blocked." The card is played before the block is settled, the choice comes
after. So the effect (`mayCancelResultingCombat`) only marks the action
frame (`mayCancelBlockCombat`). When a combat starts from the block, the
engine raises a yes/no choice for the actor on top of the combat frame;
yes is `cancelCombat("actionBlocked")` — the action stays blocked and the
blocker stays locked.

Limit: cards that react to a minion entering combat have already fired when
the choice is asked.

## Black Annis

"Other non-hunt actions cost her an additional blood." This is `actionToll`
(Enrage superior) with `exemptOwnGrant`: the toll is skipped for the action
granted by the card that carries the toll — her own rush. A rush from any
other card pays it. The rush itself is `rushGrant` with the new target scope
`predatorOrPrey`.
