# Two master phase actions, and hand size from victory points

## "Two master phase actions (instead of one)"

Anson (200107) and Nana Buruku (201035) while ready; Rumors of Gehenna for its
chosen Methuselahs. "Instead of one" means they do not stack.

- Static `twoMasterActionsWhileReady` on the vampire's self-entry.
- `VtesEngine.grantTwoMasterActions` runs from `settle()` whenever a master
  phase is on top, once per phase (`TurnFrame.twoMastersGranted`). So the
  out-of-turn debt still applies (0 + 1), and a vampire who becomes ready
  during the phase counts. Once given, leaving the ready region does not
  take the action back.

## The Bitter and Sweet Story (100163)

Hand size changes must move cards (p. 7). `syncVictoryHandSize()` in
`settle()` compares each seat's bonus (+2 per victory point) with
`GameState.victoryHandSize` and draws up or asks for a discard. It covers
points won or lost and the card entering or leaving play. An ousting removes
the controller's cards before the predator's point is awarded, so the
predator draws nothing for a Story the ousted player controlled
[ANK 20230527-2].
