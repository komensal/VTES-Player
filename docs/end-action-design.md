# Ending an action early

*Change of Target (100323), Mirror Walk (101223), Obedience (101309),
Delaying Tactics (100519), Faceless Night (100687).*

## 1. The cluster

Four cards stop an action that is already underway, before it would
resolve, and three of them add the same rider — *and that minion cannot
do it again this turn*. Faceless Night joins them because it is the last
of the fail-block family (`docs/fail-block-design.md` named Fever Pitch,
Faceless Night and Mirror Walk as its leftovers) and it fires at the same
moment: **before action resolution**, on the blockers who failed.

| Card | Type | What it does |
|---|---|---|
| Change of Target | Action Modifier | blocked, before block resolution: unlock this minion, the action ends unsuccessfully, no repeat this turn |
| Mirror Walk `[THA]` | Action Modifier | as above but **locks the blocking minion**, and does not unlock the actor |
| Obedience `[dom]` | Reaction | about to enter combat with an acting *younger* vampire: unlock the actor and end the action, no repeat. `[DOM]`: do not unlock |
| Delaying Tactics | Reaction | cancel the referendum, unlock the acting vampire, return the political card, no repeat **by any of that Methuselah's minions** |
| Faceless Night `[OBF]` | Action Modifier | minions who attempt to block **and fail** become locked before action resolution |

## 2. The rulebook rules three of these, and one ruling changed the code

**Change of Target** (p. 47):

> Since the action ends before the block resolution, the blocking minion
> is **not locked for blocking**. If the blocking minion was locked and
> had used a wake effect to block, they remain locked.
>
> If the acting vampire was performing a **mandatory** action (such as
> hunting because they had no blood), they are **"stuck"**. They remain
> unlocked but cannot perform any action.

**Mirror Walk** (p. 49):

> Not replacing the card works the same way as if it was counting against
> your hand size […]
>
> **Contrary to Change of Target, Mirror Walk explicitly locks the
> blocking minion** before [the action ends].

**Faceless Night** (p. 48):

> If a minion attempts to block and fails, they can still play reaction
> cards such as a Deflection. **They become locked only once the action
> resolves** (either because it is successful, or because it is blocked).
>
> Faceless Night does **not lock retroactively** minions who previously
> attempted to block.

That last sentence is the one that changed the implementation. The obvious
build — fold the event log for `BlockFailed` on this action and lock them
all at resolution — is **wrong**: a minion that failed *before* the card
was played is not locked. So the frame records failures only from the
moment the card resolves, and the log is not consulted.

## 3. `endAction()`

```ts
endAction(args: { unlockActor?: boolean; lockBlocker?: boolean }): void
```

Three things at once, and the ordering matters:

1. **The pending block attempt is cancelled, not failed.** That
   distinction already exists (`BlockAttemptFrame.cancelled`, built for
   Dawn Operation) and it is exactly what p. 47 describes: the blocker is
   not locked *for blocking*. `failBlockAttempt` would write `cannotBlock`
   and lock them; a cancelled attempt does neither.
2. `af.step = "blocked"` — the existing unsuccessful path (`failAction`),
   so no cost is paid and no effect runs.
3. The card's own extras: `unlockActor` (Change of Target, Obedience
   basic) and `lockBlocker` (Mirror Walk, the one difference p. 49 calls
   out by name).

"If the blocking minion was locked and had used a wake effect, they remain
locked" needs no code: cancelling an attempt does not unlock anybody, and
the blocker's locked state predates the block.

## 4. "…cannot perform the same action again this turn"

New: **`MinionState.cannotRepeat`** and **`SeatState.cannotRepeat`** —
lists of *action keys*, cleared on `TurnBegan` beside the other
per-turn records.

The key is `actionKeyOf(af)`: the **card name** for an action announced by
a card, and the **`ActionKind`** otherwise (`bleed`, `hunt`, `cardEffect`
…). That is what "the same action" means: playing a different card is a
different action, and bleeding again is the same one.

Delaying Tactics is the seat-scoped version — "minions controlled by the
acting Methuselah cannot perform the same political action again this
turn" — which is why the list exists in both places.

Gates go where the options are enumerated: the built-in action list
(bleed/hunt/…) and the action/political card compilers.

### The "stuck vampire" ruling falls out of the model

A 0-blood vampire **must** hunt (p. 21), so hunting is its only legal
action. Change of Target unlocks it and bars it from hunting again this
turn — so it is unlocked with no legal action at all, exactly as p. 47
describes. Nothing implements "stuck"; it is what the two existing rules
produce together, and there is a test asserting it.

