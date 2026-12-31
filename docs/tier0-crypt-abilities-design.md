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

## Wave 556 (v0.18.27)

- **François Villon (G2)** — `grantedAction.upTo`: the amount stolen (1..2) is
  a choice raised at resolution (`stealUpTo`). The old always-on +1 stealth was
  not printed.
- **François Villon (G6)** — a `phaseActs` unlock-phase lock, once a phase;
  "a younger vampire" is not limited to ready ones or to other Methuselahs.
- **Marcos Belegrad** — `againstVoterSeatsBurnPool`: the same post-tally step
  as Scorn of Adonis, read from the calling vampire.
- **Loup** — was only "+1 stealth". Now a card in play on the playing seat:
  `clanStealth`, `burnAfterClanSuccess`, `burnAtEndOfTurn`; one a turn by name.
