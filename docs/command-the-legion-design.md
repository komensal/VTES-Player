# Command the Legion — design (v0.16.13)

Printed: "[dom] Lock X-1 allies or younger vampires. [DOM] As above, but one of
the minions may be the same age or older." Cost: X blood. No Ⓓ, no stealth.

Before: the spec added an unprinted +1 stealth and locked nobody
(`seniorityException` / `lockMinionsX` are compile no-ops).

Build: reuses Blessed Audience's machinery (docs/blessed-audience-design.md):
`lockChosenEnemyMinions { anyMinions, oneOlder }`.
- Targets: allies and vampires of ANY Methuselah (own included — the text names
  no controller), capacity < actor's. [DOM] (`oneOlder`): at most ONE chosen
  vampire may be same age or older; once one is picked the picker drops the rest.
- X >= 2 only (X = 1 locks nobody — same open point as Blessed Audience, not
  offered); X-1 <= `legionReach` (younger count + one older). X paid on success.
- No Ⓓ printed, so the action is NOT directed at the controllers (no
  `targetSeats`), unlike Blessed Audience.
- "Age" = capacity, as in every younger/older test in the engine.
- The actor itself may be chosen at [DOM] (same age, already locked): legal by
  the text, pointless in play.

Tests: `tests/cards/library-verify-wave-400.test.ts`.
