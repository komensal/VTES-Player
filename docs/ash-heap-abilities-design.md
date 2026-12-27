# Ash-heap abilities, the influence-phase clock, and the review fixes of 2026-12-27

Owner request, 2026-12-27: fix the two empty cards and the four
one-location families found by the second review pass
(`.claude/review/przeglad-2-wszystkie-odhaczone-2026-12-27.md`, §3–§7).

## §1 Qufur am-Heru — an ability that works from the ash heap

> "If Qufur is burned from play, you can move him from your ash heap to
> your uncontrolled region during your next influence phase."

Before this change the engine asked handlers for options only for cards in
play, in hand, in stores and (for Blood Hunt) by name in the ash heap. A
crypt card cannot be special-cased into the loop, so there are two new
optional `CardHandler` hooks:

- `ashHeapOptions(card, seat, ctx)` — asked for every card in the deciding
  seat's ash heap in every window (`handlerOptionsInner`). It offers
  `useAbility` options with `params.fromAshHeap: "1"` and `source` = the
  ash-heap card id.
- `useFromAshHeap(card, seat, choice, ops)` — the `useAbility` branch that
  handles those options before `findPermanent` (which only finds cards in
  play).

The move itself is the existing `AshVampireSummoned` event (Hand of
Conrad, Daemonic Possession): the vampire arrives in the uncontrolled
region with 0 counters, as a fresh card.

"You" is the Methuselah who controlled Qufur as he burned (`burnedBy`) and
only when he went to that Methuselah's OWN ash heap. A Qufur that was
discarded or never in play has no `burnedAt` and gets nothing.

## §2 "Your next influence phase" — `GameState.influenceBeganAt`

The engine had no record of where an influence phase began. As the turn
frame moves to `influence`, the engine now stores the event-log length for
that seat, keeping the two latest values `[previous, current]`.

`burnedAt` is the log length just AFTER the burn event, and a phase start
is the log length as the phase opens, so a tie means the burn came first.
The influence phase in progress is "the next one" after a burn at `b` when
`previous < b <= current`. A burn during the influence phase itself
therefore waits for the following one. Tested both ways, plus "declined,
gone next turn" (`tests/cards/qufur-am-heru.test.ts`).

## §3 Ferox, The Rock Lord (G2 ADV)

> "Minions opposing Ferox in combat cannot play cards that require
> Necromancy [nec] or Blood Sorcery [tha]. He cannot commit diablerie.
> Flight [FLIGHT]. [MERGED] Ferox gets +1 intercept when attempting to
> block directed actions."

- New permanent static `opposingCombatDisciplineBan`, read live by
  `bannedInCombat` (the one reader of combat card bans) from the OTHER
  combatant's attached statics. Nothing is installed at combat start, so
  nothing can go stale.
- `cannotDiablerie` already existed.
- Flight is read off the card text at deck load (`cardinfo.ts`).
- New conditional-static clause `whileMerged`: the clause holds only while
  the bearer is merged (Advanced rules p. 38). Used with the existing
  `actionDirected` + `intercept`.

## §4 Families fixed in one place each

1. **Aggravate window** (`aggravatedForBlood`, compile.ts): offered at
   `combat.beforeStrikes` AND `combat.beforeResolution` — "Can be played
   after both strikes have been chosen" [RTR 19960112, G00112]. Fixes
   Bajazet al-Nasir, Janey Pickman, Jean Lisle, Mary the Black, Lady
   Vadislava and Crossbreaker (same text).
2. **Phase abilities usable in torpor** (`PhaseAct.inTorporToo`): the
   cards named by ruling group G00027 [LSJ 20011022] that use `phaseActs`
   — Angela Preston, Gunther, Matthew Romans, Sabine Lafitte, Sri Sansa,
   Nikolaus Vermeulen (G6), Silvian Popescu. Other phase abilities still
   need a ready vampire (negative control: Pherydima).
3. **Selector vampire vs minion, self included** (`PhaseSel.vampire`,
   `PhaseSel.includeSelf`): Angela "another vampire" and Miriam "a ready
   vampire" no longer reach allies, and Miriam reaches any Methuselah's
   vampire (the text names no controller). William Thorbecke's "a minion
   you control" includes William himself.
4. **Bought votes once per referendum** (`boosts` with `gain: "votes"`):
   latched in `rf.usedSources` as `boost:<card>:boost<i>` [ANK 20220705,
   G00040]. Bela Kardoza now burns X blood for X votes (`perExtra` with
   base 0).

## §5 Not done here

127 other vampires in the pool still carry an empty `cryptPerm(…, {})`
and are open (unticked) in the OpenSpec task list — the known "~300 empty
vampires" queue, not a mis-tick. Sundown (G3 ADV)'s [MERGED] abstention is
one of them.
