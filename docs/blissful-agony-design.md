# Bliss and Blissful Agony (wave 157, v0.13.50)

Both rebuilt from printed text (hard cases 3.189, 3.190).

## Bliss
- Basic `[dom][pre]`: cancel a frenzy card as it is played, via the existing
  `cancelCombatCard` (keywords frenzy), usable only by a vampire NOT in the
  combat (p. 28, ANK 20181101). New usable `byOutsideVampireInTorporToo`:
  LSJ 20020416 lets a vampire in torpor play it.
- Superior `[DOM][PRE]`: `strikeCombatEnds`. Both disciplines are required.

## Blissful Agony
- `[ani]` unchanged. `[val]` (variant "val"): `roundDamage` 1, unpreventable,
  environmental, close range only; new usable `atBeforeStrikes` (window) +
  `onlyAtCloseRange` + once per vampire per combat. `playedHistory` now
  records the mode `variant` so the `[ani]` and `[val]` basic plays do not
  collide in the per-vampire limit.
- `[VAL]`: `strikeCombatEnds` with `thenFoeEntersCombat`. One option per ready
  minion not controlled by the opposing vampire's controller (the target rides
  in the option id). At strike resolution, if the foe did not dodge
  (LSJ 20051020) and both are ready, `cf.queuedFollowupCombat` is set with the
  FOE (the opposing vampire) as acting and the CHOSEN minion as opposing ("the opponent goes first", LSJ 20011214-3, LSJ 20031212; corrected v0.13.74 — it had been inverted). Not against an ally
  (PIB 20111105); not when a combat is already queued (RTR 20020501).
- Both sides play it (wave 162, v0.13.57): a built-in choice frame
  `choice:Blissful Agony:blissfulOrder:resolve:acting|opposing` goes to the
  acting Methuselah [PIB 20120225]; the other follow-up is lost. Asked only
  when BOTH follow-ups are valid (undodged, chosen + foe ready, no combat
  queued); otherwise the single valid one queues without a question.

## Interaction with continuations (v0.13.75)

A combat queued by Blissful Agony [VAL] is tagged `via: "endsThenEnters"`; Psyche!'s is `via: "psyche"`. Per ANK 20191219 (#98308, #98317) and RTR 20020501, Telepathic Tracking / Relentless Reaper / Hunting the Quarry may still be played after Blissful Agony ended combat: the combat continues and `startNewRound()` drops the queued combat. Psyche! still bars continuations, and Blissful Agony still bars Psyche! (LSJ 19971003). Tests: `tests/cards/library-verify-wave-177.test.ts`.
