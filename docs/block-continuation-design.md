# "Continue the action as if unblocked" and the action card

Ruling LSJ 20070808-1 (group G00099): for an action taken with a card, the
continuation moves the card from the ash heap back to limbo; if the card
is not in the ash heap, the action cannot be continued. Rulebook p. 27:
a blocked action's card is burned and then the block is resolved, so the
condition also binds effects used "before block resolution" (rules-judge,
2026-12-13).

## One helper

`actionCardContinuable(state, registry, action, when)` in
`src/engine/derived.ts`. An action without a card always passes.

| `when` | asked by | refused when |
|---|---|---|
| `beforeBlockResolution` | Crypt's Sons, Wamukota | card is removed when burned (Reinforcements), is already in play, or would go on the actor (Swarm) |
| `beforeActionResolution` | "strike: combat ends, the action continues" riders | removed when burned, or already in play |
| `afterResolution` | Ambulance, Go-getter, Shadow Boxing, the engine's continuation | not in the acting seat's ash heap |

The engine holds a blocked action's card aside until resolution, so the
first two ask whether it WOULD reach the ash heap.

## Back to limbo

A continuation after resolution takes the card out of the ash heap
(`CardLeftZone`, `ActionFrame.cardBackInLimbo`) and files it there again
when the continued action finishes, unless it entered play or returns to
hand. Before this the card stayed in the ash heap while also entering
play, and an Ambulance continuation filed it twice.

## Also

- Crypt's Sons and Wamukota are offered only while the block would
  succeed: "if this minion is blocked".
- Wamukota: `permanent.lockToContinueBlocked`. The only cost is his lock,
  so torpor does not stop it [LSJ 20011022].
- Shadow Boxing superior was offered at any point of an action; it now
  waits for the after-resolution window of a blocked action, after a
  combat from the block, with the blocker not ready.
- A torpid acting vampire may play Go-getter and Shadow Boxing
  (rules-judge 2026-12-13, rulebook p. 34 and the Freak Drive note p. 50).

## Not built here

Massassi's Honor (it moves the action card onto itself) is still a stub;
once built, "already in play / not in the ash heap" covers it, provided it
holds the card where the helper can see it.
