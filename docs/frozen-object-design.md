# Frozen Object (100795) — design note (v0.17.20, wave 495)

Printed: "+1 stealth action. A Methuselah can have only one Frozen Object.
[ser] Ⓓ Look at a Methuselah's hand and discard all equipment cards from it.
[tem] Put this card on this vampire. If this vampire blocks a directed action,
you can burn this card to inflict 2 unpreventable environmental damage on the
acting minion before block resolution. [TEM] Put this card in play. You can
burn this card after a minion successfully bleeds you to inflict 2
unpreventable environmental damage on them."

The old spec gave both modes `prevent 2` + `putInPlayOnSelf` and carried
nothing printed. Now three modes, all `actionStealth 1`, `onePerMethuselah`:

- [ser] basic: `actionCullHand { equipment: true }` — the Cull the Herd
  machinery (seat target fixed at announcement, `CardsRevealed` to the actor),
  discarding equipment and gaining NO blood (Cull's payout is its own text).
- [tem] basic (`variant: "tem"`): `putInPlayOnSelf`.
- [TEM] superior: `putInPlayOnSuccess`.
- `putsInPlayOnSuccess` now honours `params.variant` when a level has several
  modes: before, the first basic mode ([ser]) was picked and the card burned
  instead of staying in play.
- New top-level spec field `burnForActorDamage { amount }` compiled by
  `addBurnForActorDamage`. One clause, two sentences, told apart by where the
  entry sits:
  - attached to a vampire: `useAbility` `burnBlock` while THAT vampire's block
    attempt on a directed action is open and `beforeBlockResolution` is still
    possible (the Wamukota gates); controller = the card's controller.
  - at the seat: `burnBleed` in `action.afterResolution` after a bleed aimed at
    the controller that succeeded for 1 or more (p. 21).
  Both burn the card and call `applyEnvironmentalDamage` (source null, so no
  prevention) on the acting minion.
- G00116 (RBK resolve-the-action): if that damage leaves the acting minion out
  of the ready region (burned, or torpor pending), the ability calls
  `endAction()`: the attempt is cancelled and the blocker is NOT locked. A
  vampire who mends the damage stays ready and the block goes ahead.
- Known edge: a Minor Boon-style prevention of the pending torpor after the
  action was ended is not modelled (the action has already ended).
