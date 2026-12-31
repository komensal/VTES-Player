# A political action's referendum is part of its resolution

Status: built 2026-12-31. It came out of the Antigravity archetype trial, Bug 13 in
`reports/antigravity-archetypes/notes.md`. Related docs:

- `after-resolution-design.md` (the window);
- `crypt-and-uncontrolled-design.md` §5 (Yawp Court);
- `cancelled-referendum-card.md` and `echo-of-harmonies-design.md` (the calling card).

## 1. What the rules say

- A successful political action calls a referendum, and the referendum is part of the action
  [LSJ 20100112] [PIB 20121028] [LSJ 20011222]. "Only usable after resolution of a (successful) action"
  therefore means after the referendum.
- The political action card is in limbo during the referendum [LSJ 20070927] [LSJ 20050324]. It reaches the
  ash heap when the referendum resolves. That is where Echo of Harmonies finds it in its window
  [LSJ 20020911]. It is not there if Delaying Tactics took it back [LSJ 20050804].
- Yawp Court is the one card that acts "if a political action is successful, before the referendum".

## 2. What the engine did

1. `resolveActionInner` burned the card (it was in the ash heap during polling).
2. It opened `action.afterResolution` (Instantaneous Transformation, Freak Drive and the rest, all before
   the vote).
3. `finishAction` popped the action and only then pushed the referendum.

## 3. The new order

1. **Resolution.** A political action card played from hand (`af.card` is a political action, and there is no
   `af.referendumSource`) is NOT burned. `af.cardInLimbo` marks it. The other exceptions keep their paths: a
   title card held for the referendum, a card returned to hand, a card removed from the game.
2. **`action.beforeReferendum`.** A new window with the action at step `afterResolution` and
   `af.preReferendum` set. It opens only if some seat can play into it. Today that is Yawp Court alone, which
   moved here from `action.afterResolution`. Its queued combats drain as before.
3. **The referendum** is pushed by `callActionReferendum`, ON TOP of the still-open action frame. This is the
   pattern the action's blood hunt already uses (`awaitingBloodHunt`). The action waits with
   `af.awaitingReferendum`. An ambush that took the actor out of the ready region calls none
   [LSJ 20060902]. In that case the card is burned at once.
4. **The card burns at the tally.** It burns when the votes are counted, before `referendum.afterResolution`,
   so Echo of Harmonies still finds it. A cancel (Telepathic Vote Counting, Delaying Tactics) returns it to
   hand from limbo and clears the mark.
5. **`action.afterResolution`** opens when the referendum has left the stack. Then `finishAction` runs: the
   replacement draw, Wake ending, the unlock "after resolution of a successful action" [LSJ 20090216].
6. **A safety net.** If the action ends with the mark still set (a referendum that left the stack some other
   way), `finishAction` burns the card, so it can never vanish.

## 4. Old saves

A save taken in the old `action.afterResolution` window has no `preReferendum` and no `referendumCalled`.
`finishAction` still pushes the referendum after the pop when `referendumCalled` is unset: the old order, for
those saves only. A save taken during polling has the card already in the ash heap and no mark, so it resolves
as before.

## 5. Consequences worth knowing

- During polling an action frame now sits under the referendum, so `ctx.action` is the political action.
  This is the rules' view (the action is still underway). The blood-hunt referendum already ran this way.
- The replacement draw for the political card now comes after the referendum, with the rest of the action's
  tail.
