# Conditional intercept is a live read

Protection Racket prints: “+1 intercept, with an additional +1 intercept if
the acting minion is titled.” ANK 20190416 says that the additional intercept
is gained or lost if the acting vampire changes sect during the action. A
one-time `delta: 2` therefore becomes wrong when a sect-dependent title is
lost or restored.

## Event shape

`InterceptModified.delta` is the unconditional part. Its optional
`conditional` payload carries the amount and the existing serializable
`ModifierCondition` vocabulary (`actingTitled`, `selfTitled`, `actingSect`,
`actingCorrupted`, and the sibling conditions). This is event-sourced state:
no mutable subscription list and no card name in the engine loop.

`uncappedIntercept` already reads the event log for the action. It now adds
each conditional amount only while its condition holds against the CURRENT
board: the event's minion for `self*`, the live action's acting minion for
`acting*`, and the live action target for a pool condition. The initial
`conditionalExtra` snapshot remains correct for bleed modifiers, whose
rulings do not establish this live behaviour; it is no longer folded into an
intercept event's unconditional delta.

This also keeps the other compiled conditional intercepts (The Warrens,
Ministry, and the corruption-based reaction) consistent instead of special-
casing Protection Racket. Existing events without `conditional` are replay-
compatible and unchanged.

## Tests

`tests/cards/library-verify-wave-235.test.ts` checks +1/+2, the requirement
and “when needed” negatives, and ANK 20190416 by changing a titled acting
vampire Camarilla → Anarch → Camarilla: intercept reads 2 → 1 → 2 as the
prince title becomes dormant and returns.
