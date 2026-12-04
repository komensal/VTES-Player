# Wave 1 Verification — Aim group (library, combat)

Group selected for task 2.1: three combat cards sharing the `aimRider`
primitive (keyword `aim`, "Play when choosing a strike", pay-to-cancel by
discarding combat cards). One primitive covers all three; each differs only
in its rider effect and cancel cost.

## Cards

| ID | Name | Mechanic |
|----|------|----------|
| 101938 | Target Hand | aimRider: strengthPenalty 1 + destroyWeapon; cancel = discard 2 combat |
| 101939 | Target Head | aimRider: strikeDamage +2 + barPress + barAdditionalStrikes + setRangeNextRound; cancel = discard 1 combat |
| 101940 | Target Leg | aimRider: moveDisciplines [obf, tha, flight]; cancel = discard 2 combat |

## Task 2.2 — printed text and rulings (data/vtes-raw.json)

- **Target Hand**: "…If any damage from this strike is successfully inflicted
  on the opposing minion, he or she gets -1 strength this action, and you may
  destroy a weapon he or she has." Cancel: discard **two** combat cards.
  Rulings: [LSJ 20080409] strike-phase timing; [PIB 20121031] blood cost paid
  if canceled.
- **Target Head**: "The strike does +2 damage… he or she cannot use any
  additional strikes or presses this round, and you may set the range for the
  next round." Cancel: discard **a** (one) combat card. Rulings: [LSJ 20080409],
  [PIB 20121031], [RTR 19960221] no effect on non-damage strikes,
  [RTR 19970630]/[ANK 20180720] range-set semantics, [LSJ 20011214-5] cannot
  play additional-strike cards even for side effects.
- **Target Leg**: "…he or she may use maneuvers or presses only if they
  require Obfuscate [obf], Blood Sorcery [tha] or Flight [FLIGHT] this action."
  Cancel: discard **two** combat cards. Rulings: [LSJ 20080409], [PIB 20121031].

## Task 2.3 — clause-to-handler comparison (src/cards/effects/cards.ts)

| Card | Printed clause | Handler (cards.ts) | Status |
|------|----------------|--------------------|--------|
| Target Hand | -1 strength this action | `aimRider.strengthPenalty: 1` (L1090) | correct |
| Target Hand | destroy a weapon | `aimRider.destroyWeapon: true` (L1090) | correct |
| Target Hand | discard 2 combat to cancel | `payToCancel.discardCombatCards: 2` (L1084) | correct |
| Target Head | strike +2 damage (unconditional) | `aimRider.strikeDamage: 2` (L1120) | correct |
| Target Head | no additional strikes this round | `aimRider.barAdditionalStrikes: true` (L1122) | correct |
| Target Head | no presses this round | `aimRider.barPress: true` (L1121) | correct |
| Target Head | set range next round | `aimRider.setRangeNextRound: true` (L1123) | correct |
| Target Head | discard 1 combat to cancel | `payToCancel.discardCombatCards: 1` (L1109) | correct |
| Target Leg | maneuvers/presses only via obf/tha/flight | `aimRider.moveDisciplines: ["obf","tha","flight"]` (L1147) | correct |
| Target Leg | discard 2 combat to cancel | `payToCancel.discardCombatCards: 2` (L1141) | correct |

Shared: keyword `aim`, `bloodCost: 0`, `usable: []`, one mode (basic, no
discipline). All three carry `keywords: ["aim"]` so the one-aim-per-strike
rule is enforced by the aim machinery, not per card.

## Task 2.4 — discrepancies

**None.** All three handlers match the printed text clause-for-clause. No
missing handlers, no missing effects, `npm run typecheck` unchanged.

## Task 2.5 — scenario tests

`tests/cards/aim.test.ts` covers the group (8 tests): Target Hand strength
penalty + weapon destruction, Target Head +2 damage / bar additional strikes
/ bar press / set range, Target Leg discipline-restricted maneuvers and
presses, plus negative cases (cancel by discard, one aim per strike). All
green.

## Task 2.6 — registry / version / docs

- `config/supported.json`: 101938, 101939, 101940 already `true` (no flip needed).
- `npm run cards:registry`: passes (0 partial).
- Version bumped by 0.0.1 in `src/version.ts` and `package.json`.
- `docs/card-status-by-set.md` regenerated.
