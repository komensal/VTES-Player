# Xeper, The Horde, Annazir, Saulot (wave 551)

Four crypt vampires whose printed abilities were empty. Small extensions of
existing primitives, no loop changes.

- **Votes** — static `votesPerReadyUniqueInfernal` (Xeper), read live in
  `vampireVotes` beside the Black Hand count. Votes, not a title
  [LSJ 20100601].
- **Steal an ally** — granted action `stealAlly`, the ally half of
  `demonRaid` without the demon filter.
- **The Horde** — `boosts` gains `lockBearer`, `otherActingInfernal` and
  `usableInTorpor` (G00027). The bleed goes to the acting minion.
- **Annazir** — two grants (`burnPermanent` location, `stealEquipment`)
  marked `oneAbility`: one use per turn covers both [ANK 20220615].
- **Saulot** — `immuneDamageFrom: "baali"` reads the damage source. Per
  [RTR 19970630] only strikes and effects that name the minion have a
  source; environmental and retainer damage is not reduced. `unlockGiveBlood`
  moves up to 2 blood, once per unlock phase (rules-judge, v0.18.22).
