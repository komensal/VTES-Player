# Coordinate Attacks — a follow-up combat joined from outside (built v0.16.37)

Card (100423, combat, [san]): "Requires a ready unlocked Blood Brother of the
same circle as another one you control in combat. [san] Only usable at the
end of a round if the minion opposing the Blood Brother you control is still
ready and combat is about to end. After this round, this Blood Brother locks
and enters combat with the opposing minion. The first round of combat, the
opposing minion cannot play any strike cards. [SAN] As [san] above, and this
Blood Brother gets an optional maneuver on the first round of combat."

Rulings: RTR 20030519 (played after the presses are handled; playable if the
round ends prematurely); group Circle LSJ 20020609 (no designation = a circle
of one).

## Reading

The player is a Blood Brother NOT in the combat ("another one you control in
combat" is the combatant). "This Blood Brother" is the player. The old stub
was a plain maneuver played by a combatant.

## Pieces (all reuse the existing follow-up-combat path)

1. Spec effect `coordinateAttacks { maneuver? }` (window `combat.endOfRound`).
   Mode usable `byOutsideUnlockedVampire` -> enumerated in the outside-vampire
   loop of compile.ts; that loop adds the card's own gates: player and
   combatant both Blood Brother, same `vampireCircle`, combatant controlled by
   the player's seat, foe still ready, `!willContinue`, no combat already
   queued. The combatant rides in the option id (`target`, p. 25). Not gated on
   `endedPrematurely` (RTR 20030519).
2. Play pushes `AfterCombatRider coordinateAttacks`; `startNewRound` removes it
   ("after this round" never came).
3. After the frame pops: if the player and foe are still ready and no other
   combat is waiting, lock the player and `queueFollowupCombat(player, foe,
   riders)`. `pendingFollowupCombat` gained `riders` (RushRiders), handed to
   `pushCombat`.
4. Riders: `firstRoundManeuver` ([SAN], into `firstRoundCredits.acting`) and
   `noOpposingStrikeCardsFirstRound` -> `CombatFrame.noStrikeCardsFirstRound`,
   read where `noStrikeCards` is, with `round === 1`.

Tests: tests/cards/library-verify-wave-420.test.ts (every condition
break-checked).
