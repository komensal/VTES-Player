# Proposal: value network v2 — faster self-play, a replay buffer, reacting opponents, card traits, engine fixes

## Why

Generation 1 was promoted (planner +0.205 VP over Balanced). Before generation 3
the owner asked for five improvements (2026-12-20). While preparing them, a sixth
problem turned up in the generation 2 data:

- **Generation 2 self-play corrupts its own games.** 2,339 of 20,000 games
  (2,323 of them planner tables) ended in an engine error ("illegal option …",
  "no decision pending"). Cause: `SearchAgent.determinize` returns the masked
  state ITSELF, not a copy, when the seat has no deck list (snapshot decks such
  as `playtest-decks.json`). The planner then runs a simulation engine on an
  object that shares `frames` and nested objects with the live game, and moves
  the live game on by several turns. Tables where the moved state happened to
  stay legal went on silently with a corrupted state, so their samples are bad too.
- **CPU.** `viewFor` + `redactFor` took 60% of a self-play worker's time
  (§6 of `docs/value-network-design.md`); the bots took 3.4%.
- **Lost data.** A generation trained only on its own folder unless
  `--also-train-on` was typed, and that flag was not stored in `state.json`, so a
  resumed run lost it.
- **Opponents that never scheme.** The planner rated plans against opponents that
  never play a card, so it ignored bounce, wakes, hidden intercept and combat cards.
- **Cards never seen in training.** The vocabulary has 4,129 cards; self-play
  uses 34 decks, so most embedding rows are never trained.
- **Engine defects** found by self-play (duplicate option ids, stale unlock
  effect, "no burnt vampire", "unknown minion").

## What changes

1. **Planner copy fix** (blocking): `determinize` always returns a fresh world;
   a test pins that a plan never changes the live state. Generation 2 games that
   were exposed to the defect are listed and left out of training.
2. **Hot path**: the masked state is computed once per decision and the view is
   built from it; `redactFor` reuses the masked log prefix it built before;
   single-option decisions skip the projection for agents that declare they do
   not need it. Output identical to the old functions (parity test on real games).
3. **Replay buffer**: from generation 2 the runner trains on the previous
   generations' self-play folders by default (window configurable, can be
   switched off), and records the list in `state.json`.
4. **Reacting opponents in the planner**: opponents' hidden hands are sampled
   from public information only (their deck list when the table publishes deck
   lists; otherwise a seeded belief from the cards they have shown, public
   reference decks and a per-discipline prior); the opponent model may play
   reactions and combat cards; candidates share the same sampled worlds
   (common random numbers) and the best are re-rated on more worlds
   (successive halving). The old planner stays available as
   `planner:<model>,opponents=passive` for the comparison bench.
5. **Card traits**: a fixed trait vector per card from the registry; training
   represents a card as `emb[card] + W·traits[card]`, and the export folds it
   into the embedding matrix, so the model file format, the encoder
   (`ENCODING_VERSION = 1`) and the TypeScript forward pass are unchanged.
6. **Engine fixes** for the self-play errors, each checked against the card's
   text and rulings, each with a regression test.

## Out of scope

- Running generation 3 (the owner starts it).
- Changing the shard format or the encoding.
- A language-model teacher.

## Impact

`src/engine/agent.ts`, `src/ai/batch.ts`, `src/ai/search.ts`,
`src/ai/value/*` (planner, selfplay-game, belief, card traits),
`scripts/value/*` (generation, policies, tables), `scripts/train_value.py`,
card handlers for the fixed defects, tests under `tests/ai/value/`,
`tests/engine/`, `tests/cards/`; `docs/value-network-design.md`.
