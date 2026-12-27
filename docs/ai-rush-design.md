# AI: pricing an enter-combat ("rush") action

Status: **DESIGNED, NOT BUILT** (2026-12-27, branch `rush-heuristic` off `feature/siec-wartosci-v2` @ ced5cc3).
Owner of the code: `src/ai/heuristic.ts` `scorePlay` / `score` (`useEntryAction`).

## 1. The defect, measured

`docs/house-decks.md` "Measured with bots": over 10 games the Wild Hunt seat chose an enter-combat action
**0 times in 213 offers**; Bruiser 1 in 47; the Gangrel precon's Deep Song 0 of 65. No bot on the platform
rushes. Three causes, read in the code:

1. **A rush at a rival's minion is priced as a gift.** `scorePlay`'s "do not give cards away" guard returns
   `selfOustGuard` (-1000) for any play whose `params.target` is another seat's minion unless an effect is
   tagged `deny`, `damage`, `poolDrain` or `steal`. A rush (`actionEnterCombat`) summarises to `combat` only,
   so Bum's Rush, Pillars Fall, Abuse of Power, Deep Song [ANI], Line Brawl, Hunter's Mark at a rival are
   all -1000. The guard is right for Vessel (the owner's report that created it) and wrong for a fight.
2. **Nothing values the fight.** `effectValue.combat` is 0 (measured, `DEFAULT_WEIGHTS` comment), so even an
   unguarded rush scores `playCard` (2) against a bleed's `bleedPrey + bleedPerPoint × bleed` (12+).
3. **Granted rushes** (`useEntryAction` with `entersCombat: true` — Red List hunt, rush grants on cards in
   play) score a flat `playCard` (2), so they lose to every bleed for the same reason.

Value search (`src/ai/search.ts`) orders candidates by this score and keeps the top `maxOptions` (24); at
-1000 a rush is never simulated, so the learned bot inherits the defect.

### 1.1 Not a mis-tag: two of Wild Hunt's rush cards are stub SPECS on this branch

"Taunt's [ani] mode is summarised as `stealth 1`" is true, but `summary.ts` is right — the **spec** is
wrong. On `feature/siec-wartosci-v2` (and `main`):

| Card | spec here | printed | audit (`docs/card-audit/manual-findings.json`, main) |
|---|---|---|---|
| Taunt the Caged Beast | `[ani] modifyStealth 1` | `[ani] Ⓓ Enter combat with any vampire, with an optional maneuver`; `[ANI]` predator's and prey's vampires fight | CODE_DISCREPANCY |
| Harass | `press` | `Ⓓ Enter combat with a vampire with 3 or fewer blood or a locked minion`, +1 continue-press | CONFIRMED_BUG |

Both play as actions that do nothing. `fix/buggy-cards` (v0.17.35) has fixed Harass and not Taunt. **7 of Wild
Hunt's 16 enter-combat cards cannot enter combat here**, so part of its 0.225 VP is a card artifact, not an AI
one. This design does not port card fixes (they belong to the buggy-cards work and would conflict with it);
it is measured on the rush cards that are real here. The AI change is correct for Taunt and Harass the day
their specs are fixed, because it keys on `entersCombat`, not on card names.

## 2. Which plays are rushes: the engine says

The handler already answers it: `handler.entersCombat(level)` (compile.ts, "an action to enter combat",
used by Enrage's toll gate). **Surface it on the `playCard` option** as `entersCombat?: true`, in the one
central backfill in `cards.ts` that already attaches `cost`, `effects` and `combat` to every `playCard`
option — the same field `useEntryAction` options already carry. Per MODE, so Deep Song's basic (a bleed)
is not a rush and its superior is. A bespoke handler that declares `entersCombat` gets it for free; one that
does not keeps today's scoring (an honest gap, same as its missing `effects`).

Not a new `PlayEffectTag` or `CombatRole`: the value net does not read either today (`card-traits.ts` reads
the registry only), but a vocabulary change is a wider promise than one optional field.

## 3. The valuation (what the view shows, nothing hidden)

`rushValue(actor, target)` replaces the gift guard **only** for an option with `entersCombat` and a
`params.target`. Every other targeted play keeps the guard exactly as it is (Vessel stays refused).

Read from the `PlayerView` only — never the target's hand (owner ruling 2026-09-06):

- **My side.** `power(actor)` (printed strength plus attached statics), the actor's blood after the play's
  blood cost, and the cards **in my own hand** this actor may play by discipline (`mayPlayByDiscipline`),
  by fight role (`cardCombatRoles`, read from the public card definitions — the existing soft-rules
  precedent): `strike`/`strength` (+1 damage, one only: one strike a round), `aggravated`, `press`
  (a second round), `prevent`/`dodge` (my risk halves).
- **Their side.** The target's kind, blood (life, for an ally), capacity, `power(target)`, and its
  controller's relation to me (`relationTo`). Its hidden combat cards are not guessed: they are the
  `rushLand` discount below.

The arithmetic is the rulebook's (p. 32 mending, p. 33 aggravated and press), round 1 at close range:

- `hit = power(actor) + boost`.
- **Down in round 1:** a vampire if `aggravated && hit ≥ 1` (aggravated cannot be mended: wounded, torpor)
  or `hit > blood` (normal damage beyond its blood leaves it wounded); an ally if `hit ≥ life`.
  **Strictly greater** for normal damage: a vampire that mends with its last blood is empty, not torpid.
- **Burned outright:** a vampire with `aggravated && hit − 1 > blood` (the excess must be paid in blood).
- **With a press** and no aggravated: down in round 2 if `2 × hit > blood` and my actor survives round 1.
- `pDown = rushLand` (round 1) or `rushLand²` (needs the press); else 0.
- `victim = (rushTorpor + rushPerCapacity × capacity + (burned ? rushBurn : 0)) × relation`, where relation is
  1 for prey and predator (blockers of my bleeds; bleeders of my pool) and `rushRelationCross` otherwise.
- `gain = pDown × victim`, or, when it cannot go down, `rushLand × min(hit, blood) × rushBloodDamage × relation`
  (blood it must burn to mend).
- **Risk, symmetric:** my actor goes down if `power(target) > my blood` (vampire) / `≥ life` (ally):
  `risk = rushLand × (rushTorpor + rushPerCapacity × my capacity)`, else the blood I lose ×
  `rushBloodDamage`; halved when I hold a playable prevent or dodge.
- **Printed payoffs** (card definitions, as above): Abuse of Power's pool burn on the target's controller
  `× bleedPerPoint × −poolWeight(that seat)` × P(only one combatant ready); Pillars Fall's `+1 bleed` attached
  to the actor `× bleedPerPoint × pDown`.

`score = playCard + costs + effectValue (unchanged) + gain − risk + payoff`. A rush at **my own** minion
scores `pass − 1`: fighting yourself is never this policy's plan.

Starting weights (all in `Weights`, so `--weights` can argue with them): `rush 1` (the switch; **0 restores
today's policy exactly**), `rushTorpor 14`, `rushPerCapacity 1`, `rushBurn 6`, `rushLand 0.7`,
`rushBloodDamage 0.5`, `rushRelationCross 0.5`. Calibration against a bleed (12 for 1 bleed): a sure torpor of
a 5-capacity prey vampire is `0.7 × 19 + 2 = 15.3` and beats it; the same fight with no way to take it down is
about 2.4 and loses — a pointless fight is declined.

**What varies across the option list** (the `richer-options-design.md` §8 law): the target's blood, power,
capacity and relation differ per rush option, and a rush differs from a bleed — so the term can change an
argmax, which a constant cannot.

## 4. The fight after the rush (to check, not assumed)

The valuation assumes the bot then plays the aggravated or damage card it counted. `scoreStrike` and the H5
rule may not: a bare hand strike is "lethal" at `power ≥ blood` (should be `>` for normal damage), worth 14,
while an aggravated strike card scores about 3.5, and H5 only rewards aggravated when `str + extra ≥ blood`
although any landed aggravated point torpors a vampire. Measure first (rush combats: strike chosen, torpor
rate); fix only if the bench shows the gap, and bench that fix separately — it touches every combat.

## 5. Tests (negative space)

- A rush at a rival is no longer -1000; a winnable rush (aggravated in hand, low-blood target) beats a 1-bleed.
- **A losing fight is declined:** strength 1, no combat cards, 6-blood target → below the bleed; a target that
  would torpor my actor and that I cannot drop → below the bleed.
- A rush at my own minion scores below `pass`.
- The gift guard still refuses Vessel-shaped plays (target a rival, no hostile tag, no `entersCombat`).
- Among rush targets, the lower-blood / prey target wins over the same fight cross-table.
- `rush: 0` gives exactly today's score for every case above.
- `entersCombat` appears on Bum's Rush and Deep Song superior options, not on Deep Song basic.

## 6. Measurement plan

1. Paired deck-eval, 120+ deals, 5 seats, `balanced` vs `balanced` with `rush=0`, on Wild Hunt **and** on
   Path of Caine / Brujah / Banu Haqim (the promotion decks with real rush cards: Abuse of Power ×3 and
   Pillars Fall ×3; Line Brawl ×6; Hunter's Mark ×4, Fleetness ×2), plus the rush offered→chosen rate.
   `scripts/deck-eval.mts` committed from the scratch versions, pointed at this tree, not at siec2.
2. `npx tsx scripts/aibench.mts --promotion --deals 200 --challenger balanced --vs balanced:norush` (add
   `norush` to `policies.ts`) so non-rush decks are not made worse; **negative control** `balanced` vs
   `balanced` must be a dead heat.
3. At most 4 workers while generation 8 runs (CPU measured at 100% with 24 node processes on 2026-12-27).

## 7. Consequence for the value net

The heuristic plays the heuristic seats in value-net self-play and seeds the Learned bot's candidates, so
merging this changes generation 9's tables. Merging is the owner's call.

## 8. Found, out of scope

- **Bleed action cards lose to a plain bleed.** Deep Song [ani] ("bleed with +1 bleed") scores
  `playCard + effectValue.bleed × 1` = 5 against a basic bleed's 12: an action card is not priced on the
  action scale. Likely holds back every bleed-modifier action card; a follow-up with its own bench.
- Bespoke rush handlers that do not declare `entersCombat` also miss Enrage's toll exemption.
