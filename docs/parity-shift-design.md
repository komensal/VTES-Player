# Parity Shift — short pool at referendum resolution

Status: implemented by the verification batch for 101353.

## Official text and rulings

Parity Shift says:

> Choose a Methuselah who has more pool than you do and allocate 3 of their
> pool among 1 or more other Methuselahs (including you). Successful
> referendum means the pool is distributed as you chose.

Two rulings determine what happens when pool changes after those terms:

- **LSJ 20041004**: after terms have been chosen, later pool changes do not
  invalidate the chosen Methuselah or the allocation.
- **LSJ 20010606** (especially messages 2, 9, 10 and 13): a chosen
  Methuselah cannot lose more pool than they have. If fewer than 3 remain,
  the referendum does not fizzle and the missing pool does not come from the
  blood bank. The caller chooses how to distribute the pool that remains,
  within the bounds of the stated allocation. **LSJ 20100527** repeats that
  the caller designates who receives one less and confirms that pool awarded
  by the effect can fund a Life Boon which saves the chosen Methuselah.

“Within the bounds of the stated allocation” is implemented literally per
recipient: each originally named recipient may receive from zero up to that
recipient's original allocation, and the awards must total the pool actually
available. A recipient can therefore be the one who gets less (or nothing),
but cannot receive more than was originally assigned to them. With no pool
left there is nothing to distribute and no follow-up choice.

## Implementation

The normal path is unchanged: burn 3 from the chosen seat and apply the
original allocation.

When the chosen seat has 1 or 2 pool at resolution, burn exactly that amount
and raise a mandatory `ChoiceFrame` for the caller with key `shortfall`. Its
plain-data params retain the original allocation and available amount. The
options enumerate every distribution of that amount among the original
recipients, capped by each recipient's original share. `applyChoice` grants
the selected distribution. At zero pool, burn and grant nothing.

The existing `referendumAftermath` scope spans this choice. Consequently the
chosen seat's oust is processed only after the award, and an awarded recipient
can use that pool for Life Boon before the oust completes [LSJ 20100527].

## Tests

`tests/cards/library-verify-wave-245.test.ts` covers:

- title and richer-Methuselah requirements, including the G00158 play gate;
- exact three-point allocations and failure negative space;
- fixed terms despite later pool changes [LSJ 20041004];
- capped burn and every legal shortfall distribution, with awards above the
  original per-recipient bounds rejected [LSJ 20010606];
- a Life Boon funded by the awarded pool [LSJ 20100527].
