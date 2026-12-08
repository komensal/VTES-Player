# Mictlantecuhtli — immunity to damage from weapons

Printed: "Mictlantecuhtli is immune to damage from weapons. Each of your
other ready vampires gains 1 blood after he commits diablerie (before the
blood hunt is called). +1 strength."

`immuneWeapons` is a damage-limit static, not melee-only prevention. A
pending packet with `weaponCard` inflicts nothing, including unpreventable
packets [LSJ 20010627, LSJ 20010629]. Hand damage and other non-weapon
damage are unaffected negative space.

`applyEnvironmentalDamage` gains provenance `{ weapon, bypassLimits }`.
Talbot's Chainsaw marks its unlock-phase packet as weapon damage
[LSJ 20090304-1, LSJ 20100514], so Mictlantecuhtli takes zero. Weapon
immunity is checked BEFORE `bypassLimits`: immunity means the damage is not
inflicted at all, whereas Eye of Hazimel's owner-approved unpreventable
packet bypasses ordinary reduction/immunity only when it is not weapon
damage.

The diablerie clause uses the existing `onDiablerie` hook, which runs before
the blood-hunt referendum. Every OTHER ready vampire of Mictlantecuhtli's
controller gains 1 blood (locked but ready-region vampires included;
Mictlantecuhtli, allies, torpor and other controllers excluded).
