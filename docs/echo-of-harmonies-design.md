# Echo of Harmonies (100608) — design

Printed: "[pre] Only usable during the polling step of a political action. This
vampire gets +2 votes. [mel] As [pre] above, and usable by a ready vampire
other than the acting minion. [MEL] Only usable after resolution of a
political action. Usable by a ready vampire other than the acting minion.
Move the political action card used to call the referendum from your ash heap
to this vampire, face down and out of play; this vampire can play it as if
from your hand." Rulings: LSJ 19990425, 19980210, 20020911, 20050804,
20100426, 20091128, 20011205, ANK 20200515, 20201029, G00022, G00086, G00095.

## Votes ([pre], [mel])
`modifyVotes +2` modes. The [pre] mode is the calling vampire's alone; the
[mel] mode carries `byAnyReadyVampire`, which now also widens the polling
candidates to the caller's other ready vampires (the rule already existed for
action modifiers in `compile.ts`). The per-mode gate keeps [pre] off V2.
`notWhenAutoPassing` is set; an automatically passing referendum opens no
polling window at all, so it has no separate reader there (G00022).

## Retaining the card ([MEL])
- New usability rule `afterReferendumResolved`: the referendum's
  `referendum.afterResolution` window, political variant, not cancelled, the
  playing Methuselah is the caller, and the calling card (`cardInstanceId`) is
  STILL in that Methuselah's ash heap [LSJ 20020911, 20050804]. A title card
  held aside, a blood hunt and a Delaying Tactics therefore offer nothing.
- Reading: "usable by a ready vampire other than the acting minion" is taken
  as additive, as in [mel] — any ready vampire of the caller, acting or not,
  locked or not [LSJ 19980210] (the acting vampire is locked by then).
- Effect `retainCallingCard` emits `CardStoredOnMinion`; the reducer moves the
  card from the ash heap onto `MinionState.stored` and does nothing if it is
  no longer there (the effect is lost).

## The vampire-held store
`MinionState.stored` holds the card face down (`redactFor` masks the names for
other seats). The engine's store-play enumerator offers each stored card's own
`options`, filtered to the holder; `storeHolding` finds it so `playCard` takes
it from the pile. Nothing is drawn to replace it (it never was in hand) and
Charming Lobby only reads the hand [ANK 20201029]. The played card is cancelled
as played, needs its requirements and gives its 1 vote like any play.
Not modelled: what becomes of a store when its holder leaves play (no ruling
exists).
