# Hecata priority crypt verification

2026-12-11, wave 243. Oracle: the official text of 201717–201728 and the
local ruling snapshot (`rules:lookup`), especially Parijat's ANK 20260317.

## 1. Optional once-per-turn unlocks

"Mother" Anja Giovanni prints: "Once each turn, if she is ready, Anja can
burn 1 blood after another Hecata you control performs a successful action
requiring Hecata or Oblivion [obl] to unlock that Hecata."

Two details belong at different moments:

- **Ready** gates Anja's offer through an explicit spec field. Torpor is not
  ready; an ordinary lock is ready and does not suppress the ability. This
  is not a family-wide gate: Aline Gädeke explicitly works in torpor
  [LSJ 20011022].
- **Once each turn** is spent by using the ability, not by declining its
  optional choice. The shared `unlockAfterAction` handler therefore marks
  `usedThisTurn` in the choice's affirmative `apply`, not when it raises the
  choice. A later eligible action after a decline still offers it; a later
  action after the blood was burned and the target unlocked does not.

The after-resolution trigger remains successful when the action fizzles,
per ANK 20220218: fizzle is unblocked success with no effect, not a block.

## 2. Parijat and replacement before a forced block

Parijat prints: "While Parijat is ready, minions must burn the top card of
their library to attempt to block wraith or zombie allies." ANK 20260317
settles two extra points:

- no top card to burn means no block attempt;
- for a card that forces a block (Second Tradition: Domain), the library
  burn is part of that card's cost, paid only if it is not cancelled and
  **after** its replacement draw.

The ordinary declaration path already pays beside `declareBlock`; the
forced path pays beside `startAutoBlock`, after the card-play window closes.
The remaining gate is enumeration: when a forced-block reaction is played
from hand with an immediate replacement, affordability must be computed
against the library **after that one-card draw**. Thus one library card with
one Parijat toll does not make the forced-block mode legal: that card is the
replacement, leaving no card for the toll. Two cards do. Store plays and
delayed replacements do not get this extra subtraction.

Cancellation keeps the existing order: replacement still happens, but no
forced-block effect and no Parijat burn occurs. Tests record the event order
`CardDrawn` → `LibraryTopBurned` → `BlockDeclared` and the cancelled control.
