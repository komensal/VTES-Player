# Lingering conditional bleed modifiers

Status: verification correction, 2026-12-12. First card: Foreshadowing
Destruction (100765), from the priority verification batch.

## Official rule

Foreshadowing Destruction prints:

> Only usable during a bleed action.
> [dom] +1 bleed (limited).
> [DOM] +3 bleed if the target Methuselah has 9 or fewer pool (limited).

The fifth-edition rulebook, p. 50 (`docs/rules-reference/rulebook-fifth-edition.md`),
says that superior played against a target with 10 or more pool has a
**lingering effect**: +3 if the target happens to fall to 9 or less. While it
is not increasing the bleed, another limited bleed modifier may be played
before or after it. The same passage is carried by PIB 20110817 and RTR
20191031. RTR 20191031 and ANK 20211019-2 add that if the bonus is lost during
the action (their example is Deflection to another target), it stops occupying
the limited slot and another bleed modifier may be used.

This is not a snapshot taken when the card resolves. The condition and the
limited-slot occupation are both live properties of the action.

## Model

`BleedAmountModified` keeps its unconditional `delta` and gains an optional
conditional component for the target-pool condition. `currentBleed` evaluates
that component against the action's **current** target and that target's
**current** pool. A redirect therefore needs no special cancellation event:
the ordinary `TargetChanged` reducer changes the target and the derived bleed
changes with it.

The limited-modifier legality check uses the same effective-delta helper as
`currentBleed`. Thus a zero-contribution Foreshadowing Destruction does not
block another limited modifier, an active +3 does, and losing the condition
frees the slot. The play gate also checks whether this card's conditional
component is currently active: an already occupied limited slot bars superior
at 9 or fewer pool, but not its legal zero-effect play at 10 or more.

Only `targetPoolAtMost` uses this lingering representation in this change.
Other modifier conditions retain their existing snapshot behaviour; this is a
targeted correction, not a claim about other cards.

## Tests

`tests/cards/library-verify-wave-247.test.ts` covers superior before and after
another limited modifier at 10 pool, the bonus appearing when pool falls to
9, the slot closing while the bonus is active, and a Deflection from a 9-pool
target to a 10-pool target removing the bonus and reopening the slot. Basic
+1 and the bleed-only gate receive positive and negative controls.
