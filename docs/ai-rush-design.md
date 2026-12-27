# AI: pricing an enter-combat ("rush") action

Status: **BUILT, v0.15.46** (2026-12-27, branch `rush-heuristic` off `feature/siec-wartosci-v2` @ 0ae6942).
The bots now rush; the weights are calibrated to be neutral on non-rush play (§6.2–§6.4). **No strength claim.**
Owner of the code: `src/ai/heuristic.ts` `scorePlay` / `score` (`useEntryAction`).

## 1. The defect, measured

`docs/house-decks.md` "Measured with bots": over 10 games the Wild Hunt seat chose an enter-combat action
**0 times in its 134 legal offers** (Bum's Rush 57, Taunt the Caged Beast 42, Harass 35); Bruiser 1 Taunt;
the Gangrel precon's Deep Song 0 of 65. No bot on the platform rushes. (That list's Abuse of Power and
Pillars Fall carry a Path of Caine icon no Wild Hunt vampire has; the engine offered them because it does
not enforce Path icons. The deck dropped them in `0ae6942`, v0.15.45, and they are not evidence here.)
Three causes, read in the code:

1. **A rush at a rival's minion is priced as a gift.** `scorePlay`'s "do not give cards away" guard returns
   `selfOustGuard` (-1000) for any play whose `params.target` is another seat's minion unless an effect is
   tagged `deny`, `damage`, `poolDrain` or `steal`. A rush (`actionEnterCombat`) summarises to `combat` only,
   so Bum's Rush at a rival is -1000 — and so are Deep Song [ANI], Line Brawl, Hunter's Mark, Big Game. The
   guard is right for Vessel (the owner's report that created it) and wrong for a fight.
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
Hunt's 16 enter-combat cards cannot enter combat here** (Taunt ×5, Harass ×2; the real ones are Bum's Rush ×5,
Big Game ×2 and Deep Song ×2 at superior), so part of its VP is a card artifact, not an AI one. This design does not port card fixes (they belong to the buggy-cards work and would conflict with it);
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
- **Printed payoffs are NOT priced in this version** (Abuse of Power's pool burn, Pillars Fall's +1 bleed,
  Hunting the Beast's blood): the option does not carry them, and reading them by card name would be a
  second reading of the spec. A follow-up, if Path of Caine (the one promotion deck that plays them, legally)
  shows it matters.

`score = playCard + costs + effectValue (unchanged) + gain − risk`. A rush at **my own** minion
scores `pass − 1`: fighting yourself is never this policy's plan.

Starting weights — **superseded by §6.2: `rushTorpor` ships at 8, and the relation share is split into
`rushRelationPrey` 1 / `rushRelationPredator` 1 / `rushRelationCross` 0.5** (all in `Weights`, so `--weights` can argue with them): `rush 1` (the switch; **0 restores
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

**Measured, and the gap does not bite on Wild Hunt** (10 deals, seat under test on the new policy, others on
the old): 16 rushes (Bum's Rush 11, Big Game 3, Deep Song 2); **11 targets to torpor**, 1 own actor to torpor,
every combat over in one round. Wolf Claws ×11, Form of the Wolf ×4, Bone Spur ×3, Claws of the Dead ×2 were
played at `combat.beforeRange` — they make the HAND strike aggravated or stronger — and the strike chosen was
the hand (12) or Scorpion Sting (4). So the strike scorer's `>=` approximation is left alone here; it is a
separate question for blocks and for other decks.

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

1. Paired deck-eval, 120+ deals, 5 seats, `balanced` vs `balanced` with `rush=0`, on Wild Hunt (its baseline
   RE-RUN on the `0ae6942` list — `docs/house-decks.md`'s numbers are the old list) **and** on Brujah /
   Banu Haqim / Path of Caine (the promotion decks with real rush cards: Line Brawl ×6; Hunter's Mark ×4,
   Fleetness ×2; Abuse of Power ×3 and Pillars Fall ×3, legal there), plus the rush offered→chosen rate.
   `scripts/deck-eval.mts` committed from the scratch versions, pointed at this tree, not at siec2.
2. `npx tsx scripts/aibench.mts --promotion --deals 200 --challenger balanced --vs balanced:norush` (add
   `norush` to `policies.ts`) so non-rush decks are not made worse; **negative control** `balanced` vs
   `balanced` must be a dead heat.
3. At most 4 workers while generation 8 runs (CPU measured at 100% with 24 node processes on 2026-12-27).

## 6.1 Bench A — the first weights (§3), and they do not pay

`scripts/deck-eval.mts`, 120 paired deals, 5 seats, seed 2027, the four other seats on the OLD policy
(`balanced:norush`); the seat under test plays each candidate on the same deal. Margins are 95%, paired by deal.

| Deck in the seat under test | old policy | new policy (§3 weights) | new − old | rushes chosen / offered (new) |
|---|---|---|---|---|
| Wild Hunt (`0ae6942` list) | 0.283 VP, 4.2% wins | 0.283 VP, 5.0% wins | **+0.000 ±0.106** | 236 / 560 decisions; 115 targets to torpor, 5 burned, 10 own actors down |
| Fifth Edition (Anarch) Gangrel | 1.608 VP, 36.7% | 1.275 VP, 27.5% | **−0.333 ±0.190** | 79 / 318; 46 torpor, 3 burned, 3 own down |
| Weenie Animalism (2024) | 0.508 VP, 7.5% | 0.508 VP, 7.5% | 0.000 | 1 / 50 |

(The old policy chose 3 rushes in 939 offers with Wild Hunt and 0 with the others — the defect reproduced.)

**Wild Hunt's baseline on the fixed list is 0.283 ±0.154 VP** (Gangrel precon 1.608, Weenie 0.508 on the same
deals) — the old list's 0.225 was inside that margin.

Reading: the bots now rush, and the fights go as priced — but **a torpor is not worth a bleed** to this policy.
Victory points come from ousting the prey, a rush spends the action that would have bled, and on the Gangrel
precon 79 Deep Song rushes displaced bleeds for a clear loss. The §3 weights over-price the fight. Calibrated
in §6.2.

## 6.2 The calibration sweep — `rushTorpor` 8 ships

Same instrument, 120 deals, others on the old policy. The candidate decks were only Gangrel and Wild Hunt, so
Weenie Animalism returned to the opponent pool and the baselines moved (Gangrel 1.400, Wild Hunt 0.283):
compare within this table only.

| Variant (on Balanced) | Gangrel precon, new − old | Wild Hunt, new − old | Wild Hunt rushes / torpors |
|---|---|---|---|
| **`rushTorpor=8`** | **−0.017 ±0.061** | **+0.067 ±0.100** | 118 / 63 (3 burned, 3 own down) |
| prey-focused (`rushRelationPredator=0.3`, `rushRelationCross=0.3`) | −0.083 ±0.117 | +0.042 ±0.166 | 206 / 108 |
| predator-focused (`rushRelationPrey=0.3`, `rushRelationCross=0.3`) | +0.008 ±0.110 | +0.025 ±0.179 | 196 / 99 |
| `rushTorpor=8` and prey-focused | −0.025 ±0.049 | +0.025 ±0.075 | 92 / 53 |

Every variant is inside its margin on both decks; none is a measured gain. `rushTorpor=8` ships because it is
the one that is **neutral on the Gangrel precon with a tight margin** and still has Wild Hunt play as a rush
deck. At 8 a sure torpor of a 5-capacity vampire is `0.7 × 13 + 2 = 11.1`, a little under a 1-bleed (12): the
bot rushes a big target, a burn, or when no bleed is the better action. Which relation matters most is not
established — the three shares stay at 1 / 1 / 0.5.

So the result is behavioural, not strength: **the bots now play enter-combat actions** (Wild Hunt 0 → 118 in
120 games), the fights go as priced (§4), and non-rush play is not made worse (§6.3, §6.4). Why torpor does
not convert into VP is the open question: a torpid vampire is rescued or leaves torpor, and VP come only from
ousting — a combat deck needs a plan to turn a cleared table into bleeds, which this policy does not have.

## 6.3 Bench B, and a valuation bug it found (Walk of Flame)

At `rushTorpor` 8, four more promotion decks with real rush cards (120 deals, others old policy):
Brujah +0.108 ±0.101 (64 rushes), Path of Caine +0.000 ±0.090 (41), Nosferatu −0.050 ±0.061 (12) — and
**Banu Haqim −0.267 ±0.223** (187 rushes, only 54 torpors, 14 own actors down).

The diagnostic (25 deals: what the old policy would have done at each rush, and how each fight ended):
31 rushes, 23 of them in place of a bleed, 13 torpors, 2 actors down. The deck holds **Walk of Flame**
("Not usable during the first round. Strike: 1R aggravated damage"). `rushValue` read its `aggravated` role
and priced a sure first-round torpor that the card cannot deliver — the bot then played hand strikes in the
fight (Walk of Flame offered 9 times, played 2).

Fix: `cardCombatRoles(name, "firstRound")` in `src/ai/soft-rules.ts` reads only the modes usable in the
first round (a mode or spec `usable: ["onlyAfterFirstRound"]` — 20 modes in the pool — and effects marked
`notFirstRound`). The opening round counts those; an aggravated strike usable later counts only on the press
path. Unit test with a positive control (Wolf Claws on the same table is a rush; Walk of Flame is the
bleed). Re-diagnosed: 22 rushes, 10 torpors, **0 actors down**, 13 in place of a bleed.

Printed riders on the rush card itself are still not priced (Hunter's Mark's optional press, its superior
"the opposing minion cannot strike"; Fleetness's maneuver) — §8.

## 6.4 The final bench — the shipped code, six rush decks

`scripts/deck-eval.mts`, 120 paired deals, seed 2027, others on the old policy, all six decks as candidates
(so all six are out of the opponent pool — baselines differ from §6.1–§6.3; compare within this table).

| Deck | old policy VP | new policy VP | new − old | rushes chosen / offered (new) | torpors / burns / own actors down |
|---|---|---|---|---|---|
| Fifth Edition (Anarch) Gangrel | 1.508 | 1.450 | −0.058 ±0.078 | 27 / 514 | 22 / 2 / 1 |
| Wild Hunt (`0ae6942`) | 0.433 | 0.375 | −0.058 ±0.149 | 146 / 845 | 77 / 4 / 8 |
| Fifth Edition (Anarch) Brujah | 1.458 | 1.442 | −0.017 ±0.170 | 79 / 1236 | 44 / 1 / 1 |
| Fifth Edition (Anarch) Banu Haqim | 1.983 | 1.992 | +0.008 ±0.180 | 139 / 1196 | 48 / 0 / 6 |
| Sabbat V5 Path of Caine | 1.375 | 1.425 | +0.050 ±0.127 | 40 / 1274 | 33 / 0 / 1 |
| Fifth Edition Nosferatu | 2.075 | 2.025 | −0.050 ±0.120 | 16 / 478 | 10 / 0 / 0 |

The old policy chose **1 rush in 6,117 offers** across these decks; the new one chose **447**, with 234
targets to torpor, 7 burned and 17 own actors down. Every deck is inside its margin; pooled over the six the
difference is **−0.021 ±0.058 VP** — neutral. Banu Haqim's −0.267 (§6.3) is gone with the Walk of Flame fix.
Brujah's +0.108 in §6.3 is now −0.017: the size of the noise at 120 deals.

## 6.5 The promotion bench, and its negative control

`npx tsx scripts/aibench.mts --promotion --deals 200 --challenger balanced --vs balanced:norush --workers 4`
(28 promotion decks, 200 deals × 5 rotations = 1,000 games):

- **Balanced 0.979 VP ±0.059 against Balanced-without-rush-pricing 0.977 ±0.072 — gap +0.002, NO
  DIFFERENCE PROVEN** (per-game margin ±0.097; paired per deal, ±0.019).
- Only four decks show any gap at all (Nosferatu +0.042, Banu Haqim −0.048, Brujah −0.024, Tzimisce +0.071,
  each over 7–8 deals, margins ~0.5); the other 24 play exactly as before — the change reaches only tables
  where a rush is offered (negative space).
- Negative control, `--challenger balanced --vs balanced`, same deals: gap 0.000, per-deal SE 0.000 — the
  instrument has no seat bias.

Verdict: **the change is behaviour, not strength.** The bots now take enter-combat actions when the fight
is worth one (0 → 447 rushes across six decks, §6.4) and decline losing ones; nothing measured got stronger
or weaker.

## 7. Consequence for the value net

The heuristic plays the heuristic seats in value-net self-play and seeds the Learned bot's candidates, so
merging this changes generation 9's tables. Merging is the owner's call.

## 8. Found, out of scope

- **Bleed action cards lose to a plain bleed.** Deep Song [ani] ("bleed with +1 bleed") scores
  `playCard + effectValue.bleed × 1` = 5 against a basic bleed's 12: an action card is not priced on the
  action scale. Likely holds back every bleed-modifier action card; a follow-up with its own bench.
- Bespoke rush handlers that do not declare `entersCombat` also miss Enrage's toll exemption.
- **The rush card's own riders are not priced**: Hunter's Mark's optional press and superior "the opposing
  minion cannot strike", Fleetness's maneuver, Abuse of Power's pool burn, Pillars Fall's +1 bleed. Each is
  a combat-frame rider the summary does not surface as a role.
- **Torpor does not turn into victory points** for this policy (§6.2): the bots clear a table and do not
  convert it. The open problem is the value function, not this price.
- Taunt the Caged Beast and Harass are stub specs on this branch (§1.1) — Wild Hunt's measured strength
  undercounts its list until the card fixes land.
- The engine does not enforce Path icons (KRCG `path_requirement`), so a Path of Caine card is offered to any
  vampire. Found by the owner on Wild Hunt's first list; an engine defect, left alone here.
