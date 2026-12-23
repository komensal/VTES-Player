# Paired equipment (Bauble)

Card text: "+1 stealth action. [vic] Put this card on this vampire, search your
library for a non-unique non-location equipment card, and put it on another
minion you control (ignore requirements and cost; shuffle afterward). This
vampire cannot perform actions, block or cast votes or ballots. You can burn
this card and the chosen equipment during your unlock phase or after the
minion with the chosen equipment leaves the controlled region. [VIC] As
above, but you can burn this card and the chosen equipment at any time."

- `putInPlayOnSelf` with per-mode statics (`cannotTakeActions`, `cannotBlock`,
  `cannotCastVotes`; the superior adds `pairedBurnAnyTime`).
- `searchLibraryEquipment.otherMinion`: at resolution a `baubleTarget` frame
  picks another controlled minion, then the existing `searchLibraryEquipment`
  frame picks the card (non-unique equipment only). The card is put in play
  through `playCardFromHand({ free: true, extraTags })` at its BASIC version
  [LSJ 20100302-1, G00110], no cost paid; the library is shuffled even when
  nothing is found. With no other minion the library is only shuffled.
- The link is the equipment entry's tag `pair:<Bauble card id>`. No new state
  field: a burned equipment, or a copy that returns later, has no such entry,
  so the pair cannot be burned [RTR 20080808, LSJ 20040726, ANK 20191031];
  burning the Bauble by other means leaves the equipment alone [LSJ 20090113-1].
- `permanent.pairedBurn` compiles to an `abilityOptions`/`useAbility` pair
  (`ability:Bauble:<id>:burnPair`): offered in the controller's unlock phase,
  whenever the equipped minion is no longer in the controller's minion list,
  and always for the [VIC] version.
