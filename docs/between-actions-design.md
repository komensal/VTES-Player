# Between two actions of another Methuselah's turn

## Why

Heidelberg Castle, ruling [ANK 20210608]: "Can be used between two actions
during another Methuselah's turn." The engine offered in-play abilities to a
non-active seat only inside actions, combats and unlock/influence windows.

## What

- A new window id, `turn.betweenActions`.
- `ActionAnnounced` sets `TurnFrame.betweenDue`. The next time the turn frame
  is on top again (the action and all it raised are over), every other seat
  (prey first) with a usable ability in that window is queued in
  `TurnFrame.betweenQueue`.
- The head of the queue gets a decision: its abilities, or decline. A head
  with nothing left to use is dropped. Then the active seat's menu returns.
- No card usable → no decision at all, so ordinary games are unchanged.

## Scope

Only abilities that test for the window see it (today: Heidelberg Castle).
It opens after each action of the minion phase, including the last one before
the phase ends. It does not open before the first action (there are not yet
"two actions" to be between), nor during Madness Network's extra phases.

`src/ai/ml-agent.ts` `WINDOWS` is left alone: it fixes the value-net input
size, and an unlisted window encodes as "none".
