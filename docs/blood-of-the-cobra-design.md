# Blood of the Cobra [100205] — design

Printed: "[qui] Strike: 1R damage. [QUI] Strike: ranged. Play a non-ranged
strike that requires Quietus [qui] from your hand and use that strike as if
it were ranged (if the chosen strike is a hand strike, the hand strike's
damage is not ranged and this strike is not a hand strike)."
Ruling RTR 20010711: a hand / melee weapon strike chosen this way is ranged,
but the hand or melee weapon portion is still only effective at close range.

The old spec was a stub (a `maneuver` the card does not print + an empty
`chooseStrikeAsRanged`).

## Model

- **[qui]**: a plain `strikeDamage` 1 ranged.
- **[QUI]** is a TWO-CARD play that reuses the ordinary play flow for the
  second card (cost, requirements, combat limits, cancel-as-played, weapon
  variants, `playedHistory` all come for free):
  1. Playing the Cobra [QUI] resolves `armStrikeAsRanged` →
     `CombatFrame.strikeAsRanged[side] = true`. It declares no strike itself.
  2. While armed, `Engine.cobraFilter` (called from `dp()` for
     `combat.chooseStrike`) removes every built-in strike and every strike
     card that is not a non-ranged Quietus strike (`handler.cobraCopyable`,
     derived from the spec: `qui` mode with a non-ranged `strikeHandBonus`,
     `strikeDamage`, `strikeBurnDiscipline` or hand `strikeAttachToVictim`).
  3. `chooseCardStrike` consumes the flag and converts the strike: a hand
     strike becomes a non-hand strike with its (close-only) hand damage; a
     weapon strike keeps its weapon (close-only); everything else becomes
     `ranged: true`. The strike is stamped `asRangedCopy`, which keeps
     "hand strikes are aggravated" effects off it (it is not a hand strike).
     A copied Weakness reaches long range (`burnDiscipline` gate reads `ranged`).
     The copy's hand / melee damage packet keeps its non-ranged provenance:
     `rangedDamageBonus` (Noluthando) does not increase it, although the same
     bonus still applies to an ordinary ranged strike [RTR 20010711; owner
     ruling 2026-12-07].
- **Offering**: unarmed, the [QUI] mode is shown only if another copyable
  strike option of the same vampire is on the list and the vampire can pay
  both blood costs. If the copy is cancelled and no other remains, the armed
  flag lapses so the vampire is never left with no strike. The flag is also
  cleared at the round boundary.

## Not special-cased
No card name appears in the engine; `cobraCopyable` / `armsStrikeAsRanged`
are handler flags derived from specs.
