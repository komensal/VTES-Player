# Blocked leave-torpor window (Blood Brother Ambush, ruling 7162)

Ruling 7162 [RTR 20010711]: Blood Brother Ambush "can be used by a Brujah
Antitribu taking an action while in torpor. If this happens, the blocker
loses the opportunity to commit diablerie."

A blocked leave-torpor action has no combat (p. 24), so the ordinary
`combat.beforeRange` window never opens and Ambush was never offered.

## Mechanism

- New window id `action.blockedTorpor`, new frame `torporBlockWindow`
  (state.ts), pushed by the block-success path in `engine.ts` when
  `torporBlockWindowOptions` finds at least one playable card.
- Only handlers flagged `ambushesBlockedTorpor` (compiled from a
  `cancelBlockCombat` effect with `outcome: "ambush"`) are enumerated.
  The card's `options` checks clan (`meetsRequirements`) and blood cost on
  the torpid actor.
- Pass: pop, then push the usual `diablerieOffer`.
- Play: the ally is put in play and `queueCombat(ally, blocker)` runs; once
  `queuedCombats` is non-empty the window pops without a diablerie offer.
  The action step is still "blocked", so the queued combat runs and the
  leave-torpor then fails as before.
- With no Ambush in hand the window never opens (zero behaviour change).

Tests: `tests/cards/library-verify-wave-174.test.ts`.
