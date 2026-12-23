# Carrion Coffin (100300) — end-of-turn unlock for blood

Printed: "[pro] Put this card on the acting vampire. The vampire with this card
may burn 1 blood to unlock at the end of any Methuselah's turn. Any vampire can
burn this card as a Ⓓ action. [PRO] As above, but this action is at +1
stealth." No rulings in the data.

The old spec was a stub: one mode giving +1 stealth at [pro], no [PRO] mode, a
combat-rider `unlockForBlood` (wrong moment), no burn clause.

## Build
- Modes: `[pro]` basic = `putInPlayOnSelf`; `[PRO]` superior adds `actionStealth 1`.
- `permanent.vulnerableTo: { who: { kind: "vampire" } }` — the shared "can burn
  this card as a Ⓓ action" clause (granted-actions-design §4.5).
- `permanent.unlockForBloodAtTurnEnd: N` + new handler hook `onTurnEnding`:
  `endTurn` asks every card in play once per turn (`TurnFrame.endUnlockAsked`);
  a card that raises a choice returns true and the engine waits
  (`endTurnWhenSurfaced`), then re-enters `endTurn`. The choice goes to the
  BEARER'S controller (any seat's turn), is optional (a "may"), and is offered
  only while the bearer is a locked, ready vampire with ≥ N blood and unlocking
  is not suppressed. Tests: `tests/cards/library-verify-wave-382.test.ts`.
