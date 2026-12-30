# Redraw once each turn — Blackhorse Tanner

> "Sabbat. Black Hand: Once each turn, when you draw a card from your
> library, you may place that card on the bottom of your library and draw a
> new card."

"Once each turn" = once during each player's turn [ANK 20180719-4].

## Shape

- Static `redrawOncePerTurn` on the vampire's own entry. Read only while
  that vampire is ready; the once-a-turn latch is the entry's
  `usedThisTurn` (cleared at every `TurnBegan`). Only a REPLACEMENT uses
  it: keeping a card leaves the ability for a later draw that turn.
- Hook: `drawFromLibrary`, the one function every library draw passes
  through (replacement, extra, refill, store-or-library answer, press-step
  and infernal draws). It raises an engine-owned choice (`redraw`):
  keep, or bury the drawn card and draw again.
- **A multi-draw stops at the offer** — "when you draw a card" is asked
  before the next card is seen. What is still owed rides on the choice
  frame (`owed`, `resumeDrawUp`, the counted-draw continuation) and runs
  after the answer, so it survives save/load.
- The offer stays ON TOP: a choice raised by the drawing effect afterwards
  ("then discard") is slid underneath it.
- Direct loops that do not stop (press-step draw, infernal extra card) add
  their card to the pending offer.
- Hidden information: the drawn card ids in the frame and the answer in the
  command log are masked for other seats; the move is `CardBuried`, which
  is already masked.
- Not offered when the library is empty after the draw: burying would draw
  the same card back.
