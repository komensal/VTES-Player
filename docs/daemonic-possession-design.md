# Daemonic Possession (100486) — design

Card: "[nec] Choose a minion that was controlled by another Methuselah who has
been burned since your last turn. Move the chosen minion from their owner's ash
heap to your ready region with 1 blood or life, and lock them. [NEC] As above,
but do not lock the chosen minion." Rulings: LSJ 20020429 (clock), G00110 (a
move into the ready region ignores requirements/cost and the minion can act),
G00122 (undirected; not playable without a target, ANK 20200420-3).

## What the engine lacked
- A burnt VAMPIRE reached the ash heap with no `burnedAt`; an ally carried
  `burnedAt` but nobody recorded WHO controlled either when it burned.
- Summon History could move a burnt vampire only out of the player's own heap.

## Build
- `CardInstance.burnedBy` (controller at the moment of burning), set with
  `burnedAt` in `MinionBurned` (vampires) and `CardToAshHeap { fromPlay,
  controller }` (allies, from the entry's controller).
- `AshVampireSummoned.from` and `AllyEnteredPlay.owner`: the card leaves ITS
  OWNER's heap and enters the actor's region, ownership unchanged (p. 16).
- `ops.takeBurnedMinion({ seat, from, cardId, lock })`: vampire → uncontrolled →
  `VampireEnteredPlay` with 1 blood; ally → `returnAllyFromAshHeap(…, intoSeat)`
  then burn down to 1 life; `MinionLocked` for [nec].
- Effect `actionTakeBurnedMinion { lock }`. The minion is chosen at
  announcement (params `ash`, `from`), re-derived at resolution. Candidates:
  any non-ousted heap, `burnedAt >= lastTurnEndedAt`, `burnedBy` set and not the
  actor, allies one per name, a unique minion the actor already controls skipped.
- Retainers are not minions; Compel the Spirit's reader is untouched.
