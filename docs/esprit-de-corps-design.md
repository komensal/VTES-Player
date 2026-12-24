# Esprit de Corps (100663) — design note (v0.16.90, wave 469)

Printed: "+1 stealth action. Unique. [pot][pre] Put this card in play and unlock
this vampire. Minions you control get +1 strength. Burn this card during your
unlock phase. [POT][PRE] As above, and you can burn this card to cancel an
action card requiring [dem], [dom] or [pre] that would target you (or a card
you control) as it is played."

- Spec: both Disciplines required (`{ all: [pot, pre] }`, Blissful Agony
  precedent), `putInPlayOnSuccess` + `actionUnlockSelf now`; the superior mode
  adds the `superior` tag. `permanent.aura` (scope controller, strength 1).
- Engine gap fixed: a seat-level `putInPlayOnSuccess` card never carried its
  spec aura onto the entry (`ActionAttachEntry.aura`, written in
  `enterPermanentFromAction`).
- Handler `espritDeCorps`: unlock-phase burn (controller's own phase); superior
  `card.asPlayed` cancel (`abilityInAsPlayed`) for an ACTION card whose played
  mode requires dem/dom/pre and that targets the controller, a minion they
  control, or a card they control; a bleed (no target param) targets the
  actor's prey. `cancelPendingCard(true)`: an action's cost is paid after the
  window and the minion may try again [G00061].