## 4a. What the key is, and what an ended action closes (wave 256)

The key above was only asked for bleed, hunt and card actions, and every
card in play shared the one key `cardEffect`. Change of Target's rulings
make it exact — `actionKeysOf(af)`:

| action | key | ruling |
|---|---|---|
| action card from hand | card name | LSJ 20060522 |
| action of a card in play | `inPlay:<copy>` | LSJ 20080725 |
| rescue / diablerie | kind + target | RTR 19950509, LSJ 20080710 |
| equip from a minion | one per equipment | ANK 20200502 |
| leave torpor, bleed, hunt | the kind | |

`barredRepeat` in the engine filters the options no enumerator asks about.
A mandatory bleed that is barred makes the minion stuck (LSJ 19980112).
"If blocked" means a block that currently succeeds (LSJ 19980224), except
for modes that add stealth first (Mirror Walk, its own item). Once an
action is ended the block attempt resolves with no further impulse
(LSJ 20010803-1).

The rulebook's general "once per turn per copy in play" is a separate,
central filter (docs/once-per-turn-actions-design.md).

## 5. Faceless Night: locking failed blockers

`ActionFrame.lockFailedBlockers` is set when the card resolves, and from
that point every `BlockFailed` on this action appends to
`ActionFrame.failedBlockersToLock`. They are locked at **action
resolution**, whichever way it goes (p. 48: "either because it is
successful, or because it is blocked") — so the same place
`notBlockPenalties` are charged.

Not retroactive, and not read off the event log: see §2.

## 6. Mirror Walk's replacement

> "Do not replace until your next discard phase."

`delayedReplace` had `"unlock"` and `"afterAction"`; this is a third,
`"discard"`, with its own counter (`SeatState.delayedDrawsDiscard`)
flushed as the discard phase opens — before the discard-down check, so
the hand is back to normal size when it is measured. That reproduces the
p. 49 ruling's description ("a hand size of 6 until your discard phase")
without modelling hand size at all.

## 4b. Obedience before a queued follow-up combat (v0.15.12)

"Can be played by an unlocked older vampire to avoid a new combat queued
after a preceding combat, if the opponent is still the acting vampire"
[LSJ 19991025], and "cannot be played if the opponent is not the acting
vampire, for example if a slave took his place" [ANK 20171212].

Queued follow-up combats used a special `obediencePreCombat` answer choice
that bypassed the ordinary card-play pipeline: it checked any Discipline
rather than Dominate, offered both modes regardless of level, ignored
that the vampire was locked, raised even when the queued combat's acting
side was not the action's acting vampire, never consumed the card, never
recorded the NRA bar, and re-raised the same choice after a decline.

The engine now pushes a `PreCombatFrame` (window `action.preCombat`,
`docs/options` WindowId) when a `pendingFollowupCombat` is about to start
and a real reaction option exists. `compileModifierOrReaction` enumerates
the `beforeCombatWithYoungerActor` modes there through `makeOption`, with
the full gates: acting minion of the action, ready unlocked older vampire,
Dominate level, card not already played, and blood cost. Passing pops the
frame and starts the queued combat; playing Obedience goes through
`playCard` (cost, CardPlayed, as-played window, replacement) and
`endAction` cancels the queued combat. After the reaction settles the
frame is popped when the pending combat is gone (it is also popped when a
combatant has left play). `endAction` itself clears queued follow-up
combats, and the old choice hook is removed.

## 7. Rulebook citations

- p. 21 — a vampire with no blood must hunt (the "stuck" ruling's other half).
- p. 24 — one political action per vampire per turn.
- p. 25 — the acting minion locks at announcement; block attempts (state B).
- p. 27 — a blocked action does not resolve, and its cost is not paid.
- p. 37 — "you receive by default one discard phase action".
- p. 47 — the Change of Target ruling quoted in §2.
- p. 48 — the Faceless Night ruling quoted in §2.
- p. 49 — the Mirror Walk ruling quoted in §2.

## About to enter combat with an ally (Gift of Sleep, v0.17.29)

`endAction.beforeCombatWithAlly` is played by either combatant: in a block
attempt that would succeed, in state C of a successful rush, or in the
pre-combat window of a queued combat (now also opened for the ACTING
vampire when the opposing minion is an ally). The ally is locked by the
card; a blocking vampire is not locked, because the attempt is cancelled.
