# Design: value network v2

Context: `openspec/changes/siec-wartosci` (D1–D12) and
`docs/value-network-design.md`. Numbers measured in this change go to that
document (§11).

## V0. The planner never touches the live game

`SearchAgent.determinize(masked, seat)` returned `masked` unchanged when the
seat had no deck list. `simulateTurn` then built a `VtesEngine` on it. A
`redactFor` result is a SHALLOW projection: `frames`, frame objects and nested
minion fields are shared with the live state. The simulation advanced the live
game (reproduced: game 1 of the generation 2 run jumped from turn 4 to turn 16
inside one planner decision).

- `determinize` always returns a `structuredClone`.
- `simulateTurn` builds its world through one function, `simulationWorld`, which
  clones whatever it is given.
- Test: a planner seat with a snapshot deck plans at a real table; the live state
  serialises identically before and after the decision.
- **Generation 2 data.** A game is TAINTED when it is a planner-mix table and any
  seat has no deck list (every seat at a planner table is a planner, so that seat
  plans on its first turn). `scripts/value/taint.ts` re-derives every table recipe
  from `run.json` (deterministic) and writes `data/value/excluded-games.json`
  (`{ "<gen>/selfplay": { reason, games: [...] } }`). The trainer drops the
  samples of those games. Games that crashed have no samples anyway.

## V1. The hot path

Measured cost per decision: `viewFor` (which calls `redactFor` inside) and a
second `redactFor` for `masked`. Inside `redactFor` the expensive parts grow with
the game: `eventLog.map` and `commandLog.map` with three regular expressions per
entry, i.e. O(N) per decision and O(N²) per game.

1. `viewFromMasked(state, masked, seat)`: the view built from an already masked
   state. `viewFor(state, seat)` stays, defined as
   `viewFromMasked(state, redactFor(state, seat), seat)`, so there is still ONE
   set of masking rules. `runGame`, `runGameAsync`, `playValueGame` and
   `simulateTurn` compute `masked` once and build the view from it.
2. `redactFor` keeps, per log array and seat, the masked prefix it already built
   (a `WeakMap` keyed by the log array; entries are re-derived when the array
   shrank or is a different array). It returns a copy (`slice`), so no caller can
   write into the cache. Log entries are never edited in place (checked by the
   parity test, which compares against the old function on real games).
3. The canonical sorts (`ownPiles`, the open crypt list) use one shared
   `Intl.Collator` instead of `String.prototype.localeCompare` per comparison:
   the same order, measured faster.
4. Single-option decisions: an agent may declare `singleOptionPure = true` (it
   draws no randomness and keeps no state when only one option is offered).
   The loops then take the option without building the projection.
   `HeuristicAgent` declares it; `SafeAgent` and `ExploringAgent` pass the
   inner agent's answer through; the intent tactician and every strategist do
   not declare it.
5. **Parity**: `tests/engine/view-parity.test.ts` plays seeded real games and,
   at every decision, compares `viewFor`/`redactFor` with the old
   implementations (kept verbatim in the test file) by `deepStrictEqual`; and a
   self-play shard played with and without the single-option skip has an
   identical command log. `tests/ai/information-boundary.test.ts` is unchanged.

## V2. The replay buffer

- `GenerationOptions.replayWindow` (default: all earlier generations),
  `--replay-window N`, `--no-replay`.
- From generation 2 the training data are this generation's self-play folder
  plus `data/value/gen-k/selfplay` for the previous `N` generations whose folder
  has complete shards and the same `encoding` and vocabulary. `--also-train-on`
  still adds folders.
- The list is frozen in `state.json` (`trainData`) when the generation's state is
  created, so a resume after Ctrl+C uses exactly the same set. The report lists it.
- The trainer receives `--exclude data/value/excluded-games.json` when the file
  exists.

## V3. Reacting opponents in the planner

### V3.1 Worlds

A world `k` is built from `masked` with a seed `hashSeed(seed, 0x11b, k)`:
own library in a seeded order (as before), then every other standing seat's
unknown hand cards and library order are sampled (`src/ai/value/belief.ts`):

