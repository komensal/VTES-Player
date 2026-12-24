# Extortion (100675) — design note

Reaction, 1 blood. Played by a vampire who blocked, in `action.afterResolution`
(after all combats, G00006). Effects `attachToBlockedActorAfter` ([ser]: entry on
the acting minion with `bearerUnlockSurcharge: 1`) and
`putInPlayForBlockedActorController` ([SER]: seat entry in the acting minion's
controller's play area, `unlockDrain {whose: controller, seatLevelOnly}` burns 1
pool in their unlock phase). `permanent.edgeBurnAll`: any Methuselah holding the
Edge and controlling a copy may burn the Edge to burn all their copies, offered
in every `turn.*` window (card prints no timing; rules-judge UNSURE on timing,
suggestion was "any time", implemented that way — owner may overrule).
Allies cannot pay the extra blood so they do not unlock (rules-judge SURE,
LSJ 20011004). Tests: tests/cards/library-verify-wave-473.test.ts.
