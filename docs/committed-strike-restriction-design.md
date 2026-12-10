# Committed strikes barred after a weapon maneuver

Status: implemented in verification wave 232.

Immortal Grapple prints: "Strikes that are not hand strikes cannot be used
this round (by either combatant)." [TOM 19951217] settles the interaction:
a minion already committed to a non-hand strike (for example by a weapon's
maneuver) gets no strike.

The engine already has the required no-op declaration path in
`allStrikersChosen`: `strikeParticipant` returns false for a combatant who
cannot strike, and the normal round then receives a declined zero-damage
strike instead of an empty legal-option list. A live weapon commitment now
uses that same path when `handStrikesOnly` bars the committed weapon strike.

A missing weapon does not take this path: the existing enumerator already
treats a commitment to a card that left play as no commitment and offers a
hand strike. The new guard applies only while the committed card remains in
play. Round-boundary reset remains unchanged.

Regression: `tests/cards/library-verify-wave-232.test.ts`, [TOM 19951217],
with and without Immortal Grapple. The control proves the committed rifle
otherwise strikes; the Grapple case proves no strike is declared and combat
continues without an empty menu.
