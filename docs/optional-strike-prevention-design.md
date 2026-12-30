# Prevention carried by a strike, and "may burn" prevention (wave 542)

- **Stunt Cycle** "prevent N damage from the opposing minion's strike during
  this strike resolution": the N is a field of the striker's own strike
  (`preventFoeStrike`), spent in `pushPendingDamage` across the foe's strike
  packets and gone with the strike. Before, it was a `preventDamage` effect
  resolved at the strike choice, with nothing pending: it did nothing.
- **Stunt Cycle** "if the opposing minion has Celerity, he or she can burn 1
  blood to prevent all damage from this strike" (`celerityEscape`) and
  **Superior Mettle** [FOR] "may burn 1 blood to prevent all damage from the
  opposing minion's initial strike" are both options in damage resolution
  (`strikeEscapeOptions`), offered to the victim's controller. The first had
  no reader; the second was taken automatically.
- They reuse the `preventCredit` option kind (ids `prevent:shield`,
  `prevent:celerity`), so the AI's feature list does not change size.
