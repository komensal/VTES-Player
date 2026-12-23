# Blessed Audience — design (v0.15.86)

Printed: "[aus] Ⓓ Lock X-1 allies or younger vampires controlled by your predator
and/or prey. [mel] As [aus] above, with +1 stealth. [MEL] As [mel] above, and
this vampire can increase their capacity for purposes of choosing the targets of
this effect. This action costs +1 blood for each point of capacity gained
(chosen as the action is announced)." Cost: X blood.

Verdict (rules-judge opus SURE, `rules-judge-verdicts.md` v0.15.85): everything is
fixed at announcement (p. 25); the action is directed at every Methuselah
controlling a chosen minion; X may be announced only if X-1 legal targets exist
(Ankha 2015-09-02); locked / torpid targets are legal; X = 1 (locks nobody) is
UNSURE and is not offered.

## Build

- `EffectPrimitive` `lockChosenEnemyMinions { gainsCapacity? }` (spec.ts).
- Options (compile.ts, enumerator): one per X >= 2 with X-1 <= legal targets and
  X + gain <= blood; [MEL] adds one per capacity gain that ADDS a target
  (a gain that adds none is futile and not offered). Params `xBlood`, `capacityGain`.
- Targets (`audienceTargets`): allies, or vampires with capacity < actor's + gain,
  controlled by predator/prey, not protected (`untargetableBy`, with the mode's disciplines).
- Picks: `handler.prePlayPicks` returns X-1 picks (distinct) before announcement,
  stored in `params.chosen`.
- Announcement: `params.targetSeats` = controllers of the chosen minions (directed,
  p. 25; each may block).
- Resolution: lock each chosen minion still in play. X blood is paid on success
  (engine, as for other X action cards) plus `capacityGain` (engine.ts payment line).
- Modes: `aus` basic, `mel` basic (+1 stealth), `mel` superior (+1 stealth, gain).

Tests: `tests/cards/library-verify-wave-378.test.ts`.
