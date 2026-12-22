# Borrowed combat discipline (Bestow Vigor; Leech / Putrescent Servitude next)

Status: Bestow Vigor built in verification wave 370 (v0.15.78).

Printed: "The minion with this card may play combat cards that require
Fortitude [for] as a vampire with basic Fortitude. Burn this card at the end
of your next turn." Rulings: G00083 (ANK 20180111) similar effects never
stack to a superior level; G00084 (LSJ 20011217, LSJ 20090508) the effect
meets ONE discipline of a multi-discipline card; G00085 (LSJ 19980303,
LSJ 20020218) the minion does not actually have the discipline, and two
similar effects cannot be combined to meet a multi-discipline card the minion
lacks.

## Mechanic

* `PermanentStatics.borrowedCombatDiscipline: "<disc>"` on the attached card.
* `ownDisciplines(m, withBorrowed)` (derived.ts) fills the gap at BASIC only
  (never raises, never stacks, never lowers a real level).
  `unborrowedDisciplinesOf` is the same read without it; `actualDisciplinesOf`
  also excludes it ("does not actually have it").
* Gate (engine.ts, legal-option filter, beside `playsAsVampire*`): for a
  borrower, every requirement of the played mode that the minion lacks for
  real counts as "missing"; a NON-combat card with any missing requirement is
  dropped, and so is a combat card missing MORE than one.
* `burnAtEndOfOwnNextTurn` + `burnArmed`: the end of the controller's turn the
  card arrived only arms it, the end of the controller's following turn burns
  it (turn-end sweep in engine.ts).

## Known limit

Other `disciplinesOf` readers (e.g. "has Fortitude" riders) still see the
borrowed level, as they already do for an ally's `playsAsVampire` record. Only
the requirement of cards played goes through the gate above.

## Next users

Putrescent Servitude ([pot], ghoul/mortal allies, also on retainers) and Leech
(ally, [pot] until its next unlock phase) are still stub specs and reuse this
static; Leech needs an "until next unlock" expiry instead of
`burnAtEndOfOwnNextTurn`.
