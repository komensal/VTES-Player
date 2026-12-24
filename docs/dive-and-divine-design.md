# Dive into Madness and Divine Sign (wave 447)

Both specs were `+1 stealth` stubs (3.562, 3.566).

## Dive into Madness (100562)

"+1 stealth action. [dem] This vampire gets superior Dementation [DEM] until
the end of the turn and unlocks. [DEM] Put this card on this vampire. This
vampire gets +1 bleed. Older vampires can burn this card as a Ⓓ action. A
vampire can have no more than two Dive into Madness."

- The superior text does not say "as above": the two modes are separate.
  Basic grants superior Dementation until end of turn and unlocks, and puts
  nothing in play. Superior attaches the card (+1 bleed).
- Basic: new effect `actorSuperiorUntilEndOfTurn` writes
  `MinionState.superiorUntilEndOfTurn`; `ownDisciplines` reads it as a
  grant at level superior; the end-of-turn sweep clears it. `unlockActor`
  does the unlock.
- Superior: `attachSelf { bleed: 1, maxCopies: 2 }` (new field: the old rule
  was one copy per bearer by tag). `vulnerableTo.who.olderThanBearer` (new)
  offers the Ⓓ burn only to a vampire with greater capacity than the bearer.
- PIB 20130311 ("[dem] can be played by a vampire with superior Dementation")
  is the ordinary level rule: superior includes basic.

## Divine Sign (100566)

"+1 stealth action. [nec] Ⓓ Choose any minion, put this card on this acting
minion, and unlock this acting minion. This minion gets +2 intercept against
the chosen minion. The chosen minion can burn this card as a Ⓓ action. A
minion can have only one Divine Sign. [NEC] As above, and if this minion
blocks the chosen minion, their controller plays with an open hand during the
resulting combat."

- `putInPlayOnTarget { onActor, includeActor, unlockActor, onePerBearer,
  directedIfOther }`: the card sits on the actor, the chosen minion is
  `entry.chosenMinion`. `includeActor` (new) lets the actor be its own pick;
  `onePerBearer` now reads the ACTOR when `onActor` (it read the chosen one).
- +2 intercept against the chosen minion is the existing `watchChosen`
  static (Canopic Jar), already read by `uncappedIntercept`.
- The chosen minion's burn action is `vulnerableTo.who.chosenOnly` (new).
- [NEC] open hand: `openHandWhenBlockingChosen`, derived in `openHandsFor`
  from a live block combat, never stored.
