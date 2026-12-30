# Single-strike strength, and saving a location that is about to burn

(Verification wave 523.)

## `CombatFrame.strengthBonusStrike` (Island of Yiaros)

"+X strength for THAT strike" is neither `strengthBonusInitial` (the initial
strike only) nor `strengthBonusRound` (every later strike of the round). The
field is read by the strength computation, written by
`EngineOps.addStrikeStrengthTo`, and deleted once the strike's damage is
queued (and at the round reset).

## `saveStore` choice (LSJ 20050105-1)

A counter-adding location (`CardHandler.addsLocationCounter`, Church of the
Order of St. Blaise) may act "before it burns" when a location with a blood
store runs empty. `settleBloodStore` raises a `saveStore` choice for the
controller instead of burning, when such a location is unlocked; the answer
locks it and adds the counter, or burns the empty card.
