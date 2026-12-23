# Children of Stone (100340) — rebuilt whole

Printed: "+2 stealth action. [tha] Equip with an equipment card from your
hand and reduce its cost by 1 pool or 1 blood (requirements apply as
normal). [vis] Search your library (shuffle afterward) and/or hand for a
gargoyle creature retainer and employ it (requirements and cost apply as
normal). [VIS] As [vis] above, but reduce its cost by 1 blood or pool."

## Modes

| Version | variant | effects |
|---|---|---|
| [tha] basic | `equip` | `actionStealth 2` + `playFromHand` (equipment, `reduceCost: 1`) |
| [vis] basic | `employ` | `actionStealth 2` + `searchHandOrLibraryPlay` (retainer, tag `gargoyle creature`) |
| [VIS] superior | `employ` | same, `reduceCost: 1` |

## Decisions

- **[tha]** reuses `playFromHand` (announced by name, from hand — G00128).
  New filter field `reduceCost`: taken off whichever cost the card prints,
  pool first, else blood, floor zero (`reducedPrice` in `derived.ts`).
  Affordability is checked against the REDUCED price, and the engine's
  `playCardFromHand` takes the same `reduceCost`, so what is offered is
  what is paid.
- **[vis]/[VIS]** is a search (p. 48): resolved, not announced. New
  primitive `searchHandOrLibraryPlay` raises a choice listing matching
  cards from hand AND library; "find nothing" is always legal; the library
  is shuffled either way. The discount rides in the choice frame
  (`reduce`), because the [vis] and [VIS] versions share one choice key.
- Requirements apply as normal: the retainer's own `modesPlayableBy`
  (clan icon — Razor Bat and Stone Dog require a Gargoyle), uniqueness,
  `cannotPlayCardTypes`, and affordability (never oust yourself, p. 9).
- **Action type** [TOM 19960130]: [tha] is an equip action, [vis]/[VIS]
  an employ action. `isEquipAction` was card-wide; a card with an equip
  version beside other versions now sets `equipActionVariants` and every
  reader goes through `isEquipActionCard(handler, variant)`.
  `extraActionTypes` takes the variant for the same reason.
- The retired stub primitive `searchLibraryGargoyle` is unused and left in
  place; it is not a promise of behaviour.

Tests: `tests/cards/library-verify-wave-388.test.ts`.
