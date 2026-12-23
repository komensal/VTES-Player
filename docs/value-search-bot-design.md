# The learned bot: value search at the table

Status: stage 1 built in v0.15.28 (a selectable style). Stage 2, making it the default, waits on the benches in §3.

## 0. Why

On 2026-12-23 the night benches answered the question the value-network work had been circling
(`docs/value-network-design.md` §12):

- Generations 1 to 5 of the planner tie with each other. Generation 5 against champion generation 1 came out
  +0.008 ±0.035 VP over 1,000 deals.
- The game's own luck is at least 80% of the value network's error. The noise floor is 1.086 VP; the network's
  error is 1.216 VP.
- **Value search** (`SearchAgent` with the value model in place of the weight sum, D8) beat the planner by
  **+0.352 ±0.045 VP** over 400 deals, on all three promotion precons.

So the network is good enough. How it is used is what matters. The planner rates a few round intents once per
turn. Value search rates every candidate move at every decision: it plays the move on a copy of what the seat
can see and reads the network.

## 1. What is built (stage 1)

- A playstyle **`learned`**, labelled "Learned (value search)" (`src/ai/playstyles.ts`). Its weight overlay is
  Balanced's survival trio at the default values. Every style must state those (ai-pool-preservation §4), so
  the bot plays exactly Balanced's weights. The search's own policy is built with no overlay, which is Balanced.
  That is what was benched.
- `botAgentFor` (`src/ui/botagent.ts`, the one place a bot is built) builds, for `learned`:
  `SafeAgent(SearchAgent({ registry, seed: seatSeed(seat), valueModel }))`. The `valueModel` is the champion
  file the planner engine already loads (`src/ui/planner-engine.ts`, `models/value/champion.json`, parsed by
  `parseValueModel`). There is one loader, not a second fetch.
- **No model, no stop.** While the champion file is missing or still loading, the seat plays the Balanced
  heuristic (the overlay above). It keeps the style, and a save remembers it, so the seat is a learned bot again once the model
  is there. This is the same rule as the planner (a planner never stops a game).
- With a strategist engine on the seat (the two-layer seat), `learned` is not offered. It is a whole bot, not a
  tactician weight set. This is the same filter as `neural` and `ollama` (`shell.ts`).
- The hidden-information boundary is unchanged. `SearchAgent` searches only `redactFor(state, seat)` and
  determinizes only its own library from its own deck list (ai-v2-design §6, owner ruling 2026-09-06).

## 2. Cost

Measured in node on two 5-seat value-search games, with all 16 hardware threads busy with benches (so this is
pessimistic): 4,228 decisions, mean 15 ms, median 0 ms (single-option decisions are free), p90 40 ms,
p99 300 ms, max 0.67 s. That is on the main thread. Bots already pause between moves, so this fits without a
worker. A worker host like the planner's is the fix if a slow browser shows freezes.

## 3. Stage 2: the default (not built)

Make `learned` the fallback style in `playstyleFor` when the model is ready, instead of `balanced`. A deck's
own style and a Profile override still win. Gate: value search must hold its lead in 400-deal benches against
the champion planner and against Balanced (`data/value/search-2026-12-23/`). The champion file must be the one
benched, so value search is also benched with `models/value/champion.json` as its evaluator, not only gen-5.
