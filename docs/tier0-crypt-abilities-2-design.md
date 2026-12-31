# Tier-0 crypt abilities, part 2 (wave 560)

| Card | Clause | How |
|---|---|---|
| Etrius (G2) | steal up to 3 blood from a Tremere vampire, +1 stealth Ⓓ | `grantedAction burnBlood` + `upTo`, `steal`, `targetClans`; the unprinted flat +1 stealth removed |
| Esau (G3) | declaring a bleed, burn 1 blood, flip; heads +1 bleed | `bleedForBlood.coinFlip`: offered in `action.announce` only |
| Leandro (G2) | each other Methuselah: burn 1 pool or lose all transfers | `othersUnlockPoolOrTransfers` → mandatory choice; `NextInfluenceTransfersForfeited` sets `seat.loseNextTransfers`; at the influence phase `tf.noTransfers` zeroes the count after every grant, and `spendTransfers` ignores later grants |
| Jacob Fermor (G4) | while ready, your werewolves +1 bleed | `PermanentAura.tag` + `whileBearerReady`; `cryptEntry()` now carries `aura` |

Ally rulings:

- Gianna di Canneto: the 1 damage is a round-damage rider spent at normal
  strike resolution, so combat ends or a finishing first strike leaves it
  unspent [ANK 20211130]. Burning a committed or declared weapon voids
  that strike (`voidStrikeWith`) [PIB 20141026].
- Tunnel Runner: the bite packet is flagged `withStrike`; what is left of
  a `prevent` card spills between it and the strike damage
  [ANK 20200517-2]. Cards limited to strike damage do not spill.
