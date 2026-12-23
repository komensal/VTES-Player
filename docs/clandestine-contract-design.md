# Clandestine Contract (100355)

Status: BUILT (0.16.10). Rebuilt whole after the 2026-12-23 audit found a
stub (+1 stealth only, no requirement, no attach, no combat, no grant).

Printed: "+1 stealth action. Contract. Requires an Assamite with capacity 5
or more. Ⓓ Enter combat with a minion and put this card on the target
minion. This Assamite is chosen for this contract. This Assamite can enter
combat with the attached minion as a +1 stealth Ⓓ action."

Rulings: ANK 20220910 (the putting-in-play action and the granted one are
different actions); LSJ 20080604 / G00138 (the granted action counts as an
action requiring the printed clan).

## Build

- Spec: `requiresVampire`, `requiresClan: ["Banu Haqim"]`,
  `requiresCapacity: 5`, `poolCost: 1` (paid on resolution, p. 27).
- Effects: `actionStealth 1`, `actionEnterCombat targets: "minion"`, and
  `attachSelf { onRushTarget, chooseActor }`.
- `attachSelf.onRushTarget`: the bearer is the rush's `params.target`, not a
  second pick (sets `bearerFromTarget` without the `anyMinion` enumerator,
  which would also set `noCombat`).
- `attachSelf.chooseActor`: `AttachOnSuccess.chooseActor`; the engine writes
  the acting vampire to `entry.chosen` after the card lands. The existing
  `rushGrant.who.scope: "chosen"` reads it.
- `permanent.rushGrant`: `who { chosen, clan Banu Haqim }`, target bearer,
  stealth 1. Same shape as the Contract master (100420).

A blocked action puts nothing in play and costs no pool (success-only
attach). The card stays its player's even on another Methuselah's minion.
