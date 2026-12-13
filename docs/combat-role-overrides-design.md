# Continuous combat-role overrides — Deep Song and Nar-Sheptha

## 0. Printed text and settled interactions

Deep Song (100515), superior:

> Frenzy. Ⓓ Enter combat with and lock a vampire. The target vampire is
> considered the acting minion during that combat.

Nar-Sheptha (101264):

> Unique wraith with 1 life. While this vampire is in combat, you get +2
> hand size, and the opposing minion is considered the acting minion.

Three official answers define the work:

- **ANK 20200702** (Deep Song): its lock and enter-combat effects are
  simultaneous, and both are lost when Obedience ends the action in the
  earlier about-to-enter-combat window.
- **ANK 20211022** (Deep Song / Nar-Sheptha): Nar-Sheptha applies when the
  combat starts, after Deep Song, so the later continuous effect wins. In
  the ruling's example V2 rushes V1 with Deep Song; V2, not V1, is acting
  while V1 carries Nar-Sheptha.
- **ANK 20211022** (Nar-Sheptha): when the retainer burns, its continuous
  effects stop after that strike resolution; the controller discards down
  and the ordinary acting-minion rule applies again. If Deep Song is still
  underneath, its inversion is the rule to which the combat returns.
- **LSJ 20030530**: a Psyche! combat is new, not a continuation. The first
  combat's hand-size effect ends and hands reconcile before the next one
  applies its effect again.

Rulebook p. 7 requires an immediate draw or discard whenever hand size
changes. Rulebook pp. 30 and 32 put the acting minion first for strikes,
additional strikes and presses (also `docs/impulse-design.md` §10).

## 1. Layers, not a second action-frame flag

`ActionFrame.invertCombatRoles` remains the announcement-time Deep Song
layer. The roles it gives the rush are the combat's **base roles**. A new
optional `CombatFrame.roleBase` records those four ids/seats; it is not a
second physical-combatant field and does not change `rushBy`.

`PermanentStatics.combatRoleOverride` describes a continuous, later layer.
Its source is an attachment on either base combatant. The card names the
minion OPPOSING THE BEARER, so the layer is absolute, not a toggle: the pair
is exchanged only when the bearer is the base acting minion. A bearer who
blocked, was rushed, or rushed with Deep Song faces a minion that is acting
already, and only the hand size applies. `roleOverride` records the active
source's card id, bearer and controller, all serializable.

This makes the example deterministic:

1. ordinary rush base = actor/target; Deep Song base = target/actor;
2. Nar-Sheptha on the base acting minion exchanges that base; on the other
   combatant it changes no role;
3. burning it removes only Nar-Sheptha's exchange, restoring Deep Song's
   base when that was the underlying effect.

The engine finds the static, not the card name, so this is a primitive and
not a Nar-Sheptha branch in the combat loop.

## 2. Reconciliation and per-side state

`pushCombat` and its callers always build a combat in its BASE roles,
because their riders are positional: a rush's credits are the rusher's and a
block's are the blocker's. The layer is laid over the finished frame at the
next settle boundary, before anyone gets a decision. There
`syncCombatRoleOverrides` re-derives the attachment source. If it vanished, moved, or changed
controller, the old layer is undone before the current one is applied.
This covers burning, contests and attachment movement without a list of
special cleanup events.

A role change is not permission to reinterpret old side-table entries as
belonging to the other physical minion. The swap therefore exchanges every
`{ acting, opposing }` record in the frame (including nested side tables)
and every explicit `side` / `from` role marker. `roleBase` and the queued
next combat are excluded. A step nobody has answered yet asks the newly
acting side first; one under way keeps waiting for the same physical minion.
The impulse order is rebuilt behind the new acting Methuselah.

**"The blocker" is not "the opposing minion".** Being considered the acting
minion changes the combat roles, not who blocked. Cards about the block
(Clan Loyalty, Ghoul Escort, Backstab, Sniper Rifle, Sforzesco Castle,
Minor Irritation) ask `blockPair(cf)`, never `cf.opposing`.

The hand-size grant shares the source's lifetime rather than merely the
combat's. It is a normal `CombatFrame.handSizeBonus` while active. Losing
the override removes that grant and runs the existing p. 7 discard-down;
ending combat still expires all remaining grants at the single existing
combat-end site. Starting a Psyche! combat creates a fresh frame and grant,
so hands discard/draw between the combats and draw again at the new start.
Save/load needs no transient cache: base, active source and grant are all
ordinary state and reconciliation is idempotent.

## 3. Obedience stays before success effects

No new timing path is needed. Obedience is legal in action state C against
an unblocked rush whose actor is younger. Its `endAction` resolves before
`applySuccessEffects`; consequently `queueSuccessfulRushCombat` never runs,
so there is neither a target lock nor a queued combat. The regression test
must play Obedience itself, not cancel Deep Song as a card, and must assert
both absences.

## 4. Tests

`tests/cards/library-verify-wave-252.test.ts` covers:

- Deep Song + Obedience: no lock and no combat; the unblocked control has
  both.
- Nar-Sheptha over an ordinary combat and over Deep Song, including who is
  asked first and a save/load in the overridden state.
- Burning Nar-Sheptha: role and +2 hand size end, with the underlying Deep
  Song inversion restored in the combined case.
- Nar-Sheptha on a blocker and on a Deep Song rusher: no role changes.
- A rush's own credit stays with the rusher; Ghoul Escort and Clan Loyalty
  still find the blocked minion and the blocker; a cancelled combat ends +2.
- FBI Special Affairs Division [ANK 20180913-2].
- Psyche!: discard/draw at the first combat's end and a fresh +2/draw at the
  second combat's start; no permanent bonus outside combat.
- Nar-Sheptha's printed 1 life, unique wraith data and Banu Haqim/cost
  requirements remain covered by the existing printed-metadata and clan-icon
  suites.

The priority-master cases in the same wave are independent scenario checks:
The Labyrinth's controlled-Nosferatu-only stealth grant, Rebel's real second
block/turn reset, Slum Hunting Ground's real `huntingGround` subtype on the
played card, and Vessel in torpor plus bearer-controller choice on a stolen
vampire.
