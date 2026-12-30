# Khazar's Diary, and three crypt abilities (verify batch, 2026-12-30)

## Khazar's Diary [101046]

- The action offers "put it in play" or "add a counter to one in play"
  (any Methuselah's). Giovanni only (registry clan). Not unique.
- `onMinionBurned` gets `unique`; a unique minion adds a counter.
- `statics.clanSuperiorAtCounters` is mirrored onto
  `MinionState.tableSuperior` by `syncTableSuperior` (the `syncTreaty`
  pattern), so `disciplinesOf` needs no state.
- At 7+ counters each ready Giovanni of the acting seat is offered the
  action on any crypt or ally card in any ash heap. The card stands in play
  as `Wraith (<name>)`: its self entry is named after the Diary, so none of
  the card's own text runs, and `statics.representsCard` remembers it.
- When it burns it returns to its owner's ash heap as itself, without
  `burnedAt` (`RepresentedCardReturned`) [PIB 20130128-2, LSJ 20100325-2].

Side fix: a minion's own card burns to its OWNER's ash heap even when
another Methuselah brought it into play.

## Crypt

- Enkidu: `cannotBeEquipped.exceptLocations` [LSJ 20050315],
  `unlockAfterEmploy`, printed Red List applied on entry from uncontrolled.
- Le Dinh Tho: granted action `lookDiscardHand`.
- Tobias Smith: granted action `grantTitle`.
