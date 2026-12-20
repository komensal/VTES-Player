# Tasks

Every group ends green: `npm run typecheck`, `npm test`, `npx vite build` and
`npm run simulate` pass, and `PLATFORM_VERSION` plus `package.json` are bumped
+0.0.1 for each code change (CLAUDE.md "Version numbering"). Source is edited
with file-editing tools only. Work starts on top of `feature/boty-2-liga`,
whose intent seam, `IntentTactician`, `SafeAgent`, bench policies, engine
panel and blunder detectors this change uses. Nothing here starts until the
owner says so.

## 1. Encoding and the information boundary

- [x] 1.1 Write `docs/value-network-design.md` from design.md (D2–D4, D11, D12), before any code. Verify that it names the encoding version, the zones, the vocabulary specials and the boundary tests.
- [x] 1.2 Build the card vocabulary from the registry (krcg ids plus `PAD`, `HIDDEN`, `UNKNOWN`). Verify with a test that every registry card has exactly one index and that the specials are fixed.
- [x] 1.3 Implement the seat-relative encoder over `redactFor(state, seat)` plus the seat's own deck list: five slots, zones, entity numbers, scalars. Verify with tests that renaming seats in table order gives an identical encoding, and that toggling open decklists gives an identical encoding.
- [x] 1.4 Add the negative-space boundary tests: for positions from seeded real games, swapping every card hidden from the seat (other hands, library orders, masked uncontrolled cards) leaves the encoding byte-identical. Add the positive control: changing one visible equipment or permanent changes it. Verify both pass, and that the positive control fails if the encoder is stubbed to a constant.

## 2. Self-play data

- [x] 2.1 Implement the sample collector: turn boundaries for every live seat, kept to about 25 per game, plus about 10 quiet moments for one random seat. Labels are final VP and ousted, plus an `unfinished` flag at the turn cap. Verify with a seeded-game test that pins the sample count, the labels and the flag.
- [x] 2.2 Implement the generation 0 table mix in a config file: five different decks from the precons and the playtest and tournament decks, the six playstyles, `IntentTactician` with a random standing intent, and 5% exploration among `SafeAgent`-allowed options. Verify with a test that exploration never picks a guarded option, and that the run summary lists the mix counts.
- [x] 2.3 Implement `scripts/selfplay.mts` with forked worker processes, fixed 250-game shards, seed `hash(runSeed, i)`, atomic temp-then-rename writes and resume. Add `npm run selfplay` and ignore `data/value/` in git. Verify with tests that 1 and 4 workers give byte-identical shards, and that a run stopped and resumed equals an uninterrupted one.
- [x] 2.4 Save the seed and the replayable log of any game that throws or breaks an invariant, exclude it, and count it. Verify with a test using an agent that throws on purpose.
- [x] 2.5 Add progress, games per second, ETA and the end summary (including the unfinished share and a warning above 5%). Cap worker count at the logical processors. Run 1,000 games on the owner's machine. Verify by writing the measured games per second for 1, 8 and 14 workers and the unfinished share at cap 120 into `docs/value-network-design.md`.

## 3. Training and inference

- [x] 3.1 Write `scripts/train_value.py`: read the shards and cache them as packed arrays, split by game (90/10), train the DeepSets model with VP and oust heads, checkpoint every epoch, and report device, data size, duration, validation VP error against the mean-predictor baseline, and oust accuracy. Verify on a 1,000-game run on CPU and on the GPU that the report names the device and beats the baseline.
- [x] 3.2 Export the `vtes-value-v1` JSON model (vocabulary, sizes, base64 float32 weights, normalisation, training summary). Verify that the file round-trips through the Python loader.
- [x] 3.3 Implement the TypeScript model loader and forward pass. A mismatched format or encoding version is refused with both versions named. Unknown cards go through `UNKNOWN` and are counted. Verify with tests for refusal, the unknown path and determinism (two evaluations give identical answers).
- [x] 3.4 Add the parity test: a small committed fixture model and fixture positions, Python and TypeScript outputs within 1e-4. Verify that it passes, and fails when one weight in the fixture is changed.
- [x] 3.5 Measure inference speed on 1,000 positions in Node and in the browser. Verify that the mean is at most 5 ms per position, and record both numbers in the design doc.
- [x] 3.6 Update `docs/ml-training.md`: the new pipeline, the venv check, and PPO marked superseded. Verify that the documented commands run as written.

## 4. Bench extensions

- [x] 4.1 Add `--precons a,b,c` with per-precon and overall results. Verify that the A-vs-A control comes out a dead heat on three precons.
- [x] 4.2 Add `--workers N` on the fixed-shard process scheme. Verify that the same bench with 1 and 8 workers reports identical games, VP and verdict.
- [x] 4.3 Add `--baseline <model>` and the fixed promotion precon set in a config file (one bleed or stealth, one combat, one politics or wall, from `config/deck-playstyles.json`). Verify with a test that the config names three existing precons of three archetypes.
- [x] 4.5 Add a random policy (uniform among `SafeAgent`-allowed options) and a named Balanced baseline to the bench. Verify that random against Balanced comes out clearly negative on 100 deals.
- [x] 4.4 Run the `boty-2-liga` blunder detectors over bench games, and report blunders per game for each side. Verify that a run reports the counts, and that a policy with a planted blunder shows the rise.

