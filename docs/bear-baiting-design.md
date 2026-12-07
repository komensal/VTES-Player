# Bear-Baiting (100144) — crypt-top cost contest

Printed: "Requires a ready anarch. Only usable when an older non-Anarch vampire
successfully blocks. Compare the costs of the top cards in your crypt and the
blocker's crypt and shuffle both. If yours is younger, this anarch takes 1
unpreventable damage (and combat occurs as normal). Otherwise, cancel the combat
and place this card on the acting anarch. This anarch gets +2 bleed when bleeding
the blocking vampire's controller."

The old spec (`prevent 2` + unconditional limited `modifyBleed 2`) did none of this.

## Primitive

`cryptTopContest { damage, attachBleed }`, offered in the same window as
`cancelBlockCombat` (first window of a block-produced combat, acting seat).

- Gate: blocker is a vampire, not an anarch, older (capacity) than the actor;
  BOTH crypts non-empty (RTR 20000501, LSJ 20070411-2).
- Resolution: compare capacity of `crypt[0]` of each seat, THEN `CryptShuffled`
  for both. Strictly smaller = "younger" -> 1 environmental unpreventable damage
  to the actor (RTR 19970630), combat goes on (Change of Target stays legal,
  LSJ 20040312). Equal or older -> `cancelCombat("actionBlocked")` (action is
  still blocked: Mask of a Thousand Faces cannot continue it, Crypt's Sons /
  Momentary Delay can — LSJ 20090322, ANK 20181003, LSJ 20010803) and the card
  attaches to the actor with a conditional +2 bleed whose `targetSeat` is the
  blocker's controller.
