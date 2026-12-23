# Consume the Dead (3.417, krcg 100417) — built v0.16.39

Printed: "[ACTION] +1 stealth action. Ⓓ Enter combat with a wraith ally or
burn a wraith retainer. [REACTION] Only usable when a minion or retainer is
being burned by any means except diablerie. Usable during combat. Usable by
a locked Nagaraja. Remove that minion or retainer from the game instead.
This Nagaraja gains 1 blood if the minion was a vampire or gains X+1 blood,
where X is the blood or pool cost of that ally or retainer." Clan Nagaraja
(printed clan gate), BURN OPTION icon.

**Correction of the first plan:** ANK 20240610 ("the burn option can only be
used if you do not control a ready Nagaraja") is about the printed BURN OPTION
ICON (p. 17, docs/burn-option-design.md), not about "burn a wraith retainer".
The burn-retainer half has no Nagaraja gate. The icon is read READY-only for
this card (`CardSpec.burnOptionReadyOnly`): a torpid Nagaraja does not block
the discard; other burn-option cards keep p. 17's "any controlled minion".

## Action half
Two modes (the player's pick at announcement): `combat` —
`actionEnterCombat {allyTag: "wraith"}` (ally targets only, via
`enumerateRushTargets`), `burn` — new `actionBurnTaggedRetainer {tag}`
(retainer card id picked at announcement, directed at its bearer's controller,
re-checked at resolution, burned through `burnPermanent` so a reaction can
answer).

## Reaction half
`MinionBurnFrame.consumeOffer` (+ `retainer`, `uncredited`) is a third
"would be burned" frame, opened AFTER Reform Body / Abandoning the Flesh were
declined (`finishBurn`), for a burning minion (`burnMinion`, ally at 0 life,
Heaven's Gate declined) or a burning retainer (`burnPermanent` → 
`offerConsumeForRetainer`, retainer at 0 life). Seats: any Methuselah holding
the card with a READY Nagaraja (locked or not — "usable by a locked
Nagaraja"). Never for a diablerie (those frames are built elsewhere) and never
for a blood hunt [LSJ 20070417] (`burnMinion(…, "bloodHunt")` skips
`finishBurn`).
Options: one per Nagaraja × thing removable — the burning minion, or any
retainer on it (retainers burn WITH their bearer, so each is "being burned";
removing one leaves the bearer's burn pending), or the burning retainer.
The play carries `reaction=1`: `asAction` is false (no action frame, no lock,
filed to the ash heap on resolution). Resolution = `EngineOps.consumeTheDead`:
remove from game (`removeMinionFromGame` / `PermanentBurned removed`), blood
to the playing Nagaraja: 1 for a vampire, else cost+1 (cost = pool or blood
cost from the handler), capped by capacity. Declining continues the burn with
its original credit (`uncredited` for side-effect burns).

Tests: `tests/cards/library-verify-wave-422.test.ts` (22).
