# Deep search: a tree over the bot's own decisions (plan, 2026-12-28)

## 0. Why

Value search (`SearchAgent` + the value network) looks ONE decision ahead: it applies each option on a copy of
what the seat can see, settles, and asks the network (`docs/value-search-bot-design.md` §1). It sees the cost of
a move before its benefit (§11.1), and nine generations of self-play have stopped moving its strength (gen-5,
gen-8, gen-9 all tie their champions). AlphaZero's strength came from searching thousands of positions per move
with the network guiding the search, not from the network alone.

The one deeper attempt so far, `horizon=round` (§10), simulated the whole round with heuristic replies for the
other seats and LOST (−0.118 VP). The lesson for this plan: depth with a naive model of the opponents hurts.
So depth comes first where the bot is in control — its own turn — and the opponents enter the tree only once
the network can read them (§13 measured that it cannot yet: a rival's VP moves its answer by up to 0.9).

## 1. Thinking-time budget (owner, 2026-12-28)

| decision | budget in live play |
|---|---|
| reactive: block or not, how to vote | a few seconds, at most ~10–15 s per ACTION (not per window) |
| own turn: what to do before an action | tens of seconds |
| follow-ups inside a chosen action (modifiers, linked choices) | seconds |
| trivial windows (single option, idle passes) | immediate |

Benches and self-play use fixed simulation counts, not wall time, so they stay deterministic (principle 2).

## 2. Stages, each gated by a bench

| stage | what | gate |
|---|---|---|
| A | **Measure** the cost of one simulated move (clone + apply + settle) and one network evaluation, on this machine, single thread; derive simulations per second and per budget row of §1 | numbers here, §3 |
| B | **Own-turn tree (MCTS)**: at a decision in the seat's own turn, a tree over its own choices until the end of its turn; other seats' windows inside the turn answered by the Balanced policy (as `replies=model` does); leaves valued by the network; priors from the policy's scores (PUCT). Re-uses the tree for the follow-up decisions of the same turn | promotion bench vs gen-8 search, 200 deals |
| C | **Table value head**: one encoding, the expected final VP of EVERY seat (a tree with five seats needs five values per leaf; five separate evaluations cost 5×). Add explicit threat inputs (predator's bleed against own pool, rounds to oust) — the §13 weakness | §13 probes improve; bench |
| D | **Round tree**: other seats' turns inside the tree, each seat maximising its own value (max^n) | bench vs stage B |
| E | **AlphaZero loop**: self-play with the tree; a policy head trained on the tree's visit counts, the value head on outcomes; generations benched as now | each generation benched |

Hidden information stays as it is: the tree searches `redactFor(state, seat)` only, determinizes only its own
library from its own deck list (owner ruling 2026-09-06); other seats' hands stay blank.

## 3. Speed (stage A answers this)

Games already run on the CPU: the engine is TypeScript, and benches and self-play use 14 worker processes on the
16 hardware threads. A GPU only helps the network part, and only in batches. Where the time can come from:

1. **Profile one simulated move.** The likely hot spot is copying the whole game state for every candidate
   (`structuredClone`); an undo log or copy-on-write state could cut it severalfold.
2. **Batch the network**: evaluate a tree's pending leaves together (one call for many positions).
3. **Cache** leaf values by position within one decision.
4. **Spend the budget where §1 allows it**: tens of seconds before an action, nothing on trivial windows.

Self-play in stage E is the hard limit: a tree bot is ~100× slower per game than today's, so a night gives
1–2 thousand games instead of 20 thousand. Stage A says whether that is enough or whether 1–3 come first.

## 5. Status (update in place)

**Stage A — done** (branch `perf/sim-speed`). `simCopy` (JSON round trip with the logs shared) replaced
`structuredClone` in the search, and `chooseKnown` reuses a world's enumerated decision across candidates. Six
replayed deals made identical decisions at about 2.3x the speed (11-16 s per deal instead of 25-38 s).

**Stage B — the first version (with the faults below) did not win:** `tree=48` against one-ply, 200 mixed deals, −0.070 VP per deal, margin 0.071 (no difference proven; per game −0.070), about 4x the time. `tree=N` (max backup on one
determinized world, root options opened in policy order, the final pick by one-ply's rule). The 2026-12-28
external review found two faults, fixed in v0.17.71: (1) a node was opened at ANY decision of this seat, also
mid-action, and valued there (minion locked, cost paid, nothing gained), which priced every action with a
follow-up below ending the phase; nodes now open only where nothing is in flight, and inside an action the seat
answers as `settle` does; (2) the rule for opening a sibling compared a node's value with its best child's,
which under max backup are the same number, so it needed O(m^2) visits to open m options; it is now
progressive widening (open while children < sqrt(visits)). Still open: one world only (the tree can "see" its
own next draws), no tree reuse across the decisions of one turn, no batching of leaves.

**Stage C — in training.** `--table` (six heads: own VP, oust, the VP of prey, grand-prey, grand-predator,
predator) and `--residual` (each VP head gives the VP still to come, softplus, on top of the VP the slot has
banked: VP never decrease, and the plain head learned banked VP at a slope of 0.64, so finishing a 1-pool prey
looked like a loss of 0.37 VP — review finding). Python/TypeScript parity fixtures for both. First model (`data/value/stage-c2`, gens 5-9, 12 epochs, 28 min on the GPU with the data on the card):
validation VP error 1.216 (mean predictor 1.588), table slots 1.26-1.32. Common-sense probes (12 games) against
gen-8: own VP +1 moves it by 0.98 (gen-8 0.67); wrong-way rates fall (own pool at 1: 0% vs 7%; own vampire
removed 0% vs 4%; hand one card fewer 6% vs 18%; predator pool +6 30% vs 48%); a rival's +1 VP still moves it
(27%, up to ±0.95). Bench as value search against gen-8: queued. The threat inputs
(predator's bleed against own pool, rounds to oust) are NOT in the encoding yet: they need `ENCODING_VERSION` 2.

**Review fixes outside the tree** (each behind a switch until a bench proves it, `value-search:…,<switch>`):
`ownvotes` (the searching seat votes in its own simulated referendums — it abstained, so every political
action was valued as failing), `vpfloor` (a live seat is worth at least its banked VP), `cover` (the candidate
cap keeps the best option of every card before filling by policy score), `fixes` = all three. Bench verdicts
are now also printed with the DEAL as the unit (`per deal: …`), which on mixed tables is the tighter and
correct margin.

**Review-fix benches** (200 mixed deals, per-deal margin): `fixes` (ownvotes+vpfloor+cover) against plain value
search −0.031 VP, margin 0.071 — no difference; `bleedcards` in value search +0.019, margin 0.069 — no
difference (the heuristic's +0.310 does not carry over: in value search the network already weighs the bleed).
Neither is switched on.

**gen-9 promoted (2026-12-29 00:05):** value search with gen-9 against the live gen-8, 200 mixed deals:
+0.091 VP per deal, margin 0.072 — proven. `models/value/search.json` and `champion.json` are now gen-9;
gen-8 is kept as `models/value/search-2026-12-27-gen8.json` (copy it back over `search.json` to revert).

**More verdicts (2026-12-29):** stage-C residual table model in value search against gen-8: −0.069 VP,
margin 0.075 — no difference, not promoted (its better probes did not turn into play). Bleed-card pricing on
the plain heuristic: `balanced:bleedcards` against Balanced, 400 deals, +0.328 VP, margin 0.049 — proven,
`bleedActionCards` now 1 by default (perf/sim-speed, v0.17.74).

**Stage B switched on (2026-12-29 05:10):** the fixed tree (`tree=48`) against plain value search with gen-9,
400 mixed deals: +0.089 VP per deal, margin 0.050 — proven (the 200-deal run had +0.061, margin 0.067). The
learned seat (`learnedAgent`, src/ui/botagent.ts) now runs `treeSims: 48`; Node timing median 61 ms, max 0.3 s.

**tree=96 against tree=48** (200 deals): +0.029 VP, margin 0.074 — no difference; 48 stays. Generation 10
(gen-9 as generator, the gen-9 recipe) started 2026-12-29 ~08:00.

**Gen-10 (2026-12-29): not promoted.** 277,090 self-play games, validation VP error 1.205 (gen-9 1.217); the sequential promotion bench ran all five looks (1,000 deals): +0.005 VP, SE 0.016 — a dead heat. The v1 encoding on the precon mix has reached its ceiling; next is encoding v2 with card-content vectors and the TWDA/owner deck mix (`docs/value-encoding-v2-design.md`). Live play stays on gen-9.

**Encoding v2, traits v2 and the deck mixes (built, 2026-12-30).** Encoding v2 is in `src/ai/value/encode.ts` beside v1 (stun/corruption per minion, titles/votes/locked/stunned per slot, the live frame); v1 stays byte-identical and the default. A model names its encoding, `model.ts` predicts with it and refuses the other; self-play can record both (`--dual-encoding`) and the trainer reads v2 (`--encoding 2`), with an encoding-2 parity fixture (TypeScript and Python agree to 5e-8). Card traits v2 (`--traits-v2`) append an engine-effect block from `CardSpec`s and an offline card-text block to the v1 traits. The self-play deck pool draws TWDA, owner, log, random and precon decks with balancing and a 10% TWDA hold-out (`config/value-mix-v2.json`); `config/value-mix-v3.json` draws proven TWDA archetypes `1 + ln(wins)` times as often (their share of TWDA draws 21% → 43%; `config/twda-archetype-members.json`, 932 decks in 183 archetypes).

**Policy head (stages 1–2 built, 2026-12-30; `docs/policy-head-design.md`).** `--record-plans` writes every planner decision (position in encodings 1/2, offered classes, values, survivors, chosen) to plan files beside the shard; the trainer learns the 13-class head jointly with the value head (`--policy`, soft targets at τ 0.25 or the chosen class) and the model file carries `pol_w`/`pol_b`, read by `model.ts`; policy parity fixture included. Use 1 (planner prior: `PlannerOptions.policyTop`/`priorOrder`) is built and off until a model with a trained head wins a bench; uses 2 (small planner-free bot) and 3 (opponent model) wait for that.

**Gen-11 (started 2026-12-29, resumed 2026-12-30).** 20,000 games with `--league --traits-v2 --mix config/value-mix-v2.json`, training on the gen-11 replay plus gens 1–10. It stalled at 71/80 shards with 9 workers spinning in a synchronous engine loop (not a deadlock): in combat a minion who cannot strike (Hidden Lurker's first round, a blocking Matasuntha) gained additional strikes (Blur superior, 2). `allStrikersChosen` let the additional sub-round proceed with a null strike on a side that could not declare one, but `resolveStrikes` decremented `additionalStrikes` only for a side whose strike object existed, so `damageResolution` reopened `chooseStrike` forever. Fixed in `8a8589a`: an additional sub-round spends one additional strike from every side that has one (the additional strikes are gained uselessly, LSJ 19970814-2), with a regression test in `tests/cards/library-verify-wave-224.test.ts`. The 9 stuck workers were stopped and the run resumed for the remaining 9 shards (2,250 games). Result pending.

**Order after the review:** benches of `fixes`, `bleedcards` (value search), gen-9 as value search; the fixed
tree; stage C model as value search; then a policy head distilled from search decisions (replacing the
heuristic as prior and opponent model) before any round tree. Stage D and E stay last.

## 6. The tree on several worlds (2027-01-01)

Stage B ran its tree on ONE world: this seat's own library shuffled, every other seat's hand still masked — so
in the simulation the table never answered with a card it holds. `worlds=K` runs the tree K times (`treeSims`
each) and averages each root option's gain (child value minus that world's root value) over the worlds that
opened it; the final pick is one-ply's rule on the averaged gains. `belief` builds each world with `sampleWorld`
(belief.ts: the other seats' face-down cards guessed from public reference lists), so blocks, reactions and
combat cards can appear in the simulation. `worlds=1` without `belief` is exactly the earlier tree (tested).
Bench (2027-01-01, 400 mixed deals, frozen 393ae8b): `tree=12,worlds=4,belief` (the same 48 simulations split over
four worlds) against `tree=48`: the single tree is AHEAD by 0.053 VP (margin 0.051), 1 game of 2000 hit the
20,000-decision cap (seed 324, not yet examined). Splitting the budget costs more depth than the guessed hands
buy back. `worlds=4` at 48 simulations each is four times the thinking time and was not benched. Off.

## 7. An ordering prior for the tree (2027-01-01, design only)

The tree opens root options in the heuristic policy's order (`order` in `treeDecide`) and widens progressively,
so the order decides which options are ever simulated. The policy head of docs/policy-head-design.md cannot
serve: it scores the planner's 13 round-intent classes, not the options of one decision. An ordering prior needs
a PER-OPTION scorer: (position encoded for the deciding seat, option features) → logit, trained on the tree's own
root visit counts or final pick. Steps: (1) record (masked encoding, offered option ids, the tree's per-option
gains and pick) from SearchAgent self-play — generation runs today record the planner, not the tree; (2) an
option embedding from the card vocabulary plus the option kind; (3) train beside the value head; (4) `prior=net`
in the value-search spec reorders `order` and, as a second switch, replaces the policy term in the final pick.
Bench each switch against `tree=48`, 400 deals. Not started: step 1 needs a SearchAgent self-play run.

## 4. Not in this plan

Paid or cloud compute (local only). Changing the information boundary. Human game logs as training data (the
owner prefers self-play; logs are kept for review only).
