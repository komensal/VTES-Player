# Ousting during polling and untallied votes (v0.15.11)

**Source:** LSJ 20081105 (Ferraille context): "If I self-oust by paying for
Ferraille, do my votes still count in the referendum? I think I'm ousted
immediately, and my votes aren't tallied. Correct." The local ruling line is
`Do not vote if the cost ousts you. [LSJ 20081105]` (tasks item
`7560.100722`).

## Rule

Ferraille's polling-step cost is "burn 1 pool". Paying it with 1 pool left
empties the Methuselah's pool during the polling step, so the oust is resolved
**immediately** (still through the ordinary oust/Life Boon window), not delayed
until the turn frame surfaces. The ousted Methuselah takes no further polling
decisions and none of their votes (including votes cast before the self-oust)
are tallied; the referendum still finishes for the remaining seats.

## Engine changes

- `VtesEngine.settle()` — when a referendum is in `polling`, any zero-pool
  standing seat is sent through `processOusts()` before further polling
  decisions. An ousted seat at the impulse cursor is stepped past with
  `cyclePass` so its pass still counts toward quiescence.
- `resolveReferendum()` (tally), `referendumDecided()` (AI estimate) and the
  `votesByMinion` report skip every cast whose `seat` is ousted. Seat-level
  `voteGrants` are already unreachable once `pollingOptions` is never asked
  for an ousted seat.

## Tests

`tests/cards/library-verify-wave-320.test.ts` — `7560.100722` covers:
- positive control at 2 pool: burn 1, cast the +3 votes, they tally;
- 1 pool: the ability is offered, paying it ousts immediately, no grant can
  be cast, result 0/0;
- 1 pool after a prior 2-vote cast: the self-oust removes those votes from
  the tally as well;
- the `ANK 20180719-4` G00014 once-per-turn test and the blood-hunt Ferraille
  test confirm the unchanged parts.
