# Proposal: a value network learned from self-play (stage 4)

## Why

The language-model strategist from `boty-2-liga` stops the game for about a
minute per plan (Nemotron Super: median 66 s, 31–128 s, `logs/strat`). A game
needs 47–75 plans. About 97% of that time is model reasoning, and fast free
providers do not fit a 17k-token plan into their limits. The owner wants bots
that are stronger and faster, and the game must stay free.

The heuristic bots cannot be pushed further by weights
(`docs/richer-options-design.md` §8). The one-ply search agent
(`src/ai/search.ts`) loses 1.08 VP because its position value is written by
hand (`docs/ai-v2-design.md` §5–§6). The Training Lab's neural policy cannot
learn the game as built: its 96 features carry no card identity, its critic is
unused, and its temperature is annealed inside the update.

Compute is available locally. A full 5-seat game runs at 1.5 games/s on one
thread (`npm run bench -- --deals 10 --seats 5 --precon Hecata`, measured
2026-12-20). The owner's machine (i7-10700KF, 8 cores / 16 threads, 32 GB RAM,
RTX 3070 8 GB) should reach about 8–10 games/s in parallel, roughly 30,000
games an hour. That is enough to learn a value function from bot-versus-bot
games, with no model in the loop and no cost per game.

## What Changes

- **Self-play data.** A Node command plays large batches of seeded bot games
  in parallel worker processes. It samples positions from each seat's masked
  view (`redactFor`, the existing hidden-information boundary) and labels each
  sample with that seat's final victory points. Tables mix decks, playstyles
  and standing intents, with some exploration, so the data covers positions a
  planner will reach.
- **A value network with card identity.** A seat-relative encoding of the
  masked state: per-card learned embeddings for every visible card (hand, own
  library composition, cards in play, ash heaps, uncontrolled region counts),
  plus numeric features (pool, blood, capacity, locks, counters, edge, VP,
  seat distances). Training runs in PyTorch on the GPU. Inference is a small
  pure-TypeScript forward pass that takes milliseconds in Node and in the
  browser, with no GPU and no Python.
- **The value replaces the hand-written evaluation.** The search agent can use
  the network instead of `SearchWeights`.
- **A planner strategist.** It plugs in through the intent seam of
  `boty-2-liga` as one more strategist. At the start of its seat's turn it
  builds a small set of candidate round intents and plays the turn out under
  each one with the intent tactician on copies of the masked state. It picks
  the intent whose result the network values highest. It needs no model, no
  network access and no waiting, and it runs within a fixed time budget.
- **Generations, gated by the bench.** Each generation trains on fresh games
  from the current champion. It is promoted only when a paired, seat-rotated
  mirror bench over several precons proves it better than the champion, with
  at least 100 deals per verdict. Every run writes a report.
- **One command for the owner.** A batch file runs one generation end to end
  (data, training, bench, report). It can be stopped and resumed, and it says
  plainly what it is doing and how long it expects to take.
- The Training Lab's PPO network is left as it is in this change, and the
  docs mark it superseded. Repairing or removing it is a later decision.

## Capabilities

### New Capabilities

- `selfplay-data`: parallel seeded self-play games and seat-safe, labelled
  position samples, written as resumable shards.
- `value-network`: the masked-state encoding with card identity, the model
  file format, training, and inference in TypeScript.
- `value-planner`: the planner strategist (candidate intents, turn
  simulation, opponent model limits, time budget, fallback), the value-based
  search agent, and how both appear as bot engines.
- `value-generations`: the generation loop, the multi-precon parallel bench
  gate, champion promotion and run reports.

### Modified Capabilities

None. `boty-2-liga`'s `bot-turn-intent` and `bot-engine-panel` are still
deltas inside that unarchived change. This change builds on them, but does not
change their requirements.

## Impact

- **Code:** new modules under `src/ai/` (encoder, value model, planner),
  `scripts/selfplay.mts`, `scripts/train_value.py`, a generation runner,
  extensions to `scripts/aibench.mts` (several precons, worker processes,
  new policies), and an engine-list entry for the planner.
- **Depends on** `boty-2-liga`: the intent seam, `IntentTactician`,
  `SafeAgent`, the bench policies and the engine panel. Work happens on top of
  `feature/boty-2-liga`.
- **Dependencies:** PyTorch with CUDA in a local virtual environment, training
  only (`docs/ml-training.md`). No new runtime dependency. `peerjs` stays the
  only one.
- **Files:** training data stays local and git-ignored, since it can run to
  gigabytes. The trained model is a small file in the repository so every copy
  of the game plays with it. Whether it ships on the published static site is
  the owner's decision (design, Open Questions).
- **Rules and the information boundary:** unchanged. The engine is not
  touched. Every sample and every simulation starts from `redactFor` for the
  deciding seat.
