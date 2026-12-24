# Death Pact (100509) — an action that becomes a wraith retainer

"This card is an action card that becomes a retainer card. +1 stealth action.
[nec] Ⓓ Put this card on a ready vampire. If that vampire is burned, put this
card on the vampire who brought this card into play. This card then
represents a wraith retainer with 2 life. Once each combat, the vampire with
this retainer may treat one aggravated damage inflicted on him or her as
normal. [NEC] As above, but the retainer has 3 life." No rulings.

## Build
- `attachSelf.asRetainer {life, tags}`: the entry gets the `retainer` tag (+
  `wraith`), `life` N on `PermanentEnteredPlay`, and
  `statics.retainerStartingLife`. Every retainer read (damage, burning, Mask
  Empathy) then sees it; no retainer-specific code was added.
- Bearer: `target: "anyMinion"` + `targetFilter {kind: "vampire"}` (ready by
  default), any Methuselah's; the player who played it still controls it (p. 16).
- Bringer: `chooseActor` writes the acting vampire to `entry.chosen`.
  `statics.movesToBringerWhenBearerBurns` wraps `onBearerBurned`
  (compile.ts, `addCombatAttachBehaviour`): the card leaves the ash heap and
  is put on the bringer with `retainerStartingLife` again. A bringer already
  gone, or the bearer itself, leaves the card burned.
- `statics.oneAggravatedAsNormalPerCombat`: in `applyResolvedDamage`, one
  POINT of an aggravated packet is applied as normal damage (mended with
  blood), the rest stays aggravated; latched in `cf.usedThisCombat`.
  Taken automatically: it is never worse for the victim than the
  aggravated point (a normal point is mended or wounds; aggravated wounds).

## Judgement calls (no ruling exists)
- "may treat" is applied automatically, not offered as a choice.
- Wraith retainer life is not reduced by the "once each combat" use.
