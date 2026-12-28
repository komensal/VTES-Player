# Action-scoped riders — design (High Aye, High Orun, Hidden Lurker, Haunt, Hidden Pathways)

- **Hand size for one action** (High Orun): `addHandSizeBonus` scope
  `"action"` puts the grant on the `ActionFrame`; `handSizeOf` reads it and
  `finishAction` (every way out of an action) discards down.
- **This Laibon only**: `playCostMod` with `self: true` stamps the playing
  minion's id on the frame modifier.
- **Discard after success** (High Aye): `ActionFrame.discardOnSuccess`; asked
  in `finishAction`, so after every combat [LSJ 20060426]. Cards are
  discarded without replacement and drawn together at the end ("draw
  afterward").
- **Hidden Lurker**: a follow-up combat (the Fast Reaction queue) with the
  lurker as the acting side and riders `opposingCannotStrikeFirstRound`,
  `actingPress`. The acting side is the one open point (same as Follow the
  Alpha; see the change's `hard-cases.md`).
- **Haunt**: seat card tagged `onCard:<location>`; the burn-to-fail option is
  the `haunt` handler (Ensconced's gates, no combat). [NEC] is
  `actionOnPermanent` with `notRequiringClan`.
- **Hidden Pathways**: static `preyDirectedStealth`, read in `currentStealth`
  for the controller's non-bleed actions directed at their prey.
