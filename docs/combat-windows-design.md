# Combat windows for Backstab, Blood to Water, Apparition (v0.13.77)

Rulings name the windows explicitly, so the specs say so (`usable` flags,
`multiWindowsOf` in `compile.ts`):

- **Backstab** — `anyWindowBeforeResolution` [LSJ 20000215]: before range,
  range, before strikes, choosing strikes, before resolution (strikes may
  already be selected). Not after resolution. Still blocker-only, round 1.
- **Blood to Water** — `afterRangeBeforeResolution` [ANK 20200703, LSJ
  20031008]: before strikes, choosing strikes, before resolution. Not
  before range is chosen.
- **Apparition** — `anyCombatWindow` [LSJ 20010315] now also covers
  `combat.endOfRound` and `combat.afterStrikeDamage`.

Seat gate for these modes: only `combat.range` / `combat.press` alternate
through `cf.awaiting`; every other window is asked of `ctx.seat`, which is
already the seat being asked (the old `awaiting` test hid Apparition from
the opposing seat in cycle windows). Tests: `library-verify-wave-179`.
