# Car Bomb and the two Cardinal Sins (v0.15.88)

- **Car Bomb** — spec effect `carBomb`: as announced (`onlyAsAnnounced`, no block attempt, step A) the reactor locks;
  actor with a vehicle → `failAction`, vehicle burned, 2 environmental damage; else -1 stealth (`StealthModified`).
- **Insubordination** — `ActionFrame.combatsEnded` records each ended combat of the action; usable rule
  `afterResolutionByCombatant` opens the after-resolution window to any seat; effect `opposingToTorpor` gates on the
  reactor's latest combat foe being a ready, untitled Sabbat vampire. Locked reactors allowed (`alsoByLockedMinion`).
  Limit: reactions are only offered inside an action frame (engine-wide), so a combat outside any action is not covered.
- **Failure of Mission** — effect `attachToBlockedActor`, played in the first combat window (`afterBlockResolution`),
  blocked vampire must be untitled Sabbat; attached via `attachToReactor` with the blocker's seat as controller.
  `permanent.rushedBy` gained `sect`/`excludes`; burn via `vulnerableTo` `othersOnly`.
  rules-judge (opus) SURE: "another Methuselah" = other than the carrier's controller (Ⓓ action targets another
  Methuselah; rulebook p. 25, glossary pp. 42–43); the card's controller may rush, and may not burn (directed at itself).
