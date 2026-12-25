# Gestalt (100815)

"Choose X ready Blood Brothers you control who belong to the same circle as
this reacting vampire (including this vampire). Each chosen vampire must burn
a blood, or this card has no effect. [san] +X intercept. [SAN] +X intercept,
and this vampire may play cards as if he or she possessed all of the chosen
Blood Brothers' Disciplines for the remainder of the action."

- Effect `gestalt`. The reacting vampire is always one of the chosen; the
  others are picked one at a time with `prePlayPicks` (the Coagulated Entity
  picker), filtered to the same circle (G00003) and blood >= 1.
- Gated like any intercept reaction (p. 26), plus blood >= 1 on the reactor.
- All chosen are re-checked before anyone burns ("or this card has no effect").
- [SAN]: `MinionState.asIfDisciplinesThisAction`, merged into `disciplinesOf`
  like an ally's play-as-a-vampire record, left out of `actualDisciplinesOf`,
  cleared when the action resolves.
