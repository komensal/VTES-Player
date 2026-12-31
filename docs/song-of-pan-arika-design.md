# Song of Pan, Arika, Huitzilopochtli

## Song of Pan (101826)
- Seat permanent with a global aura. `PermanentAura.orAllyTag` adds "and
  changeling allies" to the `clan` filter, so one aura never counts a Kiasyd
  changeling twice.
- `putInPlayOnSuccess.unlockActor`: the actor unlocks as the card arrives.
- Discard phase (`songOfPan.onDiscardPhase`): burn the card, then 1
  unpreventable damage to every Kiasyd and changeling ally its controller
  controls with no entry in `bledSeats` for this turn number (set only by a
  successful bleed).

## Arika (200135)
rules-judge 2026-12-31 (SURE): once per prey unlock phase [ANK 20250121], one
"pay 1 pool or burn" choice per location the prey controls (attached ones
included), ordered by the prey among unlock effects so a location can be used
first [ANK 20200629]. The prey gets an unlock-window option; if unused, it
resolves at `onAnyUnlockEnd`. `usedThisTurn` is the once-per-phase latch.

## Huitzilopochtli (200611)
Master-phase ability, once per phase ("during X, do Y"), usable with no master
phase action left.
