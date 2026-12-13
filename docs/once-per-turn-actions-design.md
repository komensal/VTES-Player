# Actions of cards in play: once per turn per copy

Rulebook p. 20: "A minion cannot perform each action via the same copy of a
card in play (including from the minion's own card text) more than once each
turn, even if they unlock."

## Before

Every grant enforced it itself through `grantedActionUses`, keyed by the
effect key. Several enumerators never asked (Guide and Mentor, Filchware's
Pawn Shop, Rise of the Nephtali, library search grants, counter drains,
raids), so an unlocked minion could repeat the action.

## Now

One filter in the engine (`entryActionOptionsFor`):

* a `useEntryAction` option may carry `actionKey` — which of the copy's
  actions it is (absent = the copy's only one);
* dispatch records `{minion, key: actionKey}` in the entry's
  `performedActions`, after the handler announced (so a blocked action
  counts too);
* an option whose `(minion, actionKey)` is recorded on its source is dropped.

The enumerator states the identity and the engine records that same value,
so the two cannot drift. Targets are not part of the identity: the same
action against another target is still the same action.

A handler that offers **two different actions** from one copy must give them
different `actionKey`s, or the first closes both: `mergeGrantedActions`
prefixes the provider index, and each wrapper that appends options names its
own.

`performedActions` is cleared on `TurnBegan`, also on cards attached to
uncontrolled minions (their `grantedActionUses` were never cleared).

The older per-grant `grantedActionUses` checks stay; they are now redundant.
The Red List hunt is not a card and is not covered.
