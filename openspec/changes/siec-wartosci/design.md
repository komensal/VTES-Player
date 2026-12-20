# Design: a value network learned from self-play

## Context

See proposal.md (Why) for motivation. These facts about the current tree shape
the approach:

- **The engine is headless, deterministic and cloneable.** Anything built
  here can clone a state, build `new VtesEngine(state, registry)` on it, and
  call `decision()` / `choose()`.
- **`redactFor(state, seat)` (`src/engine/agent.ts`) is the
  hidden-information boundary.** `tests/ai/information-boundary.test.ts`
  checks it per card instance. Redacted cards keep their slot but lose their
  identity.
- **`SearchAgent` (`src/ai/search.ts`) already does what we need, apart from
  the value.** It determinizes its own library from `deckList`, simulates one
  option on a clone, settles the action with every other seat passing (votes
  excepted), and evaluates the result with hand-written `SearchWeights`.
- **The intent seam exists.** `IntentTactician.adopt(intent)` takes an
  `Intent` (`src/ai/intent.ts`: posture, pressureTarget, actors, reserve,
  blockPolicy, influenceTarget, poolFloor, hold, avoid, politics).
  `standingIntent` re-adopts a fixed intent each turn. The bench already seats
  `--tactician`, `--intent`, `--search`, `--style` and `--safe`.
- **The bench is a paired, seat-rotated mirror** on one precon, single
  process, VP metric with a margin (`src/ai/bench.ts`, `scripts/aibench.mts`,
  `--max-turns` 60 by default).
- **There is a PyTorch hook.** The dev server spawns `scripts/train_ml.py`
  through `VTES_PYTHON`, and `docs/ml-training.md` documents a CUDA venv for
  the RTX 3070.
- **Measured throughput:** 1.5 heuristic games/s on one thread (50 games in
  32.9 s, 2026-12-20). The machine has 16 logical processors and 32 GB RAM.
- **The pool:** 4,129 unique cards (1,765 crypt, 2,364 library), all
  supported, 42 precons (`data/registry-report.txt`).

## Goals / Non-Goals

**Goals:**

- A learned value of a masked position, trained only on local self-play.
- A planner strategist that is stronger than the heuristic and plans in about
  a second, with no network and no cost.
- A loop the owner can start with a double-click and leave overnight, which
  promotes only proven improvements.

**Non-Goals:**

- No change to the engine, the rules or `redactFor`.
- No reading of opponents' deck lists, even with open decklists on. The
  network must work in tables where lists are hidden.
- No guessing of opponents' hands (determinization of opponents). Simulated
  opponents never play hidden cards.
- No language model in the loop. Using one as a teacher on a small set of
  positions is a later change.
- No repair or removal of the Training Lab's PPO network (see D1).
- No policy network that picks individual options. The tactician keeps
  playing the decisions.
- No TD or bootstrapped targets in the first version: outcome labels only.

## Decisions

### D1. Learn a value, keep the heuristic for moves

We learn V(masked position, seat) → expected final VP plus oust probability.
The heuristic tactician still plays each decision. The value judges whole
plans (the planner) or single moves (search).

- *Alternative: repair the PPO policy.* It scores every option of every
  decision from a terminal reward that arrives hundreds of decisions later.
  The action space reaches 2,168 options on one decision. Its three known
  defects are only the start. Rejected for this change. The docs mark it
  superseded, and the owner decides later whether to remove it.
- *Alternative: imitate the heuristic.* That caps the result at the
  heuristic. Rejected.
- *Alternative: full MCTS (AlphaZero style).* Hidden hands and five seats make
  opponent moves unmodellable here (`docs/ai-v2-design.md` §6), and the cost
  per decision is far beyond a second. Rejected.
- A value fits as a supervised regression (stable, cheap to train), and it
  plugs into two existing seams: `SearchAgent.evaluate` and the strategist.

### D2. Where samples are taken

