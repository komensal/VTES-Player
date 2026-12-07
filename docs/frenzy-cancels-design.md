# Frenzy cancels (waves 180–181)

- A frenzy cancel asks about the KEYWORD (`CardPlayFrame.isFrenzy`), not the
  card type: Master frenzy cards and action frenzy cards are cancelable too.
- `frenzyVictims(play, cf)`: whom a frenzy card is "played on" — target/chosen
  of an action or Master, the actor for an action naming nobody (Deep Song
  basic), else the combatant of a combat card.
- Outside combat (`cf` null, window `card.asPlayed`): only Bliss
  (`alsoOutsideCombat`, "if any", never against its own Methuselah's card,
  torpor ok per LSJ 20020416) and the [abo] [REFLEX] cards (`playedOnSelf`,
  LSJ 20091004). Tranquility is combat-only. Bollix cannot cancel a Master
  [ANK 20260424].
- Bollix [tha] weapon protection: only at close range [ANK 20230823]
  (`nullifyOpposingWeaponDamage.closeOnly`).
