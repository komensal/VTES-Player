# Draba (3.578, krcg 100578) — built v0.16.68

Printed: "[chi] [ACTION] +1 stealth action. Ⓓ Put this card on a ready minion;
you still control this card. Burn this card to reduce the attached minion's
stealth to 0. [CHI] [REACTION] Reduce the acting minion's stealth to 0." Cost 1
blood. Rulings: G00103 ANK 20200607 (sequencing), G00104 LSJ 20020612 (any time
before resolution, no block attempt needed), G00162 LSJ 20021211 (legal at 0 or
negative stealth, leaving it unchanged) + RTR 20030519 (a -X modifier).

## Pieces
- New `CardSpec.cardType "actionOrReaction"` (`compileActionOrReaction`): a mode
  with `variant: "reaction"` is the reaction half. Reaction options carry
  `reaction=1` so the engine does NOT treat the play as an action (pays as a
  reaction, filed on resolution) — the same switch Consume the Dead uses.
  `isReactionCard` is set for the type.
- `setStealthZero.leaveNegative`: a negative total is not raised to 0.
- `putInPlayOnTarget.youControl`: the entry's controller is the player who
  played it (`PermanentEnteredPlay.controller = actingSeat`), p. 16.
- `PermanentStatics.burnToZeroStealth` (compiled in `addAttachedRiders`): the
  CONTROLLER may burn the card while the bearer's action is in
  announce/A/B/C and not in combat; stealth > 0 is cancelled by a
  `StealthModified` of minus the current total, stealth <= 0 is unchanged.
- Engine: `abilityOptionsFor` now also offers an attached card's abilities to
  the card's CONTROLLER when the bearer sits at another seat (previously only
  the bearer's seat saw them).

Tests: `tests/cards/library-verify-wave-446.test.ts` (15).
