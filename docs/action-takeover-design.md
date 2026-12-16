# Action takeover — Mask of a Thousand Faces

## 0. Decision and sources

Mask of a Thousand Faces (101179) is an action modifier played by a ready,
unlocked vampire **other than** the acting minion, controlled by the acting
Methuselah [LSJ 19990425]. The new vampire must be capable of performing the
same action; the old actor unlocks, the new actor locks, and the same action
continues. Superior Obfuscate adds +1 stealth. The card must not be reduced to
a stealth modifier.

This note is the required design pass before the kernel change. The official
card text and the direct rulings printed by `npm run rules:lookup -- "Mask of a
Thousand Faces"` are the authority. In particular: the action and its modifiers
carry over while the new actor's inherent values replace the old actor's
[RTR 19951110; LSJ 19971201; RTR 20030519; LSJ 20030521; ANK 20210309]; an
equipment-granted action cannot be taken over [LSJ 20020926]; a block attempt
already under way continues against the new actor [LSJ 19990106]; and different
vampires may play successive copies [ANK 20200515].

## 1. One live actor, recorded as an event

`ActionFrame.acting` is already the live identity read by action resolution,
bleed calculation, requirements and combat creation. Add `ActingMinionChanged`
to the event log. Its reducer changes only that field on the matching action;
`actingSeat` does not change because Mask is same-controller only. The original
`ActionAnnounced` event remains the historical announcement (and the forced
repeat template), not a second source of the live actor.

`actingMinionOf`, conditional statics and `currentStealth` must prefer the live
frame's actor. Otherwise an inherent stealth/bleed bonus of the original actor
would incorrectly survive the takeover. `StealthModified` and
`BleedAmountModified` events are action-scoped and therefore remain, exactly as
the rulings require. A superior Mask emits its own ordinary `StealthModified`.

The takeover resolution emits, in printed order: unlock old actor, lock new
actor, change the live actor. It does not reopen or cancel a block attempt and
does not alter the action's target, declined-block set, played-card history or
limited bleed slot.

## 2. Candidate enumeration uses the real action generator

A new spec primitive, `takeOverAction`, uses the existing
`byOtherUnlockedVampire` modifier enumeration. A handler-level
`takeoverAction` query tells the central hand-play enumerator to filter those
options through one engine query, not through a card-name special case.

The candidate query reuses the Massassi's Honor `repeatCandidates` mechanism:
temporarily lift the action frames, lend the announced action card back to the
acting hand if necessary, and ask the ordinary minion-phase generator whether
this vampire could announce the same template. This covers card requirements,
Disciplines, built-in action restrictions, and locked-only actions such as
Force of Will without duplicating their rules. Equipment-sourced actions are
excluded directly [LSJ 20020926].

Only action effect windows before resolution are eligible. Combat, referendum
and after-resolution windows are not. A cancelled-combat-but-still-blocked
attempt (`cancelCombatKeepLocked`) cannot be continued [LSJ 20090322]. An
ordinary declared block attempt is left in place [LSJ 20010803; LSJ 19990106].

## 3. Earlier effects must be legal for the prospective actor

For each earlier non-takeover play, the central query asks that card's own
handler whether the same minion, mode and parameters could be played with the
prospective vampire as actor. A play made by the then-current actor is mapped
to the prospective vampire; other modifiers and reactions stay with their
actual players. The action's played-card history is rewound to the point before
that play during this pure query so once-per-action latches do not invalidate
their own replay. All temporary actor/lock/history changes are restored in
`finally`.

Action-frame `played` records therefore retain the play parameters and the
then-current actor (optional fields, so old saves and fixtures remain valid).
This is a query over existing card handlers, not a second list of cards whose
requirements happen to matter.

The limited-bleed rule is intentionally **not** reset: the action's existing
limited modifier history still governs later plays [ANK 20190117-1]. Likewise
per-minion card history permits the new actor to play a modifier the old actor
already used, while barring the same vampire from playing the same modifier
twice.

## 4. Tests

`tests/cards/library-verify-wave-311.test.ts` exercises the printed swap and
superior stealth, same-controller/ready/unlocked/other/capable gates, equipment
actions, carried modifiers versus replacement of inherent values, incompatible
prior modifiers, block timing and continuity, locked-only actions, mandatory
hunts, repeated modifiers and successive takeovers. Negative cases have a
positive control. The Haqim's Law test in wave 305 then proves ANK 20221102-2:
a copy used before a takeover cannot be used again by the new Banu Haqim, while
a second copy retains its own once-per-action use.
