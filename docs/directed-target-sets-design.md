# Directed actions with a set of Methuselah targets

Status: **design + implementation, verification wave 240 / v0.14.52**.

Cards: Celestial Harmony (100313), Marked Path (101169), Poison the Well of
Life (101407), Vaticination (102093), Shadow Cast (102280).

## 1. The missing model

`ActionFrame.target` and `targetPermanent` correctly describe a bleed, rush or
single-card action, but cannot describe these printed actions:

- Celestial Harmony `[AUS]`: all Methuselahs are chosen;
- Poison the Well of Life `[QUI]`: burn all hunting grounds controlled by
  other Methuselahs;
- Vaticination: look at each Methuselah's hand, including the actor's.

That also makes the shared sentence on Marked Path and Shadow Cast —
"during an action directed at the same Methuselah (or same set of
Methuselahs)" — untestable beyond a singleton. This is an action-kernel gap,
not a Shadow Cast-only comparison exception.

## 2. Serializable target sets

Add optional **`targetSeats: SeatId[]`** to `ActionFrame` and
`ActionAnnounced`. The array is the complete set fixed at announcement,
including the acting Methuselah when the card chooses them (Celestial Harmony
superior and Vaticination do). The existing `target` remains the primary
external target for old readers and old saved games; singleton announcements
need no array. Add the same public set to `PlayerView.action`.

Add optional **`targetPermanents: CardInstanceId[]`** beside
`targetPermanent`, for an action whose announced targets are several cards.
Poison the Well of Life superior records every hunting ground selected at
announcement. Resolution re-checks that each announced card remains in play;
it does not burn a replacement or newly played card.

`defendersFor` uses every external seat in `targetSeats`, with the singleton
fallback. A bleed redirect (`TargetChanged`) changes the set to the new
singleton target and reopens blocks as before. Action sequencing remains the
ordinary acting-player/defenders/clockwise order.

## 3. Marked Path and Shadow Cast — LSJ 20100527

The attachment records **`againstSeats`** when it enters play, while
`againstSeat` remains for old saves and Spying Mission's existing singleton
reader. The burn ability compares complete sets, not just `af.target`.

LSJ 20100527 directly answers the self-inclusion question: if either set
contains the controller of the vampire carrying Marked Path/Shadow Cast,
remove that controller before comparing. Its Marked Path example expressly
allows an original `{A, B}` action to match a later `{B}` action when A is the
bearer’s controller. Comparison therefore normalizes both sets by removing
the current bearer controller, deduplicating and sorting. Different external
sets do not match; undirected actions never match. Confidence: **SURE**, from
the ruling itself, with no extrapolated exception.

The ordinary p. 26 stealth-needed gate still applies. Marked Path basic burns
for +1 stealth and superior for +2; Shadow Cast burns for +1. Both attach only
after a successful directed action in the existing after-resolution window.
An ordinary successful rush previously reached that window before its combat,
which violated G00006. It now enters the existing `pendingSuccessCombats`
queue with its riders, role inversion and continuation marker; the queue drains
before `ActionResolved` and before the after-resolution probe, without paying
success costs twice. Psyche can queue another combat during that wait, and the
action remains alive until that follow-up combat also ends.

## 4. The three target-set actions

### Celestial Harmony

The basic target is chosen in the play option at announcement (rulebook p.
25), not by a later seat picker. On resolution the chosen Methuselah selects
the one card to keep hidden and shows the rest. Superior fixes all standing
Methuselahs, including the actor, as the target set and asks each owner in
turn. Empty and one-card hands show nothing; no card is discarded.

### Poison the Well of Life

Extend `actionOnPermanent` with `what: "huntingGround"` and an `all` form.
Basic offers each other Methuselah's hunting ground. Superior offers one play
containing every such ground and no own ground. Both modes have the printed
+1 stealth. The primitive burns every announced target still in play and lets
all targeted external controllers attempt blocks.

### Vaticination

The action has the printed +3 stealth and targets every standing Methuselah,
including the actor. On success, one `CardsRevealed` event records every card
in all those hands for the actor, then the actor chooses one card from the
combined hands. Its owner replaces it normally. PIB 20121031 says the
replacement is not seen, so no later reveal event is emitted for the drawn
card.

## 5. Verification shape

Wave 240 asserts the target arrays in announcements and serialized
attachments, every eligible defender and a non-target defender exclusion,
self-inclusive/self-exclusive sets, the LSJ 20100527 positive and negative
comparisons, both Marked Path stealth amounts, both Poison modes and their
negative space, Celestial Harmony's announcement-time target and self-inclusive
superior, and Vaticination's cross-hand discard plus PIB 20121031 replacement
boundary. Existing after-resolution and Celestial Harmony tests remain as
regression coverage, with the old resolution-time target-picker assertion
corrected to p. 25.

Official sources: cards' current raw text; LSJ 20100527; PIB 20121031; G00006
(PIB 20150915, LSJ 19981028, ANK 20190425); rulebook pp. 7, 25 and 26.
