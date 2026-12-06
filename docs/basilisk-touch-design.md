# Basilisk's Touch (100138)

Decided hard case (OpenSpec `weryfikacja-zasad-i-kart`, 3.138). The spec was a
stub: `myt` and `pot` both just `+1 strength`, no [MYT], no gate.

Printed text: *"Only usable in combat with an ally or younger vampire. Only
usable before range is determined. [pot] +1 strength for the remainder of
combat. [myt] If any damage is successfully inflicted from this vampire's hand
strikes this round, send the opposing vampire to torpor or burn the opposing
ally. [MYT] As [myt] above, and the opposing vampire burns 1 blood if any
damage is successfully inflicted."* Rulings: multi-discipline (LSJ 20011204-3,
PIB 20130704) — the card counts as requiring the discipline being used.

## Build

- Gates: `onlyAgainstAllyOrYounger` (spec level, existing) and
  `onlyBeforeRange` on every mode (so the card lives in `combat.beforeRange`).
- New effect `torporOrBurnOnHandDamage{burnBlood?}` — arms
  `CombatFrame.basilisk` `{minion, burnBlood, round, done}` for the current
  round. Cleared at the end of the round.
- Fired in `resolveCombatDamage` — the one chokepoint for damage that lands (a
  fully prevented packet never reaches it): a packet with `fromHandStrike`,
  `source` = the card's player's vampire, in the armed round, fires once.
  Ally → burned; vampire → `sendToTorpor`, then at [MYT] `BloodBurned` 1.
- "Successfully inflicted" is a non-zero packet that landed; blood is no
  witness, since non-aggravated damage is mended at once.
- Weapon strikes do not count ("hand strikes"). First strike works: the
  victim in torpor loses its pending strike by the ordinary ready check (p. 33).
