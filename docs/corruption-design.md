# Corruption (100430) — a Ministry action that corrupts the prey's minion

Printed: "+1 stealth action. Ⓓ Put 1 corruption counter on a minion controlled
by your prey. If the number of your corruption counters on the minion equals
or exceeds their capacity or cost, you can burn those counters to steal the
target minion." Ministry card. No rulings on file (`rules:lookup`).

## Shape
One mode: `actionStealth 1` + new spec primitive `actionCorruptMinion`.
The old handler printed only the +1 stealth.

- Target: any minion of the acting seat's PREY (torpid included — the card
  says "minion", not "ready minion"), chosen at announcement and carried as
  `play.params.target` → `targetMinion` with `noCombat` (a directed action,
  never a fight; the Ⓓ directs it at the prey, who alone may block).
- Resolution: `addCorruption(target, actingSeat, 1)` (the actor's Methuselah
  owns the counter); if the actor's counters on the minion >= capacity
  (vampire) or printed pool cost (ally), an OPTIONAL `corruptSteal` choice
  is raised (same as Cave of Apples, "you can burn").
- Steal: remove the actor's counters (others' stay), `changeMinionControl`.
- Target left play during the action: nothing happens.
- Choice handlers live in the compiled handler's generic
  `choiceOptions`/`applyChoice` beside `lockPreyMinion`.

Tests: `tests/cards/library-verify-wave-414.test.ts`.
