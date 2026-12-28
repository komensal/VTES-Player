# The value network — design and measurements

OpenSpec change: `openspec/changes/siec-wartosci` (proposal, design D1–D12,
four specs, tasks). This document is the engineering record: what the code does,
the numbers measured on the owner's machine, and every deviation from the design.
It is written before the code (task 1.1) and kept in step with it.

Status: groups 1–7 implemented; group 8 (the 100,000-game generation 0 and the
real training) is NOT run by the implementation pass.

## 1. What it is, in one paragraph

A value network V(masked position, seat) -> (expected final VP, probability of
being ousted), trained by regression on bot-versus-bot self-play, and two ways
to use it: the planner strategist (D7) and value search (D8). The heuristic
tactician keeps playing the individual decisions (D1). Everything is built from
`redactFor(state, seat)` plus the seat's own deck list: never an opponent's deck
list, never a hidden hand, never a library order.

## 2. The encoding (`src/ai/value/encode.ts`, ENCODING_VERSION = 1)

### 2.1 Seat slots

Five slots, seat-relative, over the ring of seats that are still standing
(`src/ai/seats.ts` ring walk, ousted seats removed first):

| slot | who |
|---|---|
| 0 | self |
| 1 | prey (next standing seat clockwise) |
| 2 | grand-prey |
| 3 | grand-predator |
| 4 | predator |

Slots are filled in the priority prey, predator, grand-prey, grand-predator and a
seat is placed once, so at 4 standing seats the grand-prey slot holds the seat
across the table and the grand-predator slot is empty; at 3 seats only prey and
predator are filled. An empty slot carries `present = 0` and no entities. Renaming
the seats while keeping table order changes nothing: the encoding never reads a
seat id or a minion id.

### 2.2 Zones

Eight zones per slot (40 groups, `group = slot * 8 + zone`):

| zone | content | who |
|---|---|---|
| 0 ready | ready minions (vampires and allies) | all |
| 1 torpor | minions in torpor | all |
| 2 permanents | cards the seat controls in play (not attached) | all |
| 3 ashHeap | the ash heap, aggregated by card with a count | all (public, p. 16) |
| 4 uncontrolled | the uncontrolled region: `HIDDEN` card plus counters for another seat; the vampire itself for self | all |
| 5 hand | self: the hand; others: only cards the viewer has been shown | all |
| 6 library | self only: remaining library COMPOSITION (deck list minus what the owner can see has left it, exactly as `SearchAgent.determinize` counts) | self |
| 7 crypt | self only: remaining crypt composition, the same way | self |

An entity is `[group, card, att x6, feat x6]` (14 integers). `card` is a vocabulary
index; `att` are the vocabulary indices of attached cards (sorted, `PAD` padded),
which the network sums into the entity; `feat` are small integers whose meaning
depends on the zone: for a minion blood, capacity, locked, printed bleed, strength
and number of attached cards; for an uncontrolled vampire counters, capacity and
"face up"; for a permanent locked, counters and stored cards; for the aggregated
zones the copy count. Entities are sorted canonically, so the encoding does not
depend on any order the state happened to keep.

### 2.3 Scalars

Per slot (12): present, ousted, pool, VP, hand size, library size, crypt size,
minion count, ready capacity, uncontrolled counters, holds the Edge, whose turn
it is. Global (3): turn number, turns left to the cap, standing seats. 63 numbers.
Counts of hidden zones (another seat's hand, any library) are public numbers and
are scalars; their CONTENTS never enter.

### 2.4 The vocabulary (`src/ai/value/vocabulary.ts`)

Index 0 `PAD`, 1 `HIDDEN` (any card `redactFor` blanked: its name is the empty
string), 2 `UNKNOWN` (a card the model's vocabulary does not hold). Every registry
card follows, sorted by krcg id, so each card has exactly one index (registry names
are unique). A card is never special-cased by name: what masking left is what the
encoder sees. A card outside the model's vocabulary (a token vampire, a card added
after training) goes through `UNKNOWN`, and the vocabulary counts each such use.

#### 2.4.1 A run holds the generator's vocabulary (v0.17.55)

A generation's self-play indexes its samples by the FROZEN GENERATOR's vocabulary
(`runVocabulary` in `scripts/value/generation.ts`), not by the registry's. Before, it
took the registry's, so adding Secrets of New York and Noites Brasileiras (63 cards,
4129 → 4192) made every earlier self-play folder "a different card vocabulary" and
the generator itself unusable for the run: generation 9 would have trained on its
own 20,000 games instead of 237,000. With the generator's vocabulary the earlier
folders stay readable and the 63 new cards go through `UNKNOWN`, as any card added
after training does; none of them is in a precon, so self-play barely meets them.
Growing the vocabulary on purpose (new ids appended, old indices kept) is a separate
change. Generation 1 (no generator) still takes the registry's.

## 3. Samples (D2) and labels (D4)

About 25 turn-boundary samples per game, uniform over the game: every turn
boundary offers one candidate for every standing seat, each encoded from that
seat's own `redactFor` view; reservoir sampling with a seeded stream keeps exactly
`min(candidates, 25)`. A turn boundary is the first decision of a new turn, which
is the moment the planner rates (D7: "until the next seat's turn begins"). About
10 quiet moments per game (no action, combat, card play or referendum frame open),
each for a random standing seat. Train/validation split is by game.

