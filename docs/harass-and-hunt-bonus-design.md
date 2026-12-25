# Harass rush filter, continue-only rush press, steal-hunt bonus

## Harass (100886)
`actionEnterCombat.lockedOrMaxBlood`: target is a locked minion OR a
vampire with at most N blood. Gated at announcement and re-read at
resolution (`ActionFrame.rushMaxBloodUnlessLocked`); a target that no
longer qualifies makes the action fizzle [LSJ 20070411] [LSJ 20090514].
`riders.continuePress` adds to `CombatFrame.pressesContinueOnly`.

## Hunt bonus on a steal hunt
"The hunt bonus applies to non-standard hunt actions, blood comes from the
target of the hunt" [RTR 20030519] [RTR 20180511]. `onHuntSuccess` now
carries `victim`; Harvest Rites' attached bonus takes its blood from it
(capped at what is left). Open: Hospital Food's announced bonus
(`huntBonusBlood`) still comes from the bank — check it with 3.938.

## Rescue by card
"Rescue a vampire from torpor" (Healing Touch [OBE]) targets any torpid
vampire (p. 23); another Methuselah's makes the action directed at them.
