# Blood Tempering (wave 380)

Card text: "+1 stealth action. [for][qui] Put this card on an equipment. This melee weapon
inflicts +1 damage each strike. If this equipment prevents damage in combat, it can prevent
1 additional point. An equipment can have only one Blood Tempering. [FOR][QUI] As above, and
unlock this vampire."  Rulings: G00148 [RTR 19960221] [RTR 19970630] [TOM 19960225].

- Modes: a no-Discipline +1 stealth action; the put-on modes require `{ all: [for, qui] }`.
- `putInPlayOnTarget.target: "equipment"`: the equipment's card id is chosen at announcement;
  the entry sits on the equipment's CURRENT bearer and carries the tag `onCard:<equipment id>`
  (no new state field, like Bauble's `pair:<id>`). An equipment already carrying one is not offered.
  An equipment gone at resolution fizzles the action.
- Damage: where a weapon strike's amount is decided (`amount > 0 && source === "weapon"`), entries
  tagged `onCard:<weapon>` add `statics.equipmentMeleeDamageBonus` for a weapon tagged `melee`.
  Because it is added only when the strike already deals damage, a nullified/zero strike stays
  zero [RTR 19960221]; the extra point is part of the same packet, so it is aggravated when the
  base is [RTR 19970630].
- Prevention: `preventDamageAbility` adds `statics.equipmentPreventBonus` (clamped to the damage
  still pending; outside the gun pool of a Kevlar Vest).
- Lifetime: a `PermanentBurned` of the equipment burns every `onCard:` entry; `EquipmentMoved`
  moves them along.
- `putInPlayOnTarget.unlockActor` ([FOR][QUI]): unlocks the acting vampire as the card arrives.
