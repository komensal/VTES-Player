# Ghost-Eater (100816) — design note

"+1 stealth hunt action. Choose a minion or retainer in any ash heap who was
burned from play since your last turn. Remove the chosen minion or retainer
from the game to add X blood to this Harbinger of Skulls, where X is the
capacity of the chosen vampire or the starting life of the chosen ally or
retainer."

- New effect `actionRemoveBurnedMinion` (spec.ts), enumerated and resolved in
  compile.ts beside `actionTakeBurnedMinion` (Daemonic Possession).
- `ghostEaterTargets`: ANY heap (the actor's own included), `burnedAt` set and
  not before `lastTurnEndedAt[actor]` (LSJ 20020429 clock); vampires (X =
  `burntVampire.capacity`), allies (X = `allyEntry("basic").life`) and
  retainers (X = `permanentEntry("basic").life`); one option per name for
  allies/retainers (interchangeable). Imbued are not offered (own change).
- The target is chosen at announcement (p. 25); the action is UNDIRECTED
  [LSJ 20010627, ANK 20180202] and is not offered with no target
  [ANK 20200420-3].
- Resolution re-reads the heap; a chosen card that left fizzles. The blood is
  the hunt's (`payHunt`), so Masquerade Endangered can strip it.
- A retainer burned from play records the STARTING LIFE of the version played (`PermanentInPlay.startingLife` -> `CardInstance.startingLife`, v0.17.25); X reads it, falling back to basic. Two versions of one name are separate targets. (Old limit, now closed: a multi-version
  retainer burned as its superior version is read as basic (no record of the
  played version on the ash-heap card).
- Tests: tests/cards/library-verify-wave-500.test.ts.
