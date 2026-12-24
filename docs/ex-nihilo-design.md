# Ex Nihilo (100669) — design note (v0.16.89, wave 467)

Printed: "+1 stealth action. [nec] Put this card on this vampire. This vampire
gets +1 stealth, inflicts no damage in combat, and is immune to non-aggravated
damage. This vampire cannot gain blood (… goes to the blood bank). During your
master phase, this vampire burns 1 blood or is burned. You can burn this card
during your unlock phase. [NEC] … during any Methuselah's unlock phase."

- Spec: `putInPlayOnSelf` with statics `stealth 1`, `dealsNoCombatDamage` (new),
  `immuneNonAggravated`, `cannotGainBlood`; the [NEC] mode adds tag `superior`.
- `PermanentStatics.dealsNoCombatDamage`: read in `pushPendingDamage` and in the
  strike-resolution `damage` rule (engine.ts `dealsNoCombatDamage`). Retainer and
  environmental damage (`source: null`) are not the bearer's and are untouched.
- Master-phase upkeep: handler `onMasterPhase` (controller's phase only) raises
  choice `exNihiloUpkeep`: burn 1 blood or burn the vampire (controller chooses,
  ANK 20220503); 0 blood → burned with no question.
- Unlock burn: handler `abilityOptions` in window `turn.unlock`; basic only in
  the controller's own unlock phase, `superior` in any (`abilityAnySeat`).
- LSJ 20040120: `limitDamage` treats aggravated damage the victim treats as
  normal as non-aggravated for `immuneNonAggravated` (was a latent engine gap).
