# Antithesis and Armor of Terra

Owner decision: hard-cases.md "Decided — do next" (3.75, 3.88), batch v0.14.08.

## Antithesis
`putInPlayOnTarget` (directed, any seat), filter: vampire, not Sabbat, capacity ≤ 7
(`targetFilter.maxCapacity`, "less than 8"), torpor allowed ("a vampire").
Statics: `cannotHunt`, `huntBecomesTorpor` + `huntTorporLocks` (the vampire locks, then goes
to torpor), `burnAtBearerDiscardPhase` (swept in the BEARER's controller's discard phase,
not the card player's — unlike `burnAtDiscardPhase`).

## Armor of Terra
[tha] `putInPlayOnTarget` own minion, filter clan Gargoyle + `slaveOnly` (slaves.ts table).
[vis] `putInPlayOnSelf` with `actorClan: "Gargoyle"` (non-slave allowed, LSJ 20011204-2).
[VIS] adds `statics.grantsPrevent`, which opens the existing `preventSelfEachCombat`
ability (spec.permanent, `gated`). All: `treatsAggravatedAsNormalInCombat`, `burnOnTorpor`,
`onePerBearer`. Two modes share level "basic": `putsInPlayOnSuccess` now picks the mode by
whether a target param exists.