## 5. Value search

- [x] 5.1 Give `SearchAgent` an optional value model: `evaluate()` returns 100 × V(redactFor(sim, me)). Add `--search value=<model>` to the bench. Verify that `lookahead: 0` still benches as a dead heat against the policy, that the boundary perturbation test gives the same choice, and that the run is labelled as value search.

## 6. The planner

- [x] 6.1 Implement the candidate generator: empty intent first, four postures, prey target, the two best visible influence targets, reserve variants, at most 12. Verify with fixture positions that the list is pinned and every candidate passes `validateIntent`.
- [x] 6.2 Implement the turn simulation with the opponent model: votes, block attempts and strike choice from the seat's own view of the searcher-redacted state; no cards played from hand; pass otherwise; run until the next turn begins. Verify with tests that a simulated opponent never plays a card, and that a ready prey minion can attempt a block.
- [x] 6.3 Implement rating (V averaged over K library orders, ties to the earlier candidate), the deterministic work budget and the 2 s wall-clock cap with its log mark. Verify with tests that the same state, seed and model give the same intent and candidate log, and that an exhausted budget adopts the best so far.
- [x] 6.4 Implement the planner strategist on `PlanWatch` triggers and the per-round cap. It logs the plan comment with every rated candidate, writes a short "say" line, and falls back to the tactician with a notice on any failure. Verify with tests for a trigger replan, the cap, the all-simulations-fail fallback and the boundary perturbation (same intent).
- [x] 6.5 Add the Node host and the bench `--planner <model>` policy. Measure the plan time on the owner's machine. Verify that the median is about 1 s or less, and record it in the design doc.
- [x] 6.6 Add the browser Web Worker host behind `decideAsync`. Verify in the running app that the table stays responsive while a planner seat plans, and that a rewind cancels a plan in flight.
- [x] 6.7 Add the `planner` strategist engine to the engine panel: disabled with "no trained value model" when the model is missing or invalid, and a save with a planner seat and no model falls back to the tactician with a log notice. Verify with UI tests for all three cases.
- [x] 6.8 Document the planner in `docs/value-network-design.md` (candidates, opponent model, budget, hosts). Verify that the doc matches the tests' pinned candidate list.

## 7. Generation runner

- [ ] 7.1 Write `scripts/generation.mts`: self-play, training, export, parity check, bench, detectors, report, promotion, with `state.json` for resume. Verify with a tiny end-to-end run (100 games, short training, 10 informational deals) that a stop during training resumes without repeating self-play.
- [ ] 7.2 Implement promotion: at least 100 deals, the three-precon set, a gap outside its margin, and no rise in blunders beyond the margin. Keep the previous champion as `gen-N.json`. Verify with tests for promote, no proven gain, too few deals (informational only) and stronger but sloppier.
- [ ] 7.3 Write the plain-language report `reports/value/gen-N.md` with every item the spec lists, and print its path. Verify with the tiny run that every item is present.
- [ ] 7.4 Add `Train VTES bots.bat` and the Python check before training (missing Python names what to install and keeps the data). Write the owner's steps in plain words. Verify by running the batch file in a fresh console.
- [ ] 7.6 Write a live progress page (`reports/value/live.html`, self-refreshing, readable from disk) from a status JSON the runner updates: step, games done/planned, speed, ETA, training loss, and the newest model's bench against random and against Balanced. Verify by opening it during the tiny run.
- [ ] 7.7 Add the disk budget: an estimate before starting, a free-space floor checked per shard (default floor 3 GB, data budget 4 GB), a clean stop with the reason, and removal of the training cache after export. Verify with a test that a simulated low free space stops after the current shard.
- [ ] 7.5 Add the later-generation mix (70% champion planner games with the reduced self-play budget, 30% generation 0 mix). Verify that the run summary shows the split.

## 8. First generation on the owner's machine

Runs only with the owner's go-ahead: it keeps the PC busy for hours.

- [ ] 8.1 Run generation 0 self-play, 100,000 games. Verify by recording the measured duration, games per second, data size, unfinished share and engine errors (errors filed to `weryfikacja-zasad-i-kart`).
- [ ] 8.2 Train model v1 on the GPU. Verify that the report beats the mean-predictor baseline, and record validation error and duration.
- [ ] 8.3 Bench the planner and value search with v1 against random and against the Balanced heuristic, at least 100 deals on the three-precon set. Verify that the report gives gap, margin and verdict for each, and tell the owner plainly whether either beats the heuristic.
- [ ] 8.4 If v1 is promoted, the owner plays games with planner seats. Record the impressions and the plan times seen at the table in the design doc.

## Workflow follow-up

- The owner decides whether the trained model ships on the published static site.
- The owner decides whether to remove or repair the Training Lab's PPO network.
- Later changes: a language model as teacher on a small position set, TD targets, a transformer encoder, sampling opponents' hands.
- Archive the change once the owner accepts the first generation's results.
