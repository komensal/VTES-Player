# Ghoul Retainer (100819) — a retainer that uses a weapon

> "Ghoul with 2 life. 1 strength. During the initial strike resolution each
> round, the Ghoul Retainer inflicts 1 damage or may use a weapon not used by
> the employing minion (or another retainer) that round (either before or
> after). This is not a strike, although it does count as "using" the weapon."

## Shape

- The 1 damage is the ordinary `combatRoundDamage` retainer static (close
  range only, ANK 20210929). Ghoul Retainer's handler replaces it with a
  choice when the employer has a usable weapon (`onRetainerStrikeResolution`,
  with `retainerHookAtLongRange` because a ranged weapon works at long range).
- **Which weapons:** each weapon's own `abilityOptions` for the strike window,
  asked as if the employer were choosing a strike (`asIfStriking`), so range,
  once-per-combat, blood-on-card and target conditions stay the weapon's.
- **Using one:** the weapon's own `useAbility` builds the strike, then
  `resolveStrikes(cf, "retainer")` resolves only that strike's effects.
  "Uses the weapon as if making the strike, including all side-effects"
  (LSJ 20080210); self damage goes to the employer (TOM 19951114).
- **Not a strike:** no press, maneuver or additional strike (LSJ 20080210);
  "combat ends" bars on strikes do not stop the retainer's turn at it.
- **Environmental, the retainer is the source** (ANK 20180612): packets have
  no source minion and `fromRetainer`; a dodge does not stop them (G00017).
- **The retainer is not the employer:** its strength is 1; the employer's own
  strike and weapon damage bonuses are not added. Bonuses carried by the
  weapon itself (ammunition played earlier, a card put on the weapon) are.
- **Used is used:** `CombatFrame.retainerWeapons` bars that weapon for the
  employer (offer side and "use a weapon strike" cards) and for other
  retainers until the next round.
