# Hall of Hades' Court and the Laibon Kholo titles

## Kholo titles (Akunanse, Guruhi, Ishtarri, Osebo)

One sentence per clan, one factory (`laibonKholoSpec` / `laibonKholoHandler`
in `cards.ts`). A torpid vampire is not offered the card ("locked" is fine).

## Multiplier (`doubleCallerVotes`)

`ReferendumFrame.doubledVotes` names the acting vampire. `voteMultiplier`
is applied in the tally (both directions) and in the early-decision check,
so only that vampire's casts count twice, not the calling card's vote.
Offered once per referendum, to a ready unlocked vampire other than the
caller. Card effects that read `votesByMinion` see the undoubled counts.

## Cancel a reaction during polling

`cancelPlayed` gains `pollingOnly`, `playerLacks` and `anySeat`. During
polling the action frame is gone, so the calling vampire stands for the
acting one.
