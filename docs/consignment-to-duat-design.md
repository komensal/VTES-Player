# Consignment to Duat (100415) — rebuilt v0.13.66

Printed: "+1 stealth action. [ser] Ⓓ Steal 1 blood or life (becoming blood) from a
ready minion. [SER] Ⓓ Put this card on a ready minion. During the attached
minion's unlock phase, they burn 1 blood or life. If they cannot, they go to
torpor. Burn this card after this acting minion enters combat or leaves the
ready region. A minion can have only one Consignment to Duat."

- Basic: new primitive `actionStealBloodOrLife` (ready minion, any seat). The
  target loses 1 blood (an ally's life is its `blood`), the actor gains it.
  Empty vampire: legal, nothing moves [RTR 20010711]. An ally emptied burns
  inside the directed action, credited to it [ANK 20220507].
- Superior: `putInPlayOnTarget` with `directed`, `onePerBearer`, `linkActor`
  and three statics: `unlockBurnBloodElseTorpor` (engine unlock sweep),
  `burnWhenLinkedEntersCombat`, `burnWhenLinkedLeavesReady` (engine; keyed on
  the entry's `linkedMinion`, wherever the card sits).
- Reading chosen: "this acting minion" = the minion that played the card
  (`linkedMinion`), not the bearer. The bearer entering combat or leaving
  ready does NOT burn it. Tests: tests/cards/library-verify-wave-171.test.ts.
