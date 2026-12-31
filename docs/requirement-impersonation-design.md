# Requirement impersonation (Mata Hari, Vidal Jarbeaux)

Rulings: G00073 (LSJ 20101013, ANK 20190228, ANK 20200705-2, LSJ 20070708,
RTR 20070707), G00072 (LSJ 20050119), LSJ 20050526, ANK 20180723.

- Static `impersonatesRequirements: "all" | "once"` on the vampire's own
  entry (`flatCrypt`). Mata Hari = `all` (clan and sect, every time; "you"
  also: `controllerMeetsRequirements` counts her for controlled clan/sect).
  Vidal = `once` (clan, sect, Black Hand, Seraph, Red List — never Infernal —
  each kind once a game, `MinionState.impersonationUsed`).
- `meetsRequirements(m, spec, strict?)` = own requirements, else the relaxed
  spec (impersonable fields removed) when the ability covers every failing
  kind. `strict` is for cards NOT played normally (retainer trophies, G00072).
- Effects are the CARD's only: in-play effects of the card read the vampire's
  real clan/sect (nothing else changes), so Call the Great Beast's ritual is
  never offered to Mata Hari/Vidal.
- Vidal's spend is recorded in `playCard` after `CardPlayed`, via
  `handler.impersonatedKinds`. Not applicable: LSJ 20071109/20110611/20050225.

## Clan and title stand-ins (Abraham Mellon, Karl Schrekt, Addison Payne)

"<Vampire> can play cards requiring a <clan or title> as if he were one":
statics `playsAsClan` / `playsAsTitle`, read by `meetsRequirements`
(`relaxForRole`), never with `strict` [LSJ 20050119]. Standing in for a
justicar or prince also meets a printed Camarilla requirement [LSJ
20050128]. These cards print no "you", so they do NOT count for master
cards the Methuselah plays, unlike Mata Hari (rules-judge 2026-12-31).
