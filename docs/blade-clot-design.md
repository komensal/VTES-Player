# Blade Clot — design (v0.15.67)

> "Requires an anarch. Only usable when this anarch diablerizes a vampire
> with capacity 7 or more. Put this card in play with 3 clot counters. When
> an anarch you control inflicts hand or melee weapon damage, you may move a
> clot counter from this card to the opposing minion. A minion with a clot
> counter goes to torpor or is burned during his or her unlock phase. If an
> older vampire rescues the vampire, burn the clot counter."
> Rulings: PIB 20150122 (counters stack; an older rescuer burns ALL),
> LSJ 20080612-3 (a clot-countered vampire already in torpor: its controller
> chooses stay or burn; allies cannot go to torpor, so they burn).

The old spec was an invented `+1 stealth`; none of the card existed.

## Pieces

1. **Play window** — `onDiablerieWindow` (the Subdued by the Blood hook,
   asked after the blood hunt is pushed, so it is answered BEFORE the
   referendum). Offered only to the diablerist's controller, only when the
   diablerist is an anarch and the victim's capacity (`victimCap`, captured
   before the burn) is 7 or more. It is an action modifier, not an
   out-of-turn master, so the new handler flag
   `handChoiceIgnoresOutOfTurnLimit` keeps `offerHandChoices` from hiding it
   once the seat has spent its out-of-turn master. Answering moves the card
   from hand to a seat permanent with `counters: 3` and draws back up.
2. **Moving a counter** — an `abilityOptions` entry in the existing
   `combat.afterStrikeDamage` window (opens only for damage actually
   inflicted by a hand strike or melee weapon, never for fully prevented
   damage). Offered to the controller of both the card and the striking
   anarch; the target is the damaged (opposing) minion. Once per card per
   hit: `PendingDamage.clotMovedBy`.
3. **The counters** are `MinionState.counters["clot"]` (named counters, the
   same record stun/disease use), so they outlive the card.
4. **Unlock phase** — engine-owned, in the unlock sweep (not card-owned,
   because the card may be gone): a ready vampire is sent to torpor; an ally
   is burned; a vampire already in torpor raises the engine choice
   `CLOT_UNLOCK` (stay / burn) for its controller.
5. **Rescue** — the rescue branch of action resolution burns every clot
   counter when the rescuer's capacity is greater than the rescued vampire's
   ("older" = greater capacity, the same reading as `olderRescueTax`). A
   younger or equal rescuer leaves them.

## Not covered

Leaving torpor by any other means (the vampire's own leave-torpor action,
card effects) leaves the counters, as the card prints only the rescue.

Tests: `tests/cards/library-verify-wave-361.test.ts`.
