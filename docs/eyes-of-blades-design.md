# Eyes of Blades [100681] — design

"Do not replace until your unlock phase. [aus][cel] Strike: dodge, and this
vampire may prevent 1 damage from a retainer. [AUS][CEL] Only usable before
range is determined. This round, this vampire cannot strike, and strikes and
damage from retainers have no effect on this vampire and any non-retainer
cards on him or her."

- Combo card: both modes need BOTH disciplines (`{ all: ["aus","cel"] }`);
  the old spec offered either one and had no superior.
- `delayedReplace: "unlock"` (G00025: replaced before unlocking cards).
- Basic: `strikeDodge` with rider `preventRetainer: 1` — a round prevention
  credit tagged `"@retainer"`; `usableRoundCredits` lets only a packet with
  `fromRetainer` spend it.
- Superior: `cannotStrikeThisRound` (G00093) + new `retainerImmuneRound`
  (`CombatFrame.retainerImmuneRound`, cleared each round): a `fromRetainer`
  damage packet aimed at that side is dropped in damage resolution. The
  engine models all retainer output as `fromRetainer` damage packets, which
  is what "strikes and damage from retainers" covers.
- `usable: ["onlyBeforeRange"]` on the superior mode has no independent
  reader (`cannotStrikeThisRound` already lives in the before-range window).
