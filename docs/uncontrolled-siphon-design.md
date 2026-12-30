# Lázár Dobrescu, João Bilé, Katherine Stoddard

Three TWDA crypt abilities that were empty (wave 541).

## Lázár Dobrescu (200819)
"Lázár can move 1 blood from a crypt card in your prey's uncontrolled
region to a vampire in your uncontrolled region as a Ⓓ action."

- `permanent.siphonUncontrolled: N`, offered beside `raidUncontrolled` as
  an entry action of the bearer. Source (prey, at least 1 blood) and
  destination are chosen at announcement; both are re-read at resolution.
- LSJ 19990215: no action without a vampire in the controller's own
  uncontrolled region (the enumeration has nothing to offer).
- A full destination is still offered; the card does not restrict it.

## João Bilé (200707)
- `cannotBlockActors.whileUntitled`: the condition is on the blocker.
- "Actions to put vampires in play": `ActionAnnounced.putsVampireInPlay`,
  from the handler's `putsVampireInPlay(mode, params, state)`. Compiled
  from the effect kinds `becomesVampire`, `commandVampires`,
  `actionEternalMask` and `actionTakeBurnedMinion` (only when the chosen
  card is a crypt card); Abomination sets it by hand. A new card that puts
  a vampire in play by another effect must set it too — Possession
  (101423) and Thin-Blooded Seer (101971) are still stubs (tasks 3.1423,
  3.1968).

## Katherine Stoddard (200764)
`discardFor` with `when: "ownTurn"` and `grant: "redraw"`: any window of
her controller's turn, once each turn, then draw back up to hand size.