Label: the seat's final VP and whether it ended ousted. A game that reaches the
turn cap is written with the VP at the cap and `unfinished = 1`; the trainer
excludes those by default and reports their share. Self-play uses cap 120.

## 4. The model file (D11)

`vtes-value-v1`: one JSON file. Fields: `format`, `encoding` (the encoder
version), `createdAt`, `vocabulary` (krcg ids, specials implied), `sizes`,
`normalisation`, `weights` (base64 float32, little endian, row-major), `training`
(summary). A file whose `format` or `encoding` is not the running one is refused
with both versions named; nothing is partly used. The forward pass is DeepSets:

    entity vector  e = emb[card] + sum emb[att]
    zone transform h = relu(Wz . [e ; feat/scale] + bz)         (Wz per zone)
    pooled[group]    = sum of h over the group's entities / 8
    input            = [pooled (40 x P) ; (scalars - mean) / std]
    trunk            = relu(W1 . input + b1) -> relu(W2 . . + b2)
    heads            = VP (linear, x5) and oust (logit)

Python (`scripts/train_value.py`) and TypeScript (`src/ai/value/model.ts`) share
this and nothing else. A parity test compares them to 1e-4 on committed fixtures.

## 5. Boundary tests (D12) — negative space first

`tests/ai/value/encoder.test.ts`. For positions from seeded real games, every card
hidden from the seat is swapped (other hands, every library order and content,
other crypts, other uncontrolled vampires, other seats' deck lists, the open-
decklists switch) and the encoding must be byte-identical. The positive control
changes one visible equipment or permanent and the encoding must change; that
control is shown to fail when the encoder is stubbed to a constant.

## 6. Self-play data: measurements (task 2.5)

Measured on this machine (i7-10700KF, 16 logical processors, other agents loading the
CPU at the same time, so these are conservative), generation-0 mix, turn cap 120:

| workers | games | games/s |
|---|---|---|
| 1 | 20 | 0.66 |
| 8 | 160 | 2.73 |
| 14 | 1000 | 3.50 |

* Games that reached the cap without a winner: 0 of 1,020 (0.0%), far under the 5% warning line.
* Disk: 1,000 games = 34,930 samples = about 5.6 MB, so about 5.6 KB a game and about 160 B
  a sample. A 100,000-game generation 0 is therefore about 0.56 GB (config estimate 6.5 KB a
  game, 0.65 GB). 100,000 games at 3.5 games/s is about 8 hours.
* Exploration moves: 5.0% of decisions that had a choice (target 5%).
* Engine errors: 2 of 1,000 games ended with "duplicate option ids offered to <seat>" (the
  self-play loop asserts unique option ids, as the fuzz invariants do). Seeds and command logs
  are in the run's errors folder; this is an engine defect and is NOT fixed here (see the report).
* Profile of one worker: of 5.9 s for 4 games, `viewFor` 2.2 s, `redactFor` 1.3 s, `choose` 1.4 s,
  `decision()` 0.7 s, the agents 0.2 s. The heuristic bots themselves are cheap.

## 7. Training and inference (tasks 3.1 to 3.5)

`scripts/train_value.py train` reads the shards, packs them into per-shard arrays (the training
cache, about 6 times the shard size, removed with `--drop-cache` once the model is exported),
splits train/validation by GAME (10% of games held out), trains the DeepSets net with Adam and a
one-cycle schedule, writes a checkpoint every epoch (resume with the same command), and exports
`vtes-value-v1`; the exported file is loaded back and must answer like the trained net.
It prints device, data size, duration, validation VP error against the always-predict-the-mean
baseline and oust accuracy against always predicting the commoner outcome.

Verification run (1,000 games, 31,465 training samples, 3 epochs, batch 1,024): validation VP
error 1.376 against 1.618 for the mean predictor; oust accuracy 0.807 against 0.777. CPU: 14 s;
RTX 3070: 4 s. The CPU and GPU runs agree to the third decimal.

Parity: `tests/ai/value/model.test.ts` compares TypeScript with Python's answers stored in
`tests/fixtures/value/` (a random 139-card model and 36 real positions) to 1e-4, runs Python live
when `VTES_PYTHON` is set, and shows the check can fail by nudging one weight of every array.

Inference (Node 22, one thread): the forward pass takes 0.54 ms a position, and
`redactFor` + encode + forward 0.89 ms (74 entities on average). The browser runs the same V8
engine. Measured in the browser pane (Chromium 156, a full-size model of embed 24, pool 24, hidden 256/128, 1,000 positions of 61 entities on average): 0.37 ms a position, forward pass only. Both are far under the 5 ms limit.

## 8. The bench (tasks 4.1 to 4.5, 5.1)

`npm run bench` keeps its classic flags. These hand over to `scripts/value/bench-cli.ts`:
`--precons a,b,c` (or `--promotion`), `--workers N`, `--challenger P`, `--vs P`, `--planner <model>`,
`--search value=<model>`, `--baseline <model>` (the champion planner as the comparison side),
`--detect` (blunders per game), `--json <file>`. A policy is named: `default`, `balanced` (the named
Balanced baseline), `random` (uniform among the options the safety layer allows), `tactician`,
`style:<name>`, `intent:<preset>`, `value-search:<model>[,lookahead=0]`, `planner:<model>`.

