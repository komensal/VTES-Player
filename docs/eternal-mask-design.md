# The Eternal Mask (100665) — design note (v0.16.90, wave 468)

Printed: "+1 stealth action. [ser] Ⓓ Bleed with +1 bleed. [SER] Put this card on
this vampire and move a unique vampire from any ash heap to your ready region
with any amount of blood from this acting vampire. The attached minion cannot
perform actions, block, play reaction cards or cast votes or ballots. You can
burn this card and the chosen vampire during any unlock phase."

- Spec: basic unchanged (the unprinted `unique` removed). Superior =
  `attachSelf` (statics `cannotTakeActions`, `cannotBlock`, `cannotCastVotes`,
  `cannotPlayCardTypes: [reaction]`, new `chosenForgottenOnLeave`) +
  new effect `actionEternalMask`.
- Announcement (p. 25): vampire AND amount of blood are options params
  (`ash`, `from`, `blood`); 0..min(actor blood after the card's cost, capacity).
  Targets: unique vampire cards in ANY ash heap whatever the burn time, none
  the actor already controls a copy of. Undirected [LSJ 20010627, ANK 20180202];
  not offered without a target [ANK 20200420-3].
- Resolution: re-derives the target, actor loses the blood (`BloodBurned`),
  `takeBurnedMinion({ anyBurnTime, blood, lock:false })`, then
  `ChosenMinionSet` on the Mask.
- `chosenForgottenOnLeave`: `MinionBurned` / `MinionRemovedFromGame` clear
  `chosenMinion` on such entries, so a vampire that was burned and came back is
  no longer "the chosen vampire" [LSJ 20040726, ANK 20191031].
- Handler `eternalMask`: ability in `turn.unlock`, any Methuselah's phase, for
  the controller, only with a live `chosenMinion`: burns the Mask and that
  vampire. The Mask burning any other way leaves the vampire alone
  [LSJ 20071206, LSJ 20090725]; LSJ 20070928-1 (vampire gone → not offered).
