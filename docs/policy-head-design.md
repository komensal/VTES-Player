# Policy head distilled from the planner (deep-search-design.md §3, "a policy head distilled from search")

Status: design 2026-12-30; stages 1 (recording) and 2 (the head in the trainer and in `model.ts`, parity fixture
`policy-model.json`) built the same day. A generation run with `--record-plans` trains the head with its value
network (`--policy`). Use 1 is built as an option (`PlannerOptions.policyTop`, `priorOrder`;
`tests/ai/value/policy-prior.test.ts`) and is off until a model with a trained head wins its bench. Uses 2 and 3
wait for that.

## 0. What "the search" is here

The value search that plays in the league is the round planner (`src/ai/value/planner.ts`): at the start of its
turn a seat generates at most 12 candidate round intents (`candidates.ts`), plays the coming turn out for each on
sampled worlds, rates the next-turn position with the value network, and adopts the best. Its cost is the
simulations: ~2,000 simulated engine decisions a plan. The other seats inside those simulations are the
heuristic opponent model (`opponents: "reactive"`), not a planner.

A policy head is a cheap guess at the planner's verdict from the position alone, one network evaluation.

## 1. The output: 13 candidate classes

Every candidate the generator can make falls into exactly one fixed class, in the generator's own order:

| class | label | | class | label |
|---|---|---|---|---|
| 0 | `empty` | | 7 | `build+inf:` the first influence target |
| 1–4 | `build`, `pressure`, `defend`, `race` | | 8 | `build+inf:` the second |
| 5 | `pressure>`prey | | 9–12 | `defend`, `build`, `pressure`, `race` `+reserve:` blocker |
| 6 | `race>`prey | | | |

`candidateClass(label, index)` maps a label to its class (`build+inf` by its position among the `build+inf`
labels). The head is 13 logits; the classes absent from a position are masked out, so the policy is a
distribution over the candidates that position really has. A class names an intent the generator rebuilds from
the same view, so "class 6" is always a whole valid intent.

## 2. The target

A plan sample is (position encoded from the planning seat's `masked`, the classes offered, each rated
candidate's value, the chosen class). Two targets are possible; both are stored so the choice is the trainer's:

- **the verdict**: cross-entropy on the chosen class (what the planner did);
- **the soft target**: softmax of the rated values at temperature τ (VP units; τ ≈ 0.25 to start), unrated
  candidates (null value, or cut by the budget) excluded. It keeps "two intents nearly tied" information the
  verdict throws away, which is the point of distillation.

## 3. Where it is used (each one benched before it goes live, as every bot change)

1. **Prior for the planner** (the first use): order the candidates by the policy and give successive halving's
   first stage to the top K by policy instead of all of them. Same plan quality for less work, or a deeper look
   at the likely ones for the same work. Bench: planner with prior vs without, at equal work budget.
2. **A planner-free bot**: tactician + the policy's argmax intent each turn. Costs one evaluation a turn: the
   "small bot" of the inference budget (memory: a small/large pair is fine if quality clearly improves). Bench
   vs the heuristic and vs the full planner.
3. **Opponent model inside the planner** (last, the largest change): the simulated other seats adopt their own
   policy intent and play the tactician, instead of the heuristic passer. Each simulated seat is evaluated from
   ITS `redactFor` view of the simulated world, so the information boundary holds.

## 4. Network

The policy head sits on the value network's trunk (the same pooled entity embedding and scalars): one more
linear layer to 13 logits. One evaluation gives value and policy. Training is joint on the generation's data:
value loss on the value samples as now, plus λ_π × the policy loss on the plan samples. A model without the head
(every model before it) answers no policy and every use falls back to today's behaviour. The model file gains
`sizes.policy: 13` and weights `pol_w`/`pol_b`; `model.ts` reads them only when present. The TypeScript/Python
parity fixture gets a policy model.

## 5. Stages

1. **Record plan samples in self-play** (built). `playValueGame` asks each agent, after it decides, for a new
   plan (`planRecord()` on `PlannerStrategist`, delegated by `ExploringAgent`), encodes the `masked` the plan was
   made from (encoding 1, and 2 in dual runs), and the shard writes them to `plans-NNNN.jsonl.gz` beside the
   shard, never into the value lines (the trainer reads only `shard-*.jsonl.gz` that have a `.meta.json`). Off
   by default (`RunSettings.recordPlans`); `--record-plans` turns it on. Gen-12's league planners produce
   roughly 10–20 plans per planner seat per game.
2. Trainer: the head, the joint loss, export; parity fixture; `model.ts` reads `policy`.
3. Use 1 (prior), benched. 4. Use 2 (small bot), benched. 5. Use 3 (opponent model), benched.

## 6. Not here

A policy over single engine decisions (option ids are open-ended; the tactician keeps them). Any change to the
information boundary. Paid or cloud compute.
