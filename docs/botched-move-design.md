# Botched Move (100241)

Wave 215, v0.14.20. Verification batch of `weryfikacja-zasad-i-kart`.

Printed: "Only usable as the opposing minion plays a card that requires a
Discipline. The opposing minion's controller reveals the top two cards of his
or her library (before drawing to replace). If another copy of the same combat
card is revealed, the played card is canceled (cost is still paid), the
opposing minion takes 1 unpreventable damage, and all revealed copies are
burned. A minion may play only one Botched Move each combat."

The old spec was a 2-point prevent — wrong. It is now `cancelCombatCard`
with two new fields: `needsDiscipline` (matched on the new
`CardPlayFrame.requiresDiscipline`) and `revealCopy {count, damage}`.
`combatLimit: "combat"` is the per-minion once-per-combat clause.

* **Reveal before the replacement draw.** The replacement normally draws at
  play time, before the as-played window. When the played card is a combat
  card requiring a Discipline and the opposing controller holds a card with
  `revealsOpposingReplacement` (Botched Move), the draw is held
  (`HeldReplacement.asPlayedReveal`) and made when the window closes —
  `resolveCardPlay` (resolved) or the cancel path (cancelled).
* **Only a copy cancels.** No copy among the top two: the cards stay, the
  card resolves, Botched Move is spent.
* **Damage** is environmental, via `applyEnvironmentalDamage` [RTR 19970630],
  like Bear-Baiting. Open question (Eye of Hazimel entry): damage reduction.
* **Dark Influences** does not answer it [LSJ 20081120-2]: `shieldExempt`.
* Any combat window, end of round included [LSJ 20070214]: the as-played
  window is shared.
