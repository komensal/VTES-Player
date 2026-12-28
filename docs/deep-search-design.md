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

## 4. Not in this plan

Paid or cloud compute (local only). Changing the information boundary. Human game logs as training data (the
owner prefers self-play; logs are kept for review only).