- **Deck list visible** (the table rule `openDecklists`, so `masked` carries the
  seat's list): unknown = list minus ash heap, cards in play, attached cards and
  cards of its hand the planning seat knows; hand and library are drawn from it
  without replacement.
- **No deck list in `masked`**: a seeded belief from what is visible only:
  the seat's face-up vampires (clans, disciplines), its ash heap and cards in
  play. Reference decks are the PUBLIC lists (precons and published tournament
  decks in `src/data`; never `playtest-decks.json`, never the seat's real list).
  Each reference deck gets a weight `exp(β · overlap)` where `overlap` counts
  visible library cards (with copies) and face-up crypt cards it contains; one
  deck is drawn by weight per world, and its unknown cards are the pool. When no
  reference deck overlaps, the pool is the discipline prior: reaction and
  combat cards requiring a discipline the seat's face-up vampires have, weighted
  by how often they appear in the reference decks; copies already in the ash
  heap are subtracted.
- Never read: anything outside `masked`. The belief module receives only
  `masked`, the seat and the seed.

The same world `k` is used for every candidate (common random numbers): the
world seed, the tactician seed and the opponent seed depend on `(seed, k)`,
never on the candidate index.

### V3.2 The opponent model

`OpponentModel` (mode `reactive`, the default): as before for votes, blocks and
strikes; in addition it may choose a `playCard` option when the decision is a
REACTION window (an action of another seat is open) or a COMBAT window (a combat
frame is open). Each option is scored by `HeuristicAgent.score` from
`viewFor(sim, opponentSeat)`: the opponent sees its sampled hand and never the
planning seat's hand (masked for it by the same `redactFor`). It plays a card
only when it scores above passing. Cards played are counted per world.
Mode `passive` is the old model, unchanged.

### V3.3 Successive halving

Within the same deterministic work budget (default raised to 2,000 simulated
decisions, measured about one second):

1. Stage 1: every candidate, in prior order, on worlds `0 … K1-1` (K1 = 2). A
   budget cut keeps the likeliest candidates, as before; the empty intent always
   completes.
2. Stage 2: the empty intent and the best `M` (= 3) other candidates continue on
   worlds `K1 … K2-1` (K2 = 6), world by world for all survivors, while budget
   remains.
3. The verdict uses the worlds every survivor completed (the common prefix), so
   every survivor is compared on exactly the same worlds; ties keep the earlier
   candidate, and a plan is adopted only when its mean is higher than the empty
   intent's on that same set.

Self-play keeps a reduced budget (`SELFPLAY_PLANNER_BUDGET`, K1 = 1, K2 = 3,
M = 2), measured.

### V3.4 The value of a simulated position

Always `model.evaluate(redactFor(sim.state, seat), seat)`: a sampled, unplayed
card in another seat's hand is masked before the network sees it (the encoder
only reads another seat's hand cards that the viewer has been shown).

### V3.5 The bench switch

`planner:<model>[,opponents=passive|reactive]`. `passive` is the old planner:
passive opponents, K = 2 flat, the old seeds — so "new against old on the same
model" is a direct comparison.

### V3.6 Tests (D12)

- Negative space: two live states that differ only in hidden cards (other hands,
  library orders and contents consistent with the deck lists) give identical
  plans, with `openDecklists` off and on.
- Positive control: against a prey with an unlocked Dominate vampire, pool and
  a Dominate bounce in its published deck list, the reactive opponent plays a
  card in at least one world; the passive one never does.
- The world seed of world `k` is the same for every candidate (pinned).

## V4. Card traits

- `src/ai/value/card-traits.ts` derives, from the registry only, a fixed vector
  per krcg id (`TRAITS_VERSION = 1`): card kind one-hot (crypt, master, action,
  political action, ally, equipment, retainer, action modifier, reaction,
  combat, event, power, conviction), pool cost, blood cost, capacity, group,
  per discipline inferior/superior (the disciplines that occur in the
  registry), clan one-hot (clans in the registry), sect words and votes read
  from the crypt text ("N vote"), printed `+N bleed` / `+N strength` /
  `+N stealth` / `+N intercept` in the text. Specials (PAD, HIDDEN, UNKNOWN) are
  zero vectors. `scripts/value/card-traits.mts` writes it for a vocabulary.
- `train_value.py --traits FILE`: the card vector is `emb[c] + T(traits[c])`,
  `T` a bias-free linear map (so PAD stays zero). `emb` starts at ZERO and has
  its own L2 penalty, so a card never seen in training keeps `emb[c] = 0` and is
  represented by `T(traits[c])` alone.
- Export folds `emb + T(traits)` into the `emb` matrix of the model file. The
  format (`vtes-value-v1`), the encoder and `model.ts` are unchanged and cost
  nothing at inference. The parity test is unchanged. A new test trains a tiny
  model on data that never contains one card and checks that its exported
  embedding is non-zero and depends on its traits.

## V5. Engine fixes

For each error class in `reports/value/gen-1.md` and the generation 2 errors:
replay the seed, read the card text and rulings (`npm run rules:lookup`), fix the
handler, add a deterministic regression test (the failing situation; the option
ids unique; the card still does what it prints). Errors that turn out to be
caused by the V0 corruption are not engine defects and are recorded as such.

## Risks

- A cached masked log prefix could go stale if a log entry were edited in place;
  the parity test on real games is the guard, and the cache is keyed by array
  identity and length.
- Reactive opponents make planning slower per world; the budget is a count of
  decisions, so a plan stays reproducible, and the measured time is recorded.
- The belief uses public reference decks that self-play also deals, so on
  self-play tables it can be close to exact. That is public knowledge (a player
  knows the precons), and the benches use `openDecklists` off by default.
