# Taste of Vitae: combatant identity at end of round

Status: IMPLEMENTED (v0.14.46, wave 234).

## Official constraints

Taste of Vitae is playable only at the end of a round, not by a vampire being
burned or going to torpor, and only once per round. It gains blood equal to
the opposing vampire's blood lost to damage that round.

The direct rulings add that it cannot be played against an ally
(**PIB 20121028**), remains legal after presses and after a premature round
end (**RTR 20001020**, **LSJ 20001024**, **RTR 20030519**), can share the
end-of-round impulses with Telepathic Tracking and Psyche!
(**LSJ 20021113**, **ANK 20191219**, **ANK 20180910-1**), and remains legal
if the opposing vampire was burned (**LSJ 20031201-2**).

## The missing fact

Checking only `findMinion(cf.opposing)` cannot implement both the ally ban
and the burned-vampire permission: a burned combatant is no longer on the
board, and a burned ally must not become legal merely by leaving play.

The combat frame therefore records `combatantKinds` at `pushCombat`, while
both minions are present. The `gainOpposingBloodLost` option gate reads the
live kind when available and falls back to that snapshot after a burn. The
field is optional only for compatibility with previously serialized frames;
new and replayed combats always populate it.

No sequencing change is needed. Presses already precede `combat.endOfRound`,
and that window already remains open after Majesty and after Psyche! queues
the next combat. The existing `bloodLostThisRound` tally remains the source
of the payout: card costs and other non-damage blood loss are excluded.
Wave 234 adds the positive and negative scenario assertions for each clause
and ruling rather than changing those settled parts.
