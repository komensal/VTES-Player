# Shadow Court Satyr [101737]: a combat card lying on an ally

"When the Satyr enters play, you can put a combat card from your hand on
him. Once each combat, the Satyr can use the ability of that card as if
played from your hand. If the card requires a vampire (e.g., costs blood or
requires a Discipline), he can use it as a vampire with the basic level of 1
of the Discipline(s) (if any)."

## Pieces

"In the combat" includes the `torpor` window that follows it (Decapitate,
Amaranth), so the once-each-combat latch sits on his entry
(`usedInLastCombat`), not on the combat frame.

- **Putting it on:** the ordinary entry fill (`permanent.store.fillOnEntry`,
  from hand, one card, `cardTypes: ["combat"]`, optional). The hand is drawn
  back up. The card is stored, not in play (ANK 20190629).
- **`playableFrom.asVampire`:** a new kind of store play. Combat cards only,
  only while the holder is in the combat (LSJ 20060502), once each combat.
  The card **stays on the holder**: it goes through the ordinary play path and
  is moved back from the ash heap once filed. A card that moved somewhere else
  by its own text (attached, removed from the game) is not moved back
  (LSJ 20010716).
- **As a vampire:** while the card's options are listed, the holder is a vampire (independent) with the basic level of ONE of
  the card's printed Disciplines, or none (LSJ 20080717). Each use picks
  again (LSJ 20021210-2). The choice rides in the option (`borrow`). The
  blood cost is paid in life. A card that commits diablerie is not offered
  (RTR 19970630).
- **No cancel:** the card-play frame is marked `uncancelable`; the play
  context then shows no pending card, so no cancel card or ability sees it
  (LSJ 20010716, ANK 20221011). A cancel printed on the card itself
  (`payToCancel`, Target Vitals) is read from the frame and still works.
