# Wave 2 Verification — library cards 3.1–3.6

First six supported library cards by id. Each compared clause-for-clause
against `data/vtes-raw.json` and its handler in `src/cards/effects/cards.ts`.

| Task | ID | Name | Handler | Test | Status |
|------|----|------|---------|------|--------|
| 3.1 | 100001 | .44 Magnum | bespoke `magnum44` (cards.ts:43425) — strike 2R + optional maneuver; optional maneuver now barred when its strike is barred | `permanents.test.ts` (positive, bearer-change and two negative scenarios), `legacy-weapons.test.ts`, `strike-maneuver-cards.test.ts` | **fixed** — [LSJ 20021028], [LSJ 19980302-2] |
| 3.2 | 100002 | 419 Operation | `actionStealth:1` + `putInPlayOnSuccess`; pool store + prey burn-Edge in overlay (cards.ts:33384) | `operation-419-audit.test.ts`, including zero-counter [ANK 20221011-3]; `library-clan-icons.test.ts` — 214/214 green | correct |
| 3.3 | 100003 | Aaron's Feeding Razor | `permanent.statics.hunt:1`, unique (cards.ts:3082) | `legacy-equipment.test.ts` — price, uniqueness, bearer-only mandatory normal hunt and non-standard Abactor hunt [RTR 20030519] [RTR 20180511]; 29/29 focused tests green | correct |
| 3.4 | 100004 | Abactor | `actionStealth:1` + `actionHunt:5` (+4 over base 1) + `bloodHuntAfterSuccess:true`; disease now blocks hunt success | `abactor-audit.test.ts` — 15/15, plus Rebirth/Carlton/Trophy/diablerie suites | **fixed** — [LSJ 20090411] and related rulings |
| 3.5 | 100005 | Abandoning the Flesh | bespoke burn replacement + seat-permanent lock for +1 bleed; diablerie canceled before `DiablerieCommitted`; Blood Hunt excluded | `abandoning-the-flesh.test.ts` — 7/7; 58/58 related tests | **fixed** — [LSJ 20070417], [LSJ 20021010] |
| 3.6 | 100006 | Abbot | `actionStealth:1` + `attachSelf{unlockActor, conditional intercept:1 directedAtController}`; seat/minion/permanent targets recognized | `conditional-statics.test.ts` — 24/24 focused tests, including permanent target and negative control | **fixed** — [LSJ 20061222] |

Tests for the five correct cards: 65/65 green.

## 3.1 — .44 Magnum (100001) FIXED

The earlier `correct` classification was wrong. Printed text is
`Weapon: gun. Strike: 2R damage, with 1 optional maneuver each combat.`
The positive 2R strike, committed maneuver and one-maneuver combat limit were
implemented, but the handler still offered the maneuver when
`cannotStrikeRound` or `handStrikesOnly` made the gun strike illegal. That
contradicted the group ruling `The optional maneuver cannot be used if the
strike cannot be used` [LSJ 20021028]
(https://usenet.krcg.org/t/g0GGiVIxyis/#m1).

The gate was fixed in both the bespoke `.44 Magnum` handler and the shared
compiled-weapon path. New negative scenarios cover both strike restrictions;
a separate scenario moves the gun to another bearer and verifies that its one
maneuver is not refreshed [LSJ 19980302-2]
(https://usenet.krcg.org/t/9YVFkeiL3Js/#m1). Before the fix the two negative
tests failed; after it, 44/44 focused tests and `npm run typecheck` pass.

## 3.4 — Abactor (100004) and related interactions FIXED

Abactor's basic +4 hunt and referendum sequencing were present, but the shared
`payHunt` path ignored a disease counter and therefore gained blood and called
the referendum contrary to [LSJ 20090411]. The payout now moves stolen blood
to the bank without marking a successful hunt when the hunter is diseased.
Negative tests cover disease, Masquerade Endangered and a blocked action.

The `not a diablerie` investigation also exposed three placeholder handlers:

- Rebirth was offered as generic stealth during Abactor. It now has a real
  successful-diablerie-action window, prevents the blood hunt, unlocks the Red
  List diablerist and enforces one copy per turn. It is not offered by Abactor
  [LSJ 20090724] [ANK 20180129-1].
- Carlton Van Wyk now has conditional +1 intercept against vampires, 1R
  damage, once-per-combat dodge and his discard-phase burn. Abactor does not
  stamp `lastDiablerieTurn`, so it cannot enable that burn.
- Trophy: Diablerie now grants +2 diablerie stealth and `noBloodHunt`, and
  burns only after the successful diablerie action and any referendum finish.
  Abactor-specific tests verify Trophy and Lay Low in its referendum
  [LSJ 20091026] [LSJ 20100112].

The existing after-referendum Freak Drive scenario proves the action-resolution
ordering required by [LSJ 20100112] and [PIB 20121028]. Focused verification:
54/54 related tests green before the disease test was added; final Abactor
suite 15/15 green; `npm run typecheck` green.

## 3.5 — Abandoning the Flesh (100005) FIXED

Printed text (`data/vtes-raw.json`):
> Only usable if this vampire would be burned. Usable by a vampire in torpor.
> [dem] Instead, remove this vampire from the game (diablerie, if any, is
> canceled) and put this card in play. You can lock this card during a bleed
> action to give an acting vampire with Dementation [dem] +1 bleed. A
> Methuselah can have only one Abandoning the Flesh.

The previous handler implemented only generic `modifyBleed`; both clauses are
now implemented. A saved `minionBurn` frame offers the reaction before an
ordinary burn. Playing it removes the vampire from the game without emitting
`MinionBurned` [LSJ 20021010] and puts the card in play; declining or canceling
the play performs the original burn. Blood Hunt bypasses the frame entirely
[LSJ 20070417].

For diablerie, the frame opens before `DiablerieCommitted`. Replacement cancels
the diablerie and its referendum; declining emits the event once and resumes
Discipline/Trophy/Blood Hunt without repeating blood or equipment movement.
The seat permanent has a revalidated lock ability for +1 bleed only during a
bleed before action resolution and only while the acting vampire has
Dementation. A second copy is not offered while one is already in play.

Seven scenarios cover replacement, decline, missing Dementation, Blood Hunt,
canceled diablerie, the bleed rider and the one-copy limit. Related diablerie,
Rebirth, Abactor and blood-hunt suites: 58/58 green; `npm run typecheck` green.
