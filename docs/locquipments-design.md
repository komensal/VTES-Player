# Locquipments — control changes (Living Manse, Sacré-Cœur Cathedral)

Group G00047. Rulings: RTR 19960112 ("May be put on any minion if the
controller changes. If the new controller has no minions, it is burned"),
LSJ 20080114 (equipment in hand/library/ash heap; BOTH equipment and
location when played — cost effects; only a location in play), LSJ
20090324 (an action aimed at it is directed at its controller).

## Mechanic

- `PermanentStatics.relocatesOnControlChange` marks the card.
- `Engine.relocateLocquipments(target, id)` runs after every
  `ControlChanged` event: for a stolen minion, each marked card on it;
  for a stolen attached card, that card.
- Candidates = `locquipmentTargets` (derived.ts): the NEW controller's
  minions that can carry it — not barred from equipment, not already
  holding the card's one-per-minion class (`equipExclusive`).
  - none → the card is burned;
  - exactly one → forced: stays if it is the current bearer, else moves
    (`moveAttachment`);
  - several → the new controller answers a `relocate` ChoiceFrame
    (`locquipment()` handler in cards.ts; answering with the current
    bearer leaves it in place).
- LSJ 20080114 needed no new code: `cardType: "equipment"` is what cost
  mods and library searches read; `notEquipment` only applies in play.
  Pinned by tests (British Museum discount; Magic of the Smith search).

Tests: `tests/cards/library-verify-wave-223.test.ts`.

## Verification correction (v0.15.09)

The RTR 19960112 rule is shared by every equipment representing a location
(G00047), not only the two original cards: `relocateLocquipments` now
recognises every attached card with the `location` tag and either the
printed `notEquipment` opt-out or `isEquipment` in the registry, and the
generic `compileEquipment` supplies the `relocate` choice for all of them.
Disputed Territory can choose them because `allLocations` scans attached
locations too; `tests/cards/library-verify-wave-318.test.ts` pins the
one-minion move, the multiple-minion choice, the no-minion burn and the
same-controller no-op. Malkavian Time Auction raises its own `bearer`
choice for every possession (including locations that do not count as
equipment), so it calls `changePermanentControl(..., { skipRelocate: true })`
instead of stacking a second relocation choice.
