# Combat-long weapon rider (Sword of the Righteous)

Printed: "Only usable before range is determined. [ani] Choose one of this
vampire's melee weapons. For the remainder of combat, this vampire inflicts
+1 damage each strike with that weapon." [val] adds aggravation, [VAL] adds
"may prevent 1 damage this round". The old spec made it a STRIKE.

- Effect `meleeWeaponRider { damage, aggravated? }`, window
  `combat.beforeRange`, one option per usable melee weapon (`weapon` param);
  no weapon, no offer.
- `CombatFrame.weaponRiders`: `{ minion, weapon, damage, aggravated }`, gone
  with the frame. Read where the strike becomes damage.
- A strike that deals no damage gains none [RTR 19960221, G00148]; the extra
  damage carries the strike's properties [RTR 19970630].
- [VAL] prevention is the ordinary round-scoped prevent credit.
