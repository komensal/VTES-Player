# Compel the Spirit — design note

Card (100388): "+1 stealth action. [nec] Move an ally or retainer that has been burned from
play since your last turn from your ash heap to your hand. [NEC] As above, but move it to
your ready region (ignore requirements and cost) with life equal to its starting life. If it
is a retainer, move it to the acting minion."

- `CardInstance.burnedAt` (event-log index) is stamped when a card goes to the ash heap
  FROM PLAY (`PermanentBurned`); a discard or a played card never carries it. "Since your
  last turn" compares it with `state.lastTurnEndedAt[seat]` [LSJ 20020429].
- New effect `actionRetrieveBurnedMinionCard { toReady }`; the card is named at announcement
  (`ash` param), re-derived at resolution; the action is undirected (an ash heap is no minion).
- `retrieveBurnedMinionCard`: hand → `takeFromAshHeap`; ready ally → `returnAllyFromAshHeap`
  (inferior/basic version, starting life, free; it is a MOVE so it can act); retainer →
  `enterPermanent` onto the acting minion at cost 0.
- LSJ 20071014 (Khazar's Diary): not an ally/retainer handler, never offered.
