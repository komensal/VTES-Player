# Cards played against a DECLARED strike (Rötschreck), and Spirit Claws

Built at v0.14.81. Tests: `tests/cards/library-verify-wave-263.test.ts`.

## §1 The window

Rötschreck "can only be played after declaration of a strike, before
resolution. It can be played before or after the opponent's strike is
announced" [LSJ 19990217]. So it lives in two places, never in
`combat.damageResolution`:

- `combat.chooseStrike`, once at least one strike is declared. A handler
  with `readsDeclaredStrike` is offered beside whatever menu the choosing
  seat has, forced strikes included.
- `combat.beforeResolution`. A card played there can give another seat
  something to play (Spirit Claws makes the strike aggravated, and only
  then is Rötschreck usable), so when the cycle is quiet the seat list is
  re-derived and asked again before strikes resolve.

A non-strike effect about to inflict aggravated damage does not open it
[ANK 20220114].

## §2 What a strike "attempts" to do

`aggravatedStrikeVictims()` answers for the whole engine and reaches the
handler through `PlayContext`. It ignores the victim's dodge and combat
ends [LSJ 20011005], immunity [ANK 20200130-1] and a nullification that
only applies at resolution (Soul Burn, Blood Fury). It does respect range
[ANK 20211102], a retainer as the target, and a strike that does no damage.

"Is this strike's damage aggravated?" is one helper,
`strikeIsAggravated`, shared with strike resolution; strength is
`strikeStrength`, shared the same way.

## §3 After the card

The card is attached, combat ends at once with strikes unresolved
[LSJ 20060803], and the lock and torpor wait until the combat is really
over (`CombatFrame.frightened`) [RTR 20020501]. A continued combat drops
the list; a new combat waiting for that vampire skips it [LSJ 20071009].
The card stays either way, so the vampire still does not unlock.

## §4 Spirit Claws

Three modes: `[pro]` aggravates this round's hand strikes (playable until
resolution [RTR 19960112]); `[pro][spi]` also maneuvers; `[PRO][SPI]` is a
+1 stealth action that attaches it. Unique applies to the copy in play; the
combat versions do not contest with it [ANK 20180629].

A card that is both Action and Combat, played in combat, is now handled as
a combat card: before this, its printed cost was never paid.
