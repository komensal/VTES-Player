# CrimethInc. (100446) — rebuilt whole, v0.16.35

Printed: "Requires an Anarch. Only usable after resolution of a successful
action requiring an Anarch or making this vampire Anarch. [pro] Unlock this
Anarch. [qui] Unlock another ready Anarch. [tha] Put this card in play.
During your minion phase, you can burn 1 pool to unlock a ready Anarch you
control." Before: three `+1 stealth` modes (wrong on every mode).

## Rulings

- LSJ 20070411 — playable on an unblocked action even with no suitable target.
- LSJ 20080603 / LSJ 20050128 — an action requiring a Baron requires an Anarch
  (`requiresSectsExplicit()` already folds a required title into its sect).
- PIB 20150915 / LSJ 19981028 / ANK 20190425 — played after resolution, after
  all combats (`afterResolutionByActor` window).
- LSJ 20011204-3 / PIB 20130704 — multi-discipline: the mode played counts.
- LSJ 20100725 / LSJ 20100303 / ANK 20180817 (Charming Lobby, wave 393) — a
  nested card's requirement is not the Lobby's: only the action's OWN card is read.
- ANK 20180125 (The Red Question) — NOT a "making this vampire Anarch" action.
  The Red Question is a separate (still stub) card; its own item keeps 8175 open.

## Build

- Usable rule `ifActionRequiresAnarch`: the action's own card has
  `requiresSectsExplicit()` ∋ anarch, or `makesAnarch()` (Anarch Secession).
  A built-in action names no card, so never qualifies. Paired with
  `ifActionSucceeded` + `afterResolutionByActor`.
- Effect `unlockOtherSect` ([qui]): one pick before the play (`prePlayPicks`,
  modifiers now have it too) from every Methuselah's LOCKED, READY vampires of
  the sect other than the player — no "you control" is printed here, while
  [tha] prints it, so the contrast is read literally. An unlocked or torpid
  Anarch is not offered (no effect; keeps the AI from burning the card).
- [tha]: `afterResolutionAttach where:"controller"` puts the card in the play
  area; permanent key `unlockSectForPool` (modelled on Metro Underground):
  in the controller's own minion phase, burn 1 pool, unlock a locked ready
  Anarch THEY control; repeatable (the card never locks); needs pool ≥ cost.

## Deviations / open points

- [qui] candidate set is restricted to locked vampires (offering an unlocked
  target would be a legal but pointless play).
- "Another ready Anarch" of ANOTHER Methuselah is offered (literal text).
  Not queued to the judge; if the owner reads "another" as "you control",
  change the filter in `compileModifierOrReaction` (`prePlayPicks`).

Tests: tests/cards/library-verify-wave-418.test.ts, every condition
break-checked (usable rules, sect/ready/locked/other filters, pool cost,
minion-phase gate, sect of the pool-unlock target).
