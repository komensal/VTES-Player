# Choosing is targeting: Secure Haven, and a stolen Rutor's Hand (v0.14.84)

## Secure Haven (rulings 8268-8273)
- `attach.inTorporToo`: playable on a torpid vampire (8272).
- "Choosing is targeting" (8269), two halves:
  - **Masters cost 1 more pool.** Pricing reads `params.target`, so a master
    that chooses a vampire must put it there: Piper, Tend the Flock, Toreador
    Grand Ball. The Rack chooses after it is played, so it charges in
    `applyChoice`, only on the choice marked `played` (a control change is
    not a play).
  - **Actions cannot choose the vampire.** Spirit Marionette's
    `lockPreyMinion` and Propaganda's `lockOwnMinion` filter through
    `untargetableBy`. Shattering Crescendo is still to be built.
- Effects of cards already in play cost nothing extra (8271).
- A contested copy sits in `seat.contested`, so torpor does not burn it, and
  winning the contest while the vampire is torpid does not either (8273).

## Stolen Rutor's Hand (ruling 8237, LSJ 20031106)
The bearer's CURRENT controller decides (`bearer.controller`, never
`entry.controller`, which a theft leaves stale on a minion card). The unlock
re-arms at the first `TurnBegan` of that seat after the latest
`ControlChanged` of the bearer, read off the event log.

## Ignoring requirements (Biothaumaturgic Experiment, ruling 7132)
`modesPlayableBy(bearer, true)` always offers the basic version and offers the
superior only to a vampire who has it [LSJ 20100302-1] [LSJ 20080803].
