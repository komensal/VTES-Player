# Consume the Dead (3.417, krcg 100417) — build plan

Printed: "[ACTION] +1 stealth action. Ⓓ Enter combat with a wraith ally or
burn a wraith retainer. [REACTION] Only usable when a minion or retainer is
being burned by any means except diablerie. Usable during combat. Usable by
a locked Nagaraja. Remove that minion or retainer from the game instead.
This Nagaraja gains 1 blood if the minion was a vampire or gains X+1 blood,
where X is the blood or pool cost of that ally or retainer."
Clan: Nagaraja. Ruling ANK 20240610: the burn option can only be used if you
do not control a ready Nagaraja (no matter whether a valid target exists).
Handler today: `cards.ts` ~35454, only `actionStealth 1`.

## Action half (small, uses existing machinery)
- Requirement: Nagaraja (registry clan gate already admits it).
- Two options on the same action: (a) enter combat with a wraith ally (the
  `wraith` tag helper `isWraithOrZombieAlly`/`minionHasTag` in derived.ts) —
  a directed-at-ally combat entry like other "enter combat with" cards;
  (b) burn a wraith retainer — only when the actor's controller controls no
  ready Nagaraja (ANK 20240610). Probe both options before offering the card.

## Reaction half (the big part)
Burns happen at ~50 call sites (`burnMinion`, `burnMinionNow`,
`burnPermanent`, diablerie path). The existing `minionBurn` frame
(state.ts 6469) already is the "would be burned" window: `offerReform`,
`offerAbandoningTheFlesh` (controller only) and `offerHeavensGate`
(cross-seat, `gateOnly`) push it. Plan:
1. Add `offerConsumeTheDead(target)` beside `offerHeavensGate`: seats whose
   hand holds the card AND who control a locked Nagaraja (any seat, not only
   the victim's controller); not for diablerie burns; also during combat.
2. Add the same window for RETAINERS: `burnPermanent` for a retainer entry
   needs a pending-burn frame carrying the card id (no frame exists; the
   MinionBurnFrame is keyed by minion id).
3. Resolution: the target is removed from the game
   (`removeMinionFromGame` / a `removed:true` PermanentBurned), the locked
   Nagaraja gains 1 blood (vampire) or X+1 (X = blood or pool cost of the ally
   or retainer, read from the registry as `creditBurn` does for fallenAlly).
4. Reentrancy: guard like `replacementUsed` so the removal is not re-offered.

## Tests required
Positive + negative for: Nagaraja requirement, ready-Nagaraja burn gate
(ANK 20240610, item 7343), wraith-only targets, blood gain amounts (vampire 1;
ally X+1; retainer X+1), not on diablerie, usable in combat, locked
Nagaraja only, removal from game (not ash heap).

Status: not started in code (2026-12-23). Estimated one full batch.
