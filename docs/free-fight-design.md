# Free Fight (100789): trading the combatant

"Only usable before range is determined. [san] Lock this Blood Brother and any
number of ready unlocked members you control of this circle. Once each round
before range is determined, or whenever your combatant leaves the ready region,
you may choose one of these ready Blood Brothers to become the combatant
instead (and combat continues). [SAN] As above, and each of these Blood
Brothers gets an optional press this combat."

## Verdict (rules-judge, Opus, 2026-12-25)

- SURE: a locked combatant may play it (the lock does nothing); zero other
  Brothers is legal (LSJ 2005-10-06).
- SURE: the swap before range happens inside the same step; round and range do
  not restart. A swap after leaving the ready region continues the same round.
- SURE: whole-combat effects stay; what belongs to the replaced vampire stays
  with that vampire (LSJ 2007-01-05); per-vampire limits are per vampire.
- SURE: [SAN] gives one press to every Brother of the group, the player of the
  card included.
- UNSURE, built as suggested, **waiting for the owner** (hard-cases.md):
  effects the opponent already applied to the replaced vampire stay with that
  vampire; for the ACTION the original vampire stays the acting minion.

## Build

- Brothers are picked before the play (`prePlayPicks`, `params.chosen`).
- `CombatFrame.tagTeams` holds each played Free Fight; `tagStash` holds the
  side values of a swapped-out combatant, so they return with that vampire.
- `replaceCombatant` builds a silent seed frame (`pushCombat(..., seedOnly)`)
  for the newcomer's opening values, merges the newcomer's side of every
  acting/opposing field, and applies printed combat-start grants on a first
  entry only.
- Before-range swap: a `useAbility` option `ability:Free Fight:<card>:<minion>`,
  once per round per card.
- Leaving the ready region: an optional choice raised by `notifyCombatLeave`.
- `actionFrame.acting` is not changed.
