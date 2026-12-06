# Ashes to Ashes, Aura Reading, Autonomic Mastery, Baal's Bloody Talons, Backstab

Decided hard case (OpenSpec `weryfikacja-zasad-i-kart`, hard-cases.md,
"3.105 / 3.113 / 3.117 / 3.121 / 3.124"). The five specs had been written as
stubs (`maneuver`, `strikeDodge`, a duplicated `prevent 2`…) that did not match
the printed text. Each is rebuilt from the card text and its rulings.

## 1. Ashes to Ashes (100105)

- **[thn]/[THN]** — a combat card in the damage window: `preventAll` (so the
  card is not offered when there is no damage to prevent, LSJ 20001114) +
  `selfTorporEndingCombat` (unlock, torpor, and at [THN] +2 blood from the
  bank). Combat ends because a combatant is no longer ready; the blood is
  gained even if the torpor is interrupted (LSJ 20020211).
- **[for]** — "only usable by a vampire being burned; sent into torpor
  instead". Same slot as Reform Body: the `reformOnly` `minionBurn` frame
  (`offerReform` now asks for either card). Never against a Blood Hunt burn
  (LSJ 20070417 — that burn opens no frame). On a diablerie attempt the
  diablerie fails (LSJ 19970224), as for Reform Body. Vampires only.
- The [for] mode's spec effect `torporInsteadOfBurn` maps to the
  `minion.wouldBurn` window, which the combat enumerator never opens; the
  `ashesToAshes` handler (overlay on the compiled spec) offers it there.

## 2. Baal's Bloody Talons (100121)

Effect `weaponTalons{bonus}`, window `combat.beforeResolution` (the Sharpen
Weapon gate: the side has chosen a melee-weapon strike). "This weapon" is the
weapon of that strike. `CombatFrame.talons` holds `{weapon, bonus, round}`;
the damage chokepoint makes that weapon's strike packets aggravated and adds
`bonus` (superior: +1 aggravated). At the first quiescent `endOfRound` the
weapon is burned if it is still in play (LSJ 20100211-2).

## 3. Autonomic Mastery (100117)

Usable at close range (spec level).
- **[dom]** `strikeBurnAllyOrRetainer`: one option per candidate (the opposing
  non-wraith ally, or a non-wraith retainer on the opposing minion). Strike
  field `burnVictimAlly` / `burnRetainer`; a dodge cancels it.
- **[DOM]** hand strike with `capDamage: 0` and `endsCombatUnlessDodged`.
  Not a "combat ends" strike (those resolve first and are not dodgeable):
  the undodged strike sets `CombatFrame.combatEndsAfterDamage`, and
  `damageResolution` ends the combat when its damage is done. Usable only
  against a non-wraith ally or a younger vampire (LSJ 20071112).

## 4. Aura Reading (100113)

Before range. [aus] `openOpposingHand` — `CombatFrame.openHandSeats`, read by
`openHandsFor` for every viewer until the combat frame pops. [AUS]
`handSizeBonus 2` for the combat; "a vampire can play only one at superior
each combat" is the new usable rule `oncePerCombatByVampireAtSuperior`
(per vampire, from `playedHistory`).

## 5. Backstab (100124)

`onlyByBlocker` (the opposing side of a combat that began with a block) and
`onlyFirstRound`. [cel] `firstStrikeRound`; [CEL] the same plus a limited
additional strike, carried as `combatCredits.additionalStrike` because the
card is played before range.