Deal d is played on precon `d mod n` as a mirror, once per rotation. A deal is the unit of work, a fixed
shard of 2 consecutive deals is handed to a worker, and records are scored in deal order, so games, VP
and verdict are identical for any worker count (tested: 1 process against 4). The promotion set is in
`config/promotion-precons.json` (Malkavian, Brujah, Toreador: stalker, bruiser, politician).

Measured: random against Balanced, 100 deals on the promotion set, 8 workers, 500 games in 81 s:
Random 0.047 VP, Balanced 1.364 VP, Balanced ahead by 1.317 VP (margin 0.066), on all three precons.
Blunders: a policy that takes every option the safety layer forbids shows many times Balanced's
blunders per seat-game (tested); the detectors are passive, so the games are the same with them on.

Value search: `SearchAgent` takes an optional model; `evaluate()` returns 100 x expected VP of the
position re-masked for the seat. With `lookahead=0` it benches as a dead heat against Balanced (tested).

## 9. The planner (tasks 6.1 to 6.8)

**What it does.** At the start of its turn a planner seat has up to 12 candidate round intents. For each it
plays its coming turn out on a copy of what it can see and rates the position at the start of its next turn
with the value network. The best-rated intent is adopted and handed to the tactician; the empty intent
(the tactician on its own) is always candidate 0, and ties keep the earlier candidate, so a plan is adopted
only when it rates above playing without one.

**Candidates (7.1, `candidates.ts`; pinned in `tests/ai/value/planner.test.ts`).** In prior order, so a budget
cut keeps the likeliest: 0 empty; 1-4 the postures build, pressure, defend, race; 5-6 pressure and race
at the prey; 7-8 build toward each of the two best influence targets; 9-12 each posture (defend, build,
pressure, race) with the best ready blocker held in `reserve`. The cap is 12. Everything is read from the
seat's `PlayerView`; every candidate passes `validateIntent`.

**Simulation.** Starts from `redactFor(state, seat)`; the seat's own library is filled from its own deck list
in a seeded order, K = 2 orders, rated by the mean. Other seats' hands and libraries stay unknown.
The planning seat plays by its tactician holding the candidate, behind the safety layer.

**Opponent model.** Every other seat votes, tries to block with ready minions and picks a strike, each decided
by the heuristic's own scores from the seat's masked view; it passes everywhere else and never plays a card.
Where it has nothing to pass with, it takes the best option that is not a card from hand. This is a
deliberate simplification: a plan is rated against opponents that defend but do not scheme.

**Budget.** A count of simulated engine decisions (default 1,500, about one second), so a plan reproduces on any
machine, plus a 2 s wall-clock safety cap. A plan cut by the clock says so in its log line, because it
may not reproduce. If every candidate fails to simulate the seat plays as its tactician alone and says so.

**Re-planning.** Triggers (`PlanWatch`): one of the seat's vampires enters play or leaves, is burned or goes to torpor; at most 3 plans a round.

**Hosts.** `planner-host.ts`: synchronous in Node (benches, tests, `planner:<model>` bench policy). Browser:
`planner-worker.ts` holds the card registry and the parsed model; `planner-worker-host.ts` talks to it; the
table asks through `decideAsync` and stays responsive. A rewind, restart or load resets the bot: the
plan in flight is cancelled and an answer that arrives later is never adopted (tested with a stand-in
worker). A plan already running inside the worker cannot be interrupted; its answer is dropped.
Checked in the running app (Chromium, own Vite server): the page fetched the model, built the worker, and a
planner seat planned five times in a 10-turn game; the longest main-thread stall measured was 96 ms.

**In the app.** The planner is a strategist engine, listed in the engine panel and the new-game strategist
lists next to the language-model engines. The model is looked for at `models/value/champion.json` (the Vite
dev server, which `npm run play` runs, serves files under the repository root; see Deviations).
Without a valid file the entry is shown disabled with the words "no trained value model"; a save that
names a planner seat with no model plays that seat as its tactician and the log says so once.

**Measured plan time.** Real-size model (embed 24, pool 24, [256,128]) trained on 500 self-play games
(15,715 samples, 4 epochs, RTX 3070, 4 s), 30 turn starts of one game, Node, loaded machine: median 0.53 s,
90th percentile 0.93 s, worst 1.11 s, median work 1,128 simulated decisions; no plan failed. The work
budget (1,500) is the cap; the 2 s clock cap never fired. In the browser worker the same code runs on the
same engine, so the same order of time; the page stays responsive while it plans.

## 10. The generation runner (tasks 7.1 to 7.7)

**Run it.** Double-click `Train VTES bots.bat` (or `npm run generation`). It opens `reports/value/live.html`,
a page that reloads itself every 20 s and shows the step, games done of planned, games a second, the time
to go, the training loss, and the newest model's tests against the random bot and against Balanced in
plain words. The status is written INTO the file (a page opened from disk cannot fetch a JSON file).
`npm run generation -- --games 100 --epochs 2 --deals 10 --generation 9` is a tiny trial.

