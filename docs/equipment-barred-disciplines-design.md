# Equipment barred in combat takes its disciplines too

Drum of Xipe Totec [RTR 20010710]: "The minion cannot use the discipline nor
the maneuver provided if some effect prevents him to use the equipment (eg.
Drawing Out the Beast)."

The maneuver half was a combat-frame fix (`equipmentManeuvers`, v0.13.33).
The discipline half needs `disciplinesOf(minion)` to know about the combat.
It has 40+ callers and no state argument, so the combat's verdict is mirrored
onto the two combatants: `MinionState.barredEquipment` = ids of attached
EQUIPMENT entries the side may not use right now. `Engine.syncEquipmentBars()`
recomputes it at the top of every `settle()` iteration (so every
`decision()` reads fresh), writing only on change. `ownDisciplines` skips the
boosts/grants of a listed entry. Derived, never authoritative: the combat
frame (`equipmentBarred(cf, side)`) is the source.
