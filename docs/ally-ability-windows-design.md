# Ally ability windows and compiler reachability

*Verification wave 328 (v0.15.19) — the kernel changes behind the five
priority allies: Rotting Behemoth (102304), Vagabond Mystic (102087),
The Vozhd of Gravesend (102363), The Vozhd of Juiz de Fora (102364),
The Vozhd of Szczecin (102365).*

## 1. Statics-carried ally abilities were unreachable without `allyAbilities`

`addAllyAbilities` builds the ability enumerator for every ally handler.
Its inner enumerator still returned at `if (!ab) return out;` before the
`pressForLife` block — even though the outer guard already allowed
statics-carried abilities. Rotting Behemoth has no `allyAbilities` block:
its superior press lives in the superior mode's `statics.pressForLife`,
so it was never offered. The block now sits above the `if (!ab)` return,
and the `press` use branch reads its life cost from
`entry.statics.pressForLife ?? ab?.burnLifeForPress` instead of assuming
`ab` exists.

## 2. Vagabond Mystic during combat — LSJ 20001111

"His ability cannot be used in the middle of a single damage resolution
step." The ruling thread adds that Vagabond Mystic can be tapped while
another ally is in combat, including between strikes and after a strike
is announced but before its damage resolves. The old `!ctx.combat` gate
blocked the ability for the whole combat. It is now offered at the
general combat windows (before range, range, before strikes, choose
strike, before resolution, press, end of round) and excluded from
`combat.damageResolution`, `combat.wouldGoTorpor`,
`combat.afterStrikeDamage` and the strike-only
`combat.grantAdditionalStrikes` window.

## 3. Gravesend's cancel is not offered twice

"When a strike card is cancelled" the card is already `canceled` on its
play frame; the as-played window still asked its controller for another
decision before the cycle passed. `cancelOpposingStrikeCard` now checks
`pending.canceled !== true`, so an already-cancelled card cannot be
cancelled again (which previously burned 1 life per click).

## 4. Szczecin's unlock in another Methuselah's minion phase

"During any other Methuselah's minion phase, a Tzimisce you control can
burn 1 blood to unlock this ally." A phase-timed ability is usable at
every window in that phase where its controller has the impulse (the same
principle as LSJ 20001111). The old action-window-only gate is removed:
the ability is now also offered in combat steps and after action
resolution (the engine's p. 7 as-played filter still applies to
`card.asPlayed`).

## 5. New tests

`tests/cards/library-verify-wave-328.test.ts` — 51 tests covering every
printed clause and ruling citation for the five cards (including the
G00011 group rulings for Juiz de Fora and not-applicable comments for
the G00083/G00084/G00085 discipline-meeting groups).
