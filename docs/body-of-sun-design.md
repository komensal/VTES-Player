# Body of Sun [100231] — design note

Printed: `[pro] Strike: 3 aggravated damage if at close range or 1R aggravated
damage if at long range. The same amount of aggravated damage is inflicted on
this striking minion and on all retainers employed by either combatant.`
`[PRO] As above, but this striking minion takes no damage from this card,
although his or her retainers still do.` LSJ 19970801: damage to the striker
is environmental.

The old spec was a bare `maneuver` (wrong card). Now a `strikeDamage` with:

- `longRangeAmount` — amount and the R follow the range at play: close = 3
  non-ranged, long = 1 ranged. `ranged: true` in the spec only makes the
  strike legal at both ranges.
- `sharedDamage: { striker }` — carried onto `Strike.sharedDamage`; resolved by
  `shareStrikeDamage` after both strikes land, when the strike resolves.
  Striker: aggravated environmental damage (`source: null`) unless `striker:
  false` ([PRO]). Retainers (tag `retainer`, with life) of both combatants
  lose `min(life, amount)` directly, like `sweepDemons`.

Judgement (no ruling found): the opponent's retainers are spared if the
opponent dodged this strike (p. 33: a dodge cancels effects on the dodging
minion); the striker's side is never spared. Amount shared is the printed
amount, not the post-prevention amount.