The planner evaluates positions at the end of its own turn. The search agent
evaluates positions after one action settles, mid-turn. So each game is
sampled:

- at every turn boundary, for every seat still in the game, each from its own
  `redactFor` view, kept with a probability tuned to about 25 per game;
- at about 10 random "quiet" moments per game, where no action, combat, card
  play or referendum frame is open, for one random seat.

That is about 35 samples per game, or about 3.5 M for 100k games. Samples from
one game are correlated, so the train/validation split is made **by game**,
not by sample.

### D3. Encoding: seat-relative sets of card embeddings

- **Five seat slots** relative to the deciding seat: self, prey, grand-prey,
  grand-predator, predator. An ousted or missing seat gets an empty slot with
  a flag. Renaming seats does not change anything.
- **Card vocabulary:** every card in the registry by krcg id, plus `PAD`,
  `HIDDEN` (any card `redactFor` blanked) and `UNKNOWN` (a card not in the
  model's vocabulary). The vocabulary is stored in the model file. A redacted
  card is never special-cased by name: whatever the masking left is what the
  encoder sees.
- **Zones per slot, each a bag of entities:** ready minions; torpor; seat
  permanents; ash heap; uncontrolled region (as `HIDDEN` when masked);
  self only: hand, and remaining library composition (deck list minus what
  the owner can see has left it, exactly as `SearchAgent.determinize`
  counts). An entity vector is the card embedding plus a few numbers (blood or
  life, capacity, locked, counters), with attached cards' embeddings summed
  in.
- **Scalars per slot:** pool, VP, hand size, library size, crypt size, minion
  and capacity totals, edge, whose turn (relative), turn number.
- **Network:** a shared embedding (dimension 24–32), sum-pooled per zone and
  slot (DeepSets), concatenated with the scalars, then an MLP of about
  2 × 256 with two heads (VP regression, oust logit). That is about 0.4 M
  parameters, roughly 1.5 MB as float32. The final sizes are chosen by
  validation error on the first data.
- *Alternative: a transformer over entities.* Better in principle, but slower
  in plain TypeScript and heavier to train. Kept for later if DeepSets plateaus.
- *Alternative: the existing 96 hand-made features.* They have no card
  identity. Rejected by the proposal.

### D4. Labels

The label is the seat's final VP (0–5, scaled) and whether it was ousted. A
game that reaches the turn cap is written with VP at the cap and flagged
`unfinished`. The trainer excludes unfinished games by default and reports
their share. Self-play uses a higher cap than the bench (default 120) so
unfinished games stay rare. If more than 5% of games are unfinished, the run
summary warns.

### D5. Self-play runner: processes, fixed shards, atomic files

- `scripts/selfplay.mts` forks N child processes (one tsx process per worker,
  not `worker_threads`). This is robust with ESM on Windows, and isolates
  memory and crashes.
- The run is cut into fixed shards of 250 games. Game *i* has seed
  `hash(runSeed, i)`. Workers take the next free shard. A shard is written to
  a temp file and renamed when complete. A rerun skips complete shards. So the
  data is identical whatever the worker count, and an interrupted run resumes
  exactly.
- Format: one gzipped JSON-lines file per shard, plus `run.json` (settings,
  mix, counts, errors). The trainer converts shards once to packed NumPy
  arrays and caches them. JSON keeps shards readable for debugging.
- Data goes to `data/value/` (git-ignored). Estimated 1.5–2 GB compressed per
  100k games.
- An engine error or invariant breach saves the seed and the replayable game
  log under `data/value/<run>/errors/`. Those are real engine defects, filed
  to `weryfikacja-zasad-i-kart`.

### D6. The table mix for generation 0

Tables of five different decks drawn from the precons, `playtest-decks.json`
and `tournament-decks.json`. Bots are drawn from the six playstyles, plus
`IntentTactician` with a random standing intent each turn (from the D7
candidate generator). That last kind is what makes the data cover positions
that different intents lead to. Exploration: 5% of decisions with two or more
options take a uniform pick among the options `SafeAgent` allows. Later
generations use 70% games of the champion planner and 30% of the generation 0
mix, so the data does not narrow to one style.

### D7. The planner

1. **Candidates** (at most 12, built from what the seat sees): the empty
   intent, always first; the four postures; for pressure and race, the prey as
   target; for build, the two best influence targets among own uncontrolled
   vampires when visible; and for each posture, a variant with the best ready
   blocker in `reserve`.
2. **Simulation:** clone the masked state and determinize the own library in a
   seeded order (as `SearchAgent.determinize`). Seat an `IntentTactician`
   holding the candidate for the planning seat, behind `SafeAgent`. Run until
   the next seat's turn begins.
3. **The simulated opponent model** (spec: visible-info decisions only):
   votes use the policy formula from `viewFor(sim, thatSeat)`, as
   `SearchAgent.settleChoice` does. Block attempts and strike choice use the
   same, from that seat's view of the searcher-redacted state, which shows no
   hand. Everything else is a pass. No card from hand is ever played. This
   extends the "first opponent model" rule of `docs/ai-vote-search-horizon-design.md`
   §4 to blocks. The block decision rests on ready minions, which are face up.
4. **Rating:** V(redactFor(end state, me)), averaged over K = 2 library
   orders. The highest-rated intent is adopted. Ties keep the earlier
   candidate, so the empty intent wins ties.
5. **The budget is deterministic.** The main budget is a count of simulated
   engine decisions, calibrated to about 1 s on the owner's machine. Candidates
   run in prior order, so a cut keeps the likeliest. A 2 s wall-clock cap is a
   safety net only. If it fires, the log records it, because that plan is no
   longer guaranteed to be reproducible. This is how the spec's "same state,
   same plan" holds on any machine.
6. **Triggers and the per-round cap** are the `PlanWatch` of
   `strategist-agent.ts`, reused, not copied.
7. **Hosts:** one planner core with two hosts. In Node it runs synchronously
   (bench, self-play, batch). In the browser it runs in a Web Worker that holds
   the registry and the model, answered through `decideAsync`, so the page
   stays responsive. The intent is validated with `validateIntent` before
   adoption, as an LLM plan is.
8. **Engine entry:** a strategist engine named `planner` beside the LLM
   engines. It is disabled with "no trained value model" when the model file
   is missing or invalid.

*Alternative: let the planner pick individual moves by search (deeper).*
That costs more per decision and repeats `SearchAgent`. The intent level is
where a plan lives (`docs/richer-options-design.md` §8). Search with the
value stays available as its own bench policy (D8).

### D8. Value search

`SearchAgent` gets an optional value model. When it is set, `evaluate()`
returns 100 × V(redactFor(sim, me)) instead of the `SearchWeights` sum. The
policy blend and the `lookahead: 0` control are unchanged. Bench flag:
`--search value=<model>`.

### D9. The bench grows workers, precon lists and new policies

- `--precons a,b,c` runs the paired mirror on each precon and reports per
  precon and overall.
- `--workers N` uses the D5 process and fixed-shard scheme, so the verdict is
  identical for any N.
- New policies: `--planner <model>` and `--search value=<model>`.
  `--baseline <model>` seats a champion as side A.
- The promotion set is three precons of different archetypes, chosen from
  `config/deck-playstyles.json`: one bleed or stealth, one combat, and one
  politics or wall. It is fixed in a config file, so all generations are
  measured the same way.

### D10. The generation runner and the owner's button

- `scripts/generation.mts` runs: self-play → `scripts/train_value.py` →
  export → parity check (Python against TypeScript on 1,000 positions) →
  bench → blunder detectors over the bench games (the `boty-2-liga` 0b
  observer) → report → promotion.
- `data/value/gen-N/state.json` records the finished steps, so a restart
  resumes. Training checkpoints every epoch.
- Python is found as the dev server finds it (`VTES_PYTHON`, else
  `python`). It is checked before training starts.
- Models: `models/value/champion.json` plus numbered `gen-N.json`, all
  committed (about 1.5 MB each). Training data never is.
- Reports: `reports/value/gen-N.md`, in plain words for the owner, with the
  numbers underneath.
- `Train VTES bots.bat` runs one generation with defaults, and its console is
  the progress display.
- **Time estimates.** These are the targets the runner prints and then
  corrects from measured speed:

  | Step | Estimate |
  |---|---|
  | Generation 0 data, 100k heuristic games at about 8–10 games/s | 3–4 h |
  | Training on the RTX 3070 | under 1 h |
  | Data for later generations, planner games with a smaller self-play budget | 10–20k games a night |
  | Bench, 100+ deals × 3 precons | tens of minutes for heuristic, more for planner |

### D11. Model file and parity

The model file is JSON: format `vtes-value-v1`, encoding version, vocabulary
(krcg ids), layer sizes, weights as base64 float32, input normalisation,
training summary. The TypeScript forward pass reads only this. The parity test
compares Python and TypeScript outputs within 1e-4.

### D12. Information-boundary tests, negative space first

- **Encoder:** for positions from real games, swap every card hidden from the
  seat (other hands, all library orders, masked uncontrolled cards). The
  encoding must be byte-identical. Also toggle open decklists: identical.
- **Planner and value search:** the same perturbation must give the same
  adopted intent and the same choice.
- **Positive control:** changing a visible card (an equipment, a permanent)
  must change the encoding. Otherwise the test passes for the wrong reason.

## Risks / Trade-offs

- **[The planner exploits blind spots of the value]** It can find positions
  the network overrates. → Promotion only on a proven bench win plus no rise
  in blunders. The empty intent is always a candidate and wins ties. Later
  data comes from the planner itself, which teaches the network about its own
  positions.
- **[Noisy labels]** A 5-seat outcome is noisy. → Millions of samples, split
  by game. The report shows validation error against the "always predict the
  mean" baseline, so an unlearned model is visible.
- **[Optimistic simulation]** Opponents never play hidden reactions, so
  aggressive intents look better than they are. → The block model covers what
  is visible. The value was learned from real games where reactions happened.
  The bench, not the simulation, decides promotion. Sampling opponents' hands
  is a later change.
- **[The value learns heuristic habits]** → The intent-varied generation 0 mix
  and the 30% old-mix share in later generations.
- **[Slow planner self-play]** About 1 s per plan makes later generations far
  smaller than generation 0. → A reduced budget during self-play (K = 1, fewer
  candidates). If needed, accept fewer games per generation.
- **[Turn-cap games]** → Excluded from training, counted, and warned on above
  5%.
- **[New cards]** A registry growth leaves cards outside the vocabulary. →
  The `UNKNOWN` path, counted. The report suggests retraining when unknown
  uses pass a threshold.
- **[Long runs on the owner's PC]** CPU at full load for hours. → The worker
  count is a setting (default: logical processors minus 2). Stopping is
  always safe.
- **[Engine defects surfacing at scale]** → Recorded with seeds and logs. That
  is a benefit for `weryfikacja-zasad-i-kart`, not a blocker.

## Migration Plan

Additive only. Nothing existing changes behaviour. Rollback means choosing
another strategist engine and deleting `models/value/`. The PPO network and
the Training Lab are untouched. `docs/ml-training.md` gains a pointer to the
new pipeline and marks PPO superseded.

## Open Questions

- Should the trained model ship on the published static site? The planner
  needs no server, so it could. Until the owner decides, `models/value/` is
  served by the dev server only and left out of `vite build`.
- The exact embedding and hidden sizes, K, and the candidate cap are set from
  the first data and the first planner timings. Ranges are given in D3 and D7.
