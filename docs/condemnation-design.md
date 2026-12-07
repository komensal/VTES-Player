# Condemnation: Betrayed / Doomed / Languid / Mute (100397-100400)

Wave 176. One card shape, four riders. Each prints `+1 stealth action.
Condemnation.` and two printed versions per discipline:

* **Lock half** (`[ser]` Betrayed, `[obf]` Doomed, `[pre]` Languid, `[chi]`
  Mute): `Ⓓ Lock a younger vampire.` -> mode `variant: "lock"`, a
  `lockVampire` with `youngerThanActor` (a torpid vampire is a legal target:
  "a vampire", not "a ready vampire"; locking it is a no-op).
* **Attach half** (`[dai]`, basic and superior `[DAI]`): `Requires an
  infernal vampire.` -> new `CardMode.requiresInfernal` (checked in
  `canPlayMode`; the card-level `requiresInfernal` would wrongly bar the
  lock half). `Put this card on a ready minion` -> `attachSelf` (target
  `anyMinion`, ready, directed by p. 25 when it is another Methuselah's);
  Mute says "ready vampire". `Burn all other condemnation cards on this
  minion` -> new `attachSelf.burnsOthersWithTag` ("Condemnation"), applied
  in the engine before the new card lands. `stacks: true` so a second copy
  of the SAME card replaces the first instead of being un-targetable.
* `attachOnSuccess` now receives the play params and picks the mode by
  `variant` (two modes share the level `basic`).

## Statics

| Card | [dai] | [DAI] adds |
|---|---|---|
| Betrayed | `bleedActionBloodTax: 1` (read in `bleedAnnounceTax`; an ally cannot pay, so it is a bar) | `unlockBurnLibrary: 1` (controller's unlock phase) |
| Doomed | `stealth: -1` | `blockedOwnPoolBurn: 1` (in `chargeBlockedPoolTolls`, a penalty) |
| Languid | `strength: -1` | `cannotPress: true` (both ways, via `pressDirectionBarred`) |
| Mute | `votes: -3` (clamped at the tally, ANK 20251125 / LSJ 20050221-2; votes not ballots, PIB 20110802) | `burnBloodAfterReferendumPass: 1` (in `closeReferendumAftermath`) |

## Interpretation recorded (rules-judge, 2026-12-07)

"After a referendum passes" fires for ANY referendum that passes, whoever
called it: political (in `closeReferendumAftermath`) and blood hunt (V5
glossary + p. 35: a blood hunt is a referendum), both through
`burnBloodAfterReferendumPass`. Guru's hook is not the model (it needs
"calls a referendum"). Tests: `tests/cards/library-verify-wave-176.test.ts`.
