# Black Hand Emissary (v0.15.85)

Printed: +1 stealth action, requires a ready Seraph, unique. Put on a ready
Black Hand vampire; that vampire gets X additional votes, X = ready Black Hand
vampires YOU control. Any Seraph may move it to a ready Black Hand vampire as a
+1 stealth Ⓓ action directed at the card's controller.

- Play: `putInPlayOnTarget` (`target: anyMinion`, `targetFilter.blackHand`,
  `onePerBearer`), static `votesPerReadyBlackHand`.
- Votes: `vampireVotes` (derived.ts) counts, live, the ready Black Hand vampires
  controlled by the card's CURRENT controller (`p.controller`), so a move to
  another Methuselah's vampire re-counts for them.
- Move: bespoke handler `blackHandEmissary` (cards.ts) via the granted-action
  path (`announceEntryAction` with `targetPermanent` = the card, so the action is
  directed at its controller, and undirected when the mover controls it);
  `moveAttachment` re-checks the target at resolution; control follows the bearer.
- Tests: tests/cards/library-verify-wave-377.test.ts.
