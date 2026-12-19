# Title-grant referendums and torpor (v0.15.11)

**Source:** `Cardinal Benediction` (100294): "Choose a Sabbat vampire with
capacity 7 or more. Successful referendum means this card is put on the
chosen vampire to represent the Sabbat title of cardinal." `Investiture`
(101003) prints "Choose a Sabbat vampire." Neither prints "ready" (unlike the
Justicar cards, which do). Rules-judge verdict 2026-12-19 —
**Confidence: SURE** (logged in
`openspec/changes/weryfikacja-zasad-i-kart/rules-judge-verdicts.md`).

## Rule

A torpid Sabbat vampire is a legal choice for the terms: the card prints no
"ready", a torpid vampire is still controlled and in play, and rulebook p. 8
makes torpid vampires eligible targets by default. If the chosen vampire
enters torpor during the referendum, it stays the chosen vampire and the title
still lands on a successful referendum (torpor only stops it casting votes or
ballots and contesting titles until ready). It does not fizzle or burn the
held card. Only the target leaving play/control prevents the landing.

## Code changes

- `titleGrant` in `src/cards/effects/cards.ts`: `applyReferendum` no longer
  requires `isReady(m)`; it checks only that the chosen minion is still in
  play (`findMinion`).
- `Cardinal Benediction.eligible`: removed `isReady(m)` — keeps sect Sabbat
  and derived capacity 7+. `Investiture` already had no readiness filter;
  Justicars keep `isReady` in `eligible` because their printed text says
  "Choose a ready …".

## Tests

`tests/cards/library-verify-wave-320.test.ts` — Cardinal Benediction:
- terms include a torpid Sabbat cap-7+ vampire (`N`) and exclude cap 6 or
  non-Sabbat;
- a torpid chosen vampire still gets `title: "cardinal"` and the attached
  `Cardinal Benediction` card on a pass; the positive/negative title landing
  and G00158 illegal-terms checks remain.
