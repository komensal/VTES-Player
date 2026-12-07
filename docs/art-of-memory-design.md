# The Art of Memory (100097) — design note

Printed: "Requires a Black Hand vampire. Only usable when the action is
announced. Remove this card from the game when it is played. If the action
is successful, move one card played by this vampire during this action from
your ash heap to your hand. Discard down to your hand size."

Rulings: LSJ 20031112 (applied after the action resolves, all combats
included), LSJ 20041115 (the action card itself may be retrieved), ANK
20190425 (as-announced modifiers go before other modifiers), ANK 20181208
(the action card is replaced before it is played).

The old spec gave +1 stealth (not printed) and nothing else.

## Build
- `CardSpec.removeFromGameWhenPlayed` → `handler.removeFromGameWhenPlayed` →
  `CardPlayFrame.removeAfterPlay` (the same path as a stored card that is
  removed from the game). Only a card that was filed is removed.
- Effect `retrievePlayedAfterResolution { ifSuccessful }`: registers on the
  action frame (`afterResolutionRetrieves`, sibling of
  `afterResolutionUnlocks`). `resolveAction` raises an OPTIONAL choice
  (key `retrievePlayed`) when the action succeeded; options = ash-heap cards
  this vampire played during the action. `ActionFrame.played` now records
  `cardId`; the action card counts when the playing vampire is the actor.
  Applying: `takeFromAshHeap`, then `discardDownToHandSize`.
- `usable: ["onlyAsAnnounced"]` gates the window.
- Tests: `tests/cards/library-verify-wave-209.test.ts`.
