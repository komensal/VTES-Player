# Wave 3 Verification — library cards 3.7–3.12

Each card is compared clause-for-clause against `data/vtes-raw.json` and
`npm run rules:lookup`. Fixes and positive/negative scenario tests land in the
same step. The wave is not closed until every card is verified, followed by
`cards:registry`, a 0.0.1 version bump and regenerated set documentation.

| Task | ID | Name | Implementation and tests | Status |
|------|----|------|--------------------------|--------|
| 3.7 | 100007 | Abjure | `isPowerCard` attach/unlock path, Imbued/incapacitated flags, lock-to-end monster/mortal combat, optional Conviction move; `abjure.test.ts` 3/3 and 14/14 related tests | **fixed** — [LSJ 20081016] |
| 3.8 | 100008 | Ablative Skin | Existing bespoke counters/prevention verified: modes, copies, depletion, aggravated and Fortitude ban; `ablative-skin-audit.test.ts` 9/9 | correct — [LSJ 19990216], [LSJ 20040812-2], [PIB 20130327] |
| 3.9 | 100009 | Abombwe | Existing Discipline/trifle/capacity behavior plus new non-normal entry test; `abombwe-audit.test.ts` 4/4 | correct — [LSJ 20051116-2] |
| 3.10 | 100010 | Abomination | Real werewolf cost and blood transfer; unique Independent token with PRO/strength, mandatory additional strike, maneuver and rush; `abomination.test.ts` 3/3 | **fixed** — [RTR 20180303], [PIB 20121028] |
| 3.11 | 100011 | Absimiliard's Army | Unlock-limited nameless/textless/non-unique ghoul creation, delayed replacement, oust burn, burned-vs-event removal; `absimiliards-army.test.ts` 5/5 | **fixed** — [LSJ 20040531], [LSJ 20040623], [LSJ 20090920] |
| 3.12 | 100012 | Absolution of the Diabolist | Existing passed-referendum cancel, pool cost and out-of-turn debt, justicar/Inner Circle and negative gates; 28/28 focused tests | correct |

## 3.7 — Abjure (100007) FIXED

The old spec was a generic maneuver. Abjure now enters play as an Imbued Power
with +1 stealth and unlocks the Imbued on success; it is not marked equipment.
`MinionState.imbued` distinguishes mortal allies with virtues, and
`incapacitated` removes readiness without suppressing Abjure's special use.

The ability locks the Imbued before range to end a monster/mortal combat,
including when the Imbued is incapacitated and outside that combat. If the
mortal is another minion, a Conviction may move from the controller's hand or
ash heap onto this Imbued. Tests cover Power entry and duplicate prevention,
the incapacitated ruling and Conviction movement, and no offer in a fight with
no monster.
