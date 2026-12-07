# Anima Gathering and Anonymous Freight (v0.14.09)

Both were `supported` with most of their text missing (hard case 3.68+3.72).

## Anima Gathering (100068)

Printed: "[aus] Put this card on this acting vampire and choose another minion
you control. Burn this card if this minion unlocks. During your unlock phase,
you may choose not to unlock this minion as normal. The chosen minion gets +2
intercept. [AUS] As above, and the chosen minion also gets +1 bleed."

- `putInPlayOnTarget.onActor`: the card attaches to the ACTOR; the minion
  picked at announcement (own, never the actor) becomes the entry's
  `chosenMinion`. Two modes (basic / superior) carry different statics.
- `chosenIntercept` / `chosenBleed` statics are summed in `derived.ts`
  (`chosenBonus`) over every card naming the minion, wherever it sits.
- `burnWhenBearerUnlocks`: the `onBearerUnlocked` hook burns the card on any
  `MinionUnlocked` of the host. Banishment (`MovedToUncontrolled`) emits no
  such event, so LSJ 20060808-2 / LSJ 20060213 hold with no special case.
- `mayStayLocked`: the unlock sweep raises a `stayLocked` choice for a locked,
  unsuppressed host instead of unlocking it; "unlock" goes through the new
  `unlockAsNormal` (sink, surcharge, disease, then the unlock event).

## Anonymous Freight (100072)

`requiresVampire`, `+3` stealth, and `playFromHand` (types `equipment`,
new filter `excludeTags: ["location"]`). The card is named at announcement and
must be in hand (LSJ 20100130 etc.); requirements/cost are the equipment's
own (ANK 20180817). `isEquipAction` marks it an equip action (TOM 19960130)
for `onlyDuringEquip` and NRA PAC's unlock.