**Steps** (`scripts/value/generation.ts`, state in `data/value/gen-N/state.json`, written after every step):
Python check -> self-play -> training (Python child process) -> export check (1,000 recorded positions,
Python against TypeScript, limit 1e-4) -> benches -> promotion and report. Resuming: self-play skips
finished shards; training restarts from the last per-epoch checkpoint; finished benches are kept; a finished
generation is never promoted twice. Asking for other settings on a started generation is refused
(`--restart` is the way). Generation 1 is trained on the generation 0 mix; from generation 2, with a
champion, 70% of the tables are champion planners with the reduced budget (400 simulated decisions, one
library order) and 30% generation 0 tables; the run summary and the report show the split.

**Benches.** Always: the new planner against Balanced (this is the promotion bench when there is no
champion) and against the random bot. With a champion: the new planner against the champion planner first
(the promotion bench, blunder detectors on). Generation 1 also: value search against Balanced. All on the
promotion set (Malkavian, Brujah, Toreador).

**Promotion** (`scripts/value/promotion.ts`, tested): not with engine errors in the bench; informational
only below 100 deals or 3 precons; not without a positive gap outside its margin; not when blunders per
seat-game rose beyond the blunder margin (more than 0.02 AND more than 25% of the baseline's rate); the
report names every detector that rose beyond it. A promoted model is written to `models/value/champion.json`
and to `models/value/gen-N.json`; the champion it replaces stays under its own number.

**Disk** (task 7.7). Before starting: data estimate (games x 6,500 bytes) against the 4 GB budget, and
data plus training cache (about 6 times the data, removed after the export) against the free space less the
3 GB floor. Per shard: the same free-space check; a stop is clean and says how much space is needed. The
training cache and checkpoint are removed after the export; the self-play shards are kept.
Estimated for a 100,000-game generation 0: 0.65 GB of shards (measured 5.6 KB a game), a training cache
of 3.9 GB while training, so about 4.5 GB at the peak.

**Python.** `scripts/value/python.ts` tries `VTES_PYTHON`, `python`, `py -3`, `python3`, needs `import torch`,
and reports the device. Without one the run stops before anything starts and names what to install.
`train_value.py` ends with `os._exit(0)` after flushing: on Windows the CUDA runtime crashed while the
interpreter shut down (exit code 0xC0000005) after a perfect run; the runner also accepts a non-zero exit
when the model was written and the report saved.

**Tiny end-to-end run** (generation 1, 100 games, 2 training rounds, 10 deals, 12 workers; 8 minutes): self-play
68 s, training 2 s on the RTX 3070, the checkpoint resumed after a deliberate kill (self-play not repeated),
parity 6e-7 on 1,000 positions, four benches, the report with every item, the progress page updated
throughout. Run again from the batch file with other settings in a fresh console: same result. With no
Python on the PATH it stops at once and names what to install. Ten deals are informational only, so nothing
was promoted (which the report says).

## 11. Value network v2 (openspec `siec-wartosci-v2`)

**V0: the planner corrupted generation 2.** `determinize` returned the masked state itself for a seat with no
deck list (a snapshot deck such as `playtest-decks.json|Carol`), and `redactFor` is a shallow projection whose
frames are the live game's, so a plan from such a seat played its simulation on the live game. Games where
the damaged state stayed legal went on and wrote samples. Fixed in v0.15.12 (`determinize` always clones;
`simulateTurn` refuses the masked state as its world). Every seat at a planner table plans, so a planner table
with any snapshot deck (`playtest-decks.json` Alice, Bob, Carol) is exposed: 2,701 of generation 2's 20,000
games. The rule is confirmed by the error files: 2,614 of 2,661 are exposed games; the other 47 (31 at planner
tables) are the engine's own duplicate option ids (Marchesa Liliana, Anarch Revolt, ...; V5).
`npx tsx scripts/value/taint.mts --run <folder>` writes the list to `data/value/excluded-games.json` (derived
from `run.json` alone; the run folder is only read) and `train_value.py --exclude` leaves those games out
(checked on two real shards: 5 games, 175 samples dropped).

**V1: the hot path.** Each decision used to project the state twice (`redactFor`, then `viewFor` called it
again), re-mask the whole event and command log, sort with `localeCompare`, and copy frames with
`[...frames].reverse()`. Now: one projection per decision (`viewFromMasked(state, masked, seat)`); the masked
logs are cached per log array and only the new tail is masked (a copy is returned, a shortened or replaced
log is re-derived); one shared `Intl.Collator`; backward loops for the innermost frame; and a decision with a
single option is taken without any projection when the agent says the answer cannot depend on the view
(`singleOptionPure`: true for `HeuristicAgent`, passed through by `SafeAgent` and `ExploringAgent`, false for
the intent tactician). `tests/engine/view-parity.test.ts` compares every seat's projection with the old
functions (kept verbatim in the test) at decisions of real games, open deck lists off and on, and checks that
command logs and samples are identical with and without the skip; `information-boundary.test.ts` is unchanged.

Measured in one process (`scripts/value/perf.mts`, run seed 77, the same games before and after, while
generation 2's 14 workers loaded the CPU, so absolute numbers are low; the ratio is what counts):

| Tables | Games | Before | After | Speed-up | Checksum of command logs and samples |
|---|---|---|---|---|---|
| generation 0 (heuristic bots) | 30 | 72.3 s (0.415 games/s) | 23.0 s (1.307 games/s) | 3.15× | `20ff3a66e9f90809` both |
| champion planners (self-play budget) | 4 | 69.7 s (0.057 games/s, 127 decisions/s) | 42.1 s (0.095 games/s, 211 decisions/s) | 1.66× | `0960825039477808` both |

Planner tables gain less because most of their time is the planner's own simulations, which project only
for the planning seat.

**V2: the replay buffer.** From generation 2 on, a generation trains on its own self-play and on the
previous generations' `data/value/gen-k/selfplay` folders, newest first (`--replay-window N` keeps the last
N, `--no-replay` none). A folder joins only with a complete shard and the encoding and card vocabulary this
code writes; every folder left out is logged with the reason. The list is frozen in `state.json`
(`trainData`) when the generation starts, so a resumed run trains on the same set, and the report names it.
The split is by (folder, game), since every run numbers its games from 0.

**V3: reacting opponents.** `planner:<model>` now plans against opponents that react (`opponents=reactive`, the
default; `opponents=passive` is the old planner exactly: passive opponents, K = 2 flat, the old seeds and budget).
A simulation is played on a world from `src/ai/value/belief.ts`, which reads only the masked state, the seat and
a seed: the seat's own library is its known composition (`ownPiles`, else its list less what has left it) in a
seeded order; another seat's face-down hand and library are dealt from its published list when the table rule
`openDecklists` is on, else from one public reference list (the registry's preconstructed and published
tournament decks, never a playtest deck) drawn by `exp(overlap)` among the lists that hold something the seat
has shown, else from the discipline prior (reaction and combat cards for its face-up vampires' disciplines).
The opponent model may then also play a card from hand in a reaction window (another seat's action is open)
or a combat, when the heuristic scores it above passing. Every candidate is played on the same worlds (world,
tactician and opponent seeds depend on the world index only), with successive halving: every candidate on
worlds 0–1, then the empty intent and the best three others on worlds 2–5 while the budget (2,000 simulated
decisions) lasts; the survivors are compared on the worlds all of them completed. Self-play uses K1 = 1,
K2 = 3, M = 2 and the old budget of 400; a run records `plannerOpponents` in `run.json` (absent = passive,
every run before this). `npm run bench -- ... --open-decklists` switches the table rule on for a bench.

Measured on the development machine, idle, 48 turn starts of four seeded precon tables, champion model:

| Planner | Mean plan | p95 | Max | Simulated decisions | Opponent cards per plan | Cut by budget |
|---|---|---|---|---|---|---|
| passive | 289 ms | 546 ms | 633 ms | 943 | 0 | 7 / 48 |
| reactive | 510 ms | 988 ms | 1,142 ms | 1,517 | 29.5 | 8 / 48 |
| passive, open deck lists | 281 ms | 525 ms | 589 ms | 943 | 0 | 7 / 48 |
| reactive, open deck lists | 519 ms | 952 ms | 1,272 ms | 1,539 | 30.8 | 9 / 48 |

Self-play planner tables (`perf.mts`, 8 games, run seed 77): passive 0.137 games/s, reactive 0.114 games/s
(17% slower). Tests: `tests/ai/value/planner-reactive.test.ts` (worlds respect the list's copies and keep shown
cards; seeded; live states that differ only in hidden cards give the same world and the same plan, open deck
lists off and on, with the positive control that the live state itself does change the plan; a prey with
Dominate and a list of Deflections makes the reactive opponent play cards, the passive one none; world seeds
pinned to (seed, k); halving keeps the empty intent and the best M).

**V4: card traits.** `src/ai/value/card-traits.ts` derives a fixed vector per card from the registry
(TRAITS_VERSION 1, 193 features today): 13 kinds, pool and blood cost, capacity, group, advanced, a
vampire's disciplines (inferior 0.5, superior 1) and clan, a library card's discipline and clan
requirements (separate columns: "has Dominate" is not "needs Dominate"), sect, votes, titled, printed
+bleed/+strength/+stealth/+intercept. With `--traits`, a card is `emb[c] + T(traits[c])`: `T` is bias-free (PAD
stays zero), `emb` starts at zero and has its own L2 (`--emb-wd`, default 1e-4), so a card the data never
shows is represented by its traits alone. The export folds both into the one `emb` matrix, so the model file
format and the TypeScript model are unchanged. `train_value.py selftest-traits` checks it on real positions:
unseen cards keep a zero own row and a non-zero folded row, equal traits give equal rows, different traits
different rows, and TypeScript answers as Python within 1e-4 (negative control: without traits, unseen rows
are their random start). The runner writes `data/value/gen-N/card-traits.json` and passes it (`--no-traits`
switches it off).

**V5: engine defects found by self-play.** Each class was replayed from its error file
(`errors/game-*.json`: seed, recipe, commands) and fixed with a regression test that fails without the fix:

| Error | Cause | Fix | Test |
|---|---|---|---|
| duplicate `ashHeapSale` (Marchesa Liliana), `removeAshHeap` (Shroud of Decay), "no burnt vampire" | a vampire's own ability entry (`cryptSelfEntry`) was filed in the ash heap by `PermanentBurned`, and `MinionBurned` filed the vampire again: two ash-heap cards with one id | the self-entry of a vampire is left to `MinionBurned` (Abomination keeps its action card) | `tests/engine/ash-heap-vampire-once.test.ts` |
| duplicate `ashExchangeTake` (Garibaldi-Meucci Museum), plays of Eat the Rich and Revolutionary Council | `CardReturnedToHand` put a card in hand without taking it out of the ash heap | the reducer removes the card from every ash heap first | the same file and `cancelled-referendum-card.test.ts` |
| duplicate votes (Anarch Revolt), duplicate `discardDown` (Telepathic Vote Counting) | cancelling a referendum returned the card that called it to its owner's hand, even when that card stayed in play (Anarch Revolt) or was never a political action | only a political action card played from hand returns [LSJ 20041130] [LSJ 20100527]; Charming Lobby's own return became a no-op [ANK 20201029-2] | `tests/cards/cancelled-referendum-card.test.ts` |
| "stale automatic unlock effect" (`unlockDrain`) | a pending unlock-phase effect whose card was burned before it resolved (Fame under Week of Nightmares) still held the phase open | `livePendingUnlockEffects` keeps only cards still in play, for both the offer and the pass gate | `tests/cards/pool-drain.test.ts` |
| "unknown minion" | an ally burned by its own blocking toll (Screamer, 47th Street Royals with 1 life) left the block attempt open; Hedonism then locked the missing blocker | an attempt whose blocker has left play resolves at once (it fails, the action goes on); `interposeOnBlocker` re-reads the blocker | `tests/engine/blocker-leaves-play.test.ts` |
| "is not a combatant" (Weighted Walking Stick, 8 games) | not reproducible: every game is in the V0 set and its replay leaves the record within the first turns; the Stick's strike is offered only to a combatant | none (V0) | — |

The same defects are in the card-verification branch (`fix/buggy-cards`) and need to be merged there.

**Verification before generation 3 (2026-12-21).** Training on gen-1 + gen-2 self-play with card traits and the
excluded games left out (`models/value/v2-check.json`, 12 epochs, best epoch 7, 3,684,940 samples, 18 minutes on
the RTX 3070): validation VP error 1.228 against 1.618 for the mean (generation 2's own training, on the same
two folders without traits or exclusion, stood at 1.240–1.250 in the same epochs); oust accuracy 0.837 against
0.776. The exclusion removed 87 games (3,045 samples): exactly the exposed games that ended without an error
(2,701 exposed, 2,614 of them errored and wrote nothing). Export round trip 3.6e-7; TypeScript against Python on
1,000 recorded positions: largest difference 1.5e-6.

Benches on the promotion set, 100 deals × 5 rotations each, 0 errors:

| Bench | Side A | Side B | Gap (VP) | Margin | Verdict | Blunders per seat-game |
|---|---|---|---|---|---|---|
| promotion | new model, reactive planner: 0.897 | champion, passive planner: 0.863 | +0.034 | ±0.120 | no difference proven | 0.023 / 0.020 |
| planner, same (new) model | reactive: 0.911 | passive: 0.908 | +0.003 | ±0.122 | no difference proven | 0.023 / 0.016 |
| planner, open deck lists | reactive: 0.875 | passive: 0.896 | −0.021 | ±0.116 | no difference proven | 0.023 / 0.019 |

So, under the runner's own rule, nothing is promoted: the champion stays (generation 1's model). Neither the
reacting opponents nor the retrained model is measurably stronger at this sample size; the reactive planner
spends about 1.8 times the plan time for it. Generation 2's own run stopped at 23:41 on 2026-12-20 in epoch 9 of
12, when the console it ran in closed (its folder was not touched since; a full `npm test` was running at the
same time, so memory pressure is a possible cause); it was not resumed, since its training reads the damaged
games. Generation 3 was started by the owner's decision with this code: `Generation 3.bat` in this folder
(`--generation 3 --games 20000`; champion planners react; it trains on gen-1, gen-2 and gen-3 with traits and
the exclusion list).

## 12. Value network v3 (openspec `siec-wartosci-v3`)

**Why.** Gen-2 and gen-3 were both played by gen-1's planner: self-play used the champion, and nothing was
promoted after gen-1. Gen-3 against gen-1: +0.054 ± 0.120 (100 deals), +0.047 ± 0.070 (300 deals); validation VP
error 1.250 → 1.228 → 1.221. Full plan, two reviews and their outcomes: `openspec/changes/siec-wartosci-v3/`
(design §R).

**What is built.**

- *Generator role* (`currentGenerator`, `scripts/value/generation.ts`): `models/value/generator.json` +
  `generator.meta.json`, falling back to the champion. A new generation copies it to
  `data/value/gen-N/generator.json`, records `{generation, sha1, file}` in `state.json` and in the self-play
  `run.json` (`SAME_RUN_KEYS` includes it), and a resume refuses a copy whose SHA1 changed. After the promotion
  bench: promoted → champion and generator; ran to the last look unrejected (and blunders not up) → generator
  only, archived as `models/value/gen-N.json`; otherwise nothing changes. Decided once (`state.generatorDecision`);
  a generation benched before v3 never changes the generator.
- *Sequential promotion bench* (`scripts/value/sequential.ts`): looks of `--look-deals` (200) up to `--max-deals`
  (1,000), K = 1..5 equal looks, O'Brien–Fleming boundaries `C(K)·sqrt(K/k)` with C(K) = 1.960 / 1.977 / 2.004 /
  2.024 / 2.040 (a test checks each by simulation: false promotion ≤ 2.5%). The standard error is per DEAL (a
  deal's rotations are one observation). Stop order: engine errors, proven worse, proven better (then the blunder
  rule), futility (gap ≤ 0 from look 2), last look. Each look is a bench over its own deals (`firstDeal`); its game
  records go to `data/value/gen-N/seqbench/look-k.json`, and the report is scored from them by `scoreBench`. A
  killed look is played again from its first deal. Only the promotion bench is sequential. By hand:
  `npm run bench -- --promotion --sequential --challenger … --vs …`; any value bench now also prints the per-deal
  standard error next to the per-game one, and `--records FILE` keeps the game records.
- *Samples* (`src/ai/value/selfplay-game.ts`, `scripts/value/shard.ts`): every new line carries `p` (seat index)
  and `seq` (the collector's observation counter); with a generator also `v`, its VP estimate of the line's own
  encoding, computed in `finish` for kept samples only. Old lines are read as before.
- *TD(λ)* (`scripts/train_value.py --lambda`, runner `--lambda`, frozen in the state): chains per (folder, game,
  seat) ordered by `seq` (ties: turn sample first); `G_i = (1−λ)·v_{i+1} + λ·G_{i+1}`, last = final VP; samples
  missing `p`, `seq` or `v` keep the final VP and are left out of the chains. Validation and the best epoch stay
  against the final VP. λ and the folders' generator SHA1s are in the checkpoint signature and the summary.

**First generator (owner, 2026-12-21).** Gen-3 (`models/value/gen-3.json`, SHA1 `88948fdb…`) is the
generator from generation 4 on, by the owner's decision rather than a promotion (it was +0.054 ± 0.120 on 100
deals and +0.047 ± 0.070 on 300 against gen-1). The champion stays gen-1; `generator.meta.json` says
`reason: "owner"`.

**Measured while building.**

- λ = 1 against the trainer before v3 (real gen-3 shard, CPU, one epoch): largest weight difference 1.2e-7,
  the same as the old trainer against itself (CPU float summation order).
- A λ = 0.7 run where a λ = 1 checkpoint exists: "the checkpoint is for different settings; training from
  scratch".
- Self-play, 40 heuristic-table games, one process, same seeds: 0.896 games/s without `v`, 0.964 with it. The
  estimate's cost (one forward pass per kept sample, 35 a game) is below the run-to-run noise.
- On those 40 games: λ = 0.7 put all 1,400 samples in chains; λ = 1 none (as it must).

**Standard error, per game against per deal (task 2.6, 2026-12-21).**

| Bench (200 deals, 1,000 games) | gap | margin | SE per game | SE per deal |
|---|---|---|---|---|
| A/A: gen-1 against gen-1 | −0.002 | ±0.081 | 0.0415 | 0.0026 (degenerate) |
| gen-3 against gen-1 | +0.016 | ±0.087 | 0.0443 | 0.0399 |

- A/A shows no false difference, but its per-deal SE means nothing: one deterministic policy plays every rotation
  of a deal as the same game, so the deal's differences cancel. A/A measures bias only.
- On a real pair the per-deal SE is about 10% below the per-game one: `SE · sqrt(deals) ≈ 0.56` against the 0.62
  design D2 assumed. D2's boundaries were slightly conservative; first boundary ≈ 0.18 VP, last ≈ 0.036 VP.
- Gen-3 against gen-1 on these deals (0..199): +0.016 ± 0.087 (blunders 0.025 against 0.021); on the earlier 300
  deals +0.047 ± 0.070. Gen-3's edge over gen-1, if any, is small; it is the generator by the owner's decision.
- Files (local): `data/value/v3-check/aa*.json`, `ab*.json` and their logs.

**Trainer memory (v0.15.25).** The trainer used to widen the whole table (int16/uint8/float16 → int64/float32)
before training. Generation 4's 4.6 GB of data became about 18 GB, past the 8 GB card and Windows' shared-GPU limit,
and training fell to ~5 steps a minute (gen-3: 8 minutes for all 12 epochs). Now the table stays packed and each
batch is widened as it is gathered; the table goes on the GPU only when it takes under 75% of the free card memory.
The values are the same, so the weights are too (the λ = 1 test against the trainer before v3 still holds).

**λ experiment (D5, v0.15.26).** λ = 0.7 trained on generation 4's folders (gen-4 to gen-1 self-play, seed 1, 12
epochs, the same traits and exclusions); only gen-4's 700,000 samples carry `v`/`seq`, so TD targets change about
13% of the training set and the rest still learns from the final result. Validation VP error against the final
result: λ = 0.7 1.2197 (best epoch 8), λ = 1 (generation 4's model) 1.2205 (best epoch 8); the same within noise.
Sequential bench, λ = 0.7 planner against the λ = 1 planner, promotion precons, 14 workers:

| look | deals | gap (VP) | SE | boundary (VP) |
|---|---|---|---|---|
| 1 | 200 | +0.007 | 0.0371 | 0.169 |
| 2 | 400 | +0.053 | 0.0265 | 0.086 |
| 3 | 600 | +0.044 | 0.0216 | 0.057 |
| 4 | 800 | +0.043 | 0.0188 | 0.043 → stop: better |

λ = 0.7 is ahead in each 200-deal block. The runner's default is now `DEFAULT_LAMBDA = 0.7`
(`scripts/value/generation.ts`); `--lambda 1` keeps the old targets, and a generation started at λ = 1 resumes only
with `--lambda 1`. One value, one bench (design Risks). Files (local): `data/value/lambda-0.7/`.

**Noise floor probe (v0.15.27, `scripts/value/noise.mts`).** Validation error has sat near 1.22 VP from generation
1 to 5 and across net sizes 0.4 to 5.7 ms, and generation 5's planner (val 1.2156, the lowest yet) benches level with
generation 1's. The probe asks how much of 1.22 is the game's own luck. A heuristic self-play table is played out and
forked at one random turn boundary (turn >= 2). K continuations are then played from the fork. Each re-shuffles every
library and uncontrolled crypt, reseeds the engine RNG and reseeds every bot, and keeps hands, board and pools. The
unbiased spread of a standing seat's final VP across the K runs, averaged and rooted, is the RMSE a perfect model of
that position would still have. It is a lower bound, since the opponents' hands, hidden from the network, are kept.
`PlayedGame.finalVp` was added for it. Run: `--games N --k K [--first F] --json f`, then `--merge a,b,…`.

Measured 2026-12-23: 700 forks, K = 16, 14 processes, 693 s, 0 errors. The floor is **1.086 VP** (variance 1.179)
against the network's 1.2156 (variance 1.478), so at least 80% of the error variance is luck. By fork turn: 2-10:
1.240, 11-25: 1.156, 26-45: 0.871, 46+: 0.679 (29 seat-forks only). The same night, 400-deal fixed benches on the
promotion precons gave these results. Value search (`value-search:gen-5`) beat `planner:gen-5` by **+0.352 VP ±0.045**
(0.895 against 0.544; Malkavian +0.59, Brujah +0.39, Toreador +0.08), at 0.40 games/s against 0.29 for planner pairs.
`planner:gen-5` against `planner:gen-4` came out −0.018 ±0.061, so the λ = 0.7 gain above did not repeat. Generation 5
(λ = 0.7, val 1.2156) against champion generation 1 was +0.008 ±0.035 over 1,000 deals, so it was not promoted.
Conclusion: the target is mostly luck. Training gains are small; how the network is used is where the play is.

**After the code review (v0.15.24, `code-review.md`).** The live page shows the generator played, the promotion
bench look by look and the generator decision; the precon rows of a sequential report are marked descriptive; the
generator decision is saved before its files are written, which are copied atomically and recovered on resume
(never over a newer generation's, refused if `model.json` changed); a stale `generator.meta.json` (different SHA1)
counts as no generator; λ outside 0..1 is refused before anything runs; the copy's SHA1 is checked on every resume;
`v` is written at full precision and only when finite; a test trains the trainer from before v3 and the new one at
λ = 1 on the same shard and checks they agree within 1e-5 (and that λ = 0.7 does not).

## 13. The league mix (v0.15.42, generation 8)

**Why.** Generations 6 and 7 stopped improving (+0.023 and −0.010 VP against the champion). The self-play had two
kinds of table only: five generator planners (70 %) or five heuristic bots (30 %). The bot the UI plays,
value search ("Learned"), never sat at a self-play table, and strong and weak bots never met at one table. Replaying
Helium's games (`reports/value/helium-vs-gen7-decisions.md`) put gen-7's gap outside combat: card economy,
development against bleeding, discards.

**What.** `generation --league` (frozen in the generation's state; a resume must ask for it again): with
probability `league.share` (0.8) a table is a LEAGUE table, where every seat draws its own kind from
`config/value-mix.json` `league.bots`: `search` (value search with the generator, `replies=model`, 40 %),
`planner` (the generator planner, 20 %), `search-old` (value search with one of `league.oldModels`, gen-3/4/5,
picked by the seat's seed, 20 %), and the generation 0 kinds (20 %). The other 20 % of tables are drawn as before.
5 % exploration applies to every seat, as on the planner tables. A run without `--league` draws exactly the
tables it always drew (`tests/ai/value/league-mix.test.ts`).

**Not changed.** Training, the replay buffer, the generator's estimate on every sample, and the promotion exam
(planner against the champion planner). Because the UI bot is value search, generation 8 is also benched as value
search against value search with gen-6 and on the LLM exam (§13.3).

### 13.3 The LLM exam

`scripts/value/llm-exam.mts` replays an LLM's model-trial games from the stored answers and asks a bot the same
question at each of the model's decisions: agreement overall, outside combat, and by window group. 3,300 decisions
today (Helium against Balanced and against gen-7). A yardstick only: agreement is not strength (the pass margin,
`docs/value-search-bot-design.md` §11, would raise it and loses 0.33 VP).

## Deviations

- The planner's model is fetched from `models/value/champion.json` relative to the site root: served by the dev
  server (`npm run play`), but not part of a production build (`vite build` copies only `public/`), so a deployed
  site shows "no trained value model" until a champion is placed under `public/models/value/`.
- `--baseline <model>` seats the champion planner as the comparison side B (`--vs planner:<model>`), not side A.
- `bytesPerGameEstimate` is 6,500 (measured 5.6 KB a game); the training cache is about 6 times the shard size.
- Scalars are normalised by (mean, std) learned from the training data, not by a fixed scale.
- The planner work budget is 1,500 simulated decisions (measured, see the table).
- The browser cannot interrupt a plan that is already running in the worker; the late answer is dropped.
- The promotion precon set is Malkavian, Anarch Brujah and Toreador.
