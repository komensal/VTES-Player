# Blessing of the Name (wave 376)

Card text: "+1 stealth action. Usable by a locked Salubri antitribu. You may not
play this card if you have a Blessing of the Name in play. Put this card in
play and choose this acting vampire and up to two other minions you control.
The chosen minions unlock, and they have +1 intercept and inflict +1 damage
with melee weapons while this card is in play. During your unlock phase, burn
this card and lock the chosen minions." No direct rulings; the group G00148
(adding damage to strikes) says added damage to a strike that deals none has
no effect — the melee bonus sits on `amount > 0`, as for the other weapon
damage bonuses.

- **Seat-level permanent** naming `chosenMinions` (as Bloodlust), never
  attached: the card leaves play without touching anyone.
- **Picks before announcement** (p. 25): `chooseOwnMinions: { extra: 0, upTo: 2 }`.
  No X; the actor is added to `chosenMinions` automatically; the pick frame
  offers every other minion the seat controls plus a "no more minions" answer
  (`prePlayPicks` returns `optional: true`; the answer sets `chosenDone`).
- **Locked actor**: `usable: ["alsoByLockedMinion"]` now also admits a locked
  vampire to the ACTION enumerator (before, only `onlyByLockedActor`). The clan
  requirement is the card's own clan icon (catalogue), not a spec field.
- **One in play**: `onePerMethuselah` (`seatControlsCopy`).
- **Unlock**: effect `unlockChosenMinions` in the action's success switch
  (actor + picks, skipping any that left play, honouring `af.noUnlock`).
- **Statics** `chosenMinionsIntercept` (read by `chosenBonus` in `derived.ts`
  beside `chosenIntercept`) and `chosenMeleeDamage` (read where a weapon strike
  becomes damage, only for a weapon tagged `melee`).
- **Unlock phase**: `permanent.unlockPhaseBurnLockChosen` compiles to an
  `onAnyUnlock` hook for the controller's unlock phase only; burn first, then
  lock the chosen minions that are still in play. Not an action.
