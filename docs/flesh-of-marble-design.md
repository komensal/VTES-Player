# Flesh of Marble — one damage point per simultaneous batch

Status: design + implementation (2026-12-19), batch v0.15.15.

## Rule and ruling

> Only usable before range is determined.
> [pro] This combat, if a damage is successfully inflicted on this vampire in
> a given round, any additional damage inflicted on this vampire in the same
> round is automatically prevented. Aggravated damage cannot be prevented
> this way.
> [PRO] As above, but aggravated damage is prevented this way as well.

[LSJ 20021001]: at superior the controller of the vampire may choose which
one of the simultaneous damage points (normal or aggravated) is **not**
prevented. The ruling explicitly speaks of "which point Flesh of Marble lets
through, choosing from among those points that are all done simultaneously",
so the automatic prevention reduces damage to **one point per round**, not
merely to one damage packet.

## Implementation

`CombatFrame.autoPreventAfterFirst[side]` stays `"nonAgg"` (basic) or `"all"`
(superior). `drainAutoPrevented`:

- once `damageTakenThisRound[side] > 0`, every later preventable packet is
  auto-prevented as before;
- while the tally is zero, all pending packets for that victim in the current
  damage batch are considered together:
  - if any of them cannot be prevented by Flesh of Marble (aggravated at
    basic, or `unpreventable`), every packet it *can* prevent is additional
    damage and is prevented (the unpreventable/aggravated points still need
    their own normal prevention window);
  - otherwise only one point may pass: the first preventable packet is
    clamped to 1 point (the rest emitted as `DamagePrevented`) and every other
    preventable packet for that victim is prevented wholly;
  - when superior and both normal and aggravated packets are simultaneous,
    the engine raises the engine-owned choice `FLESH_OF_MARBLE_ORDER` on the
    victim's controller; the answer applies the same clamp/prevent rule with
    the chosen damage type.

`applyFleshOfMarbleLetThrough` is the single helper both the automatic
single-type path and the choice answer use.
