# Clotho's Gift (100365) — rebuilt whole

Printed: +1 stealth action; [obf] draw 1 from crypt; [tem] add 2 blood to a
younger vampire in your uncontrolled region; [TEM] put on this vampire,
locked; in your minion phase the vampire can lock this card and burn 1 blood
to unlock.

- Modes are exclusive (G00086; rulebook p. 6): [obf] basic, [tem] basic, [TEM] superior.
- New effect `actionDrawCrypt`: draws like `cryptToUncontrolled` but is NOT
  gated on an empty crypt — draw what you can [LSJ 20060620, G00160].
- `lockCardToUnlockBearer` gained `burnBlood`: the ability is offered only when
  the bearer has that blood; the card locks, the blood burns, the bearer unlocks.
  "Unlock" is the bearer's (as Rutor's Hand, LSJ 20031106); rules-judge SURE
  (`rules-judge-verdicts.md`).
- Tests: tests/cards/library-verify-wave-402.test.ts.
