# Confusion of the Eye (100406)

Printed: "[obf] Reduce a younger vampire's or an ally's bleed against you by 1.
[OBF] Only usable during a referendum before any votes and ballots are cast.
Not usable on a referendum that is automatically passing. The acting vampire
cannot cast any votes or ballots in this referendum. If the referendum
requires a titled vampire, the referendum fails."

Rulings: G00022 (PIB 20150105, LSJ 19980107) — not usable in an automatically
passing referendum. No direct ruling.

The old spec was a +1 intercept stub. Built from existing parts:

- [obf]: `modifyBleed -1` with `allyOrYoungerOnly`, mode-level
  `usable: ["bleedTargetsYou"]`.
- [OBF]: `forceAbstain` with `callingMinionOnly`, `beforeVotesCast`,
  `notWhenAutoPassing` (the abstain machinery of Irregular Protocol), plus the
  new `failIfTitledRequired`: after the abstention, if the calling political
  card prints "requires a titled vampire", `failReferendum()` (a failure, not a
  cancellation, so a title-granting card burns).

New plumbing: `CardHandler.requiresTitledCaller` (set by `compileSpec` from
`spec.requiresTitled`), `ops.referendumRequiresTitled()`, and a module set of
titled-requiring card names so the polling enumerator can offer the card even
when the acting vampire has no votes (the failure alone is a useful effect).
`notWhenAutoPassing` is redundant with `beforeVotesCast` (both read
`referendumOpenToPlay`); kept as printed.

Tests: `tests/cards/library-verify-wave-409.test.ts`.
