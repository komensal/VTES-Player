# Printed drawbacks and grants on weak vampires (v0.18.15)

Possession and the empty or wrong abilities of Basil, Jimmy Dunn, Lena Rowe,
Feo Ramos, Olga Triminov and Michael diCarlo.

- **Basil** — `opposingStrengthBonus.older`: the bonus goes to the OLDER
  opponent, not to Basil (who had a flat +1 before).
- **Jimmy Dunn** — `burnsPriorCopy`: left out of every contest and
  self-contest check; `VampireEnteredPlay` burns any other copy.
  `uniqueMinion` itself is unchanged (he is still unique).
- **Lena Rowe** — `noTitle`: the `TitleGranted` guard covers every path;
  title masters and caller-titling referendums are not offered for her.
- **Feo / Olga / Michael** — small bespoke handlers in `cards.ts`
  (an ability for other seats in the unlock window, a granted steal action,
  a before-range ability on `rushBy`).
- **Possession** — `actionAshVampire`. `MinionState.printed` notes title,
  sect, clan and flight as a vampire enters play, so `AshVampireSummoned`
  drops what had been applied (LSJ 20040726) and re-attaches the card's own
  ability, which the burnt snapshot does not carry. This also fixes the same
  loss for Daemonic Possession.
