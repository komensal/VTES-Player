# Tasks: value network v3

## 1. Generator and champion (D1)
- [x] 1.1 `models/value/generator.json` + `generator.meta.json {generation, sha1, since, reason, benchKey}`; `currentGenerator()` falls back to the champion, then null
- [x] 1.2 At the start of self-play: copy the generator to `data/value/gen-N/generator.json`, record `{generation, sha1, file}` in `state.json` and `run.json`; planners use the copy
- [x] 1.3 Resume: recompute the copy's SHA1; refuse with both hashes and the file name if it differs
- [x] 1.4 After the promotion bench: the D1 table (last-look row checks blunders); `state.generatorDecision` stored once; a rerun of a finished generation changes nothing; a generator-only candidate is archived as `models/value/gen-N.json`
- [x] 1.5 Report and live page name the generator played with and the generator decision ("champion planners" texts → "generator")
- [x] 1.6 Gen-3 as the first generator (owner: yes, 2026-12-21; SHA1 88948fdb…): ask the owner. If yes: `models/value/gen-3.json` (copy of `data/value/gen-3/model.json`), `models/value/generator.json`, `generator.meta.json {generation: 3, sha1, since, reason: "owner", benchKey: "owner", benches: [100-deal +0.054 ± 0.120, 300-deal +0.047 ± 0.070]}`. If no: leave gen-1 until a sequential bench decides
- [x] 1.7 Tests: fallbacks (generator, champion, none); copy and hash on start; resume after the generator changed uses the copy; altered copy refused; every row of the D1 table; rerun idempotent

## 2. Sequential promotion bench (D2)
- [x] 2.1 `runBench` gains `firstDeal`; test: look 1 (deals 0–199) gives the same records as a fixed 200-deal bench
- [x] 2.2 Per-deal summary: one mean difference per deal; SE from per-deal values; recompute an overall summary from stored looks
- [x] 2.3 Looks of `lookDeals` up to `maxDeals`; `c_k = 2.04·sqrt(K/k)`; stop order: errors, proven worse, proven better (then cumulative blunder rule), futility from look 2, last look
- [x] 2.4 Runner: only the promotion bench is sequential; each look's `GameRecord[]` to `data/value/gen-N/seqbench/look-k.json`, `state.seqBench` lists finished looks; report and live page scored by `scoreBench` over all finished looks; stop signal checked between looks; a killed look replays from its first deal
- [x] 2.5 Flags `--look-deals`, `--max-deals` (runner and `aibench.mts --sequential`, `FLAGS` list); validated at start (whole multiple, K = 1..5, look size ≥ `minDeals`); C(K) table 1.960/1.977/2.004/2.024/2.040; frozen in `state.options`; a resume with another value refused naming it
- [x] 2.6 Measure before generation 4: game-level and deal-level SE side by side on a 200-deal bench, and an A/A bench (champion against itself, 200 deals); record in the doc and correct D2's numbers if needed
- [x] 2.7 Report: one row per look (deals, gap, SE, boundary, decision) and the stop reason
- [x] 2.8 Tests: boundaries for every K; C(K) by simulation (false promotion ≤ 2.5% within simulation error); bad settings refused (uneven, K > 5, look < `minDeals`); K = 1 uses 1.96; each stop rule on synthetic records (including sloppier at a crossing, blunders risen at the last look, an error in look 1); resume after a kill in look 3; look size changed on resume refused; informational benches stay fixed

## 3. Seat, order and estimate in samples (D3)
- [x] 3.1 Shard lines gain optional `p`, `seq`, `v`; `seq` taken from the collector's observation counter when the sample is made
- [x] 3.1b `run.json` gains `generator {generation, sha1}`; `SAME_RUN_KEYS` gains `generator`
- [x] 3.2 `v` computed in `finish` for kept samples only, with the generator copy passed through `ShardEnv` (also for `plannerShare = 0` tables); absent without a generator
- [x] 3.3 Measure self-play games/s with and without `v` (same seeds); record the cost
- [x] 3.4 Tests: resume of a self-play folder with another generator refused; old shard reads as before; two quiet samples of one seat in one turn ordered by `seq`; `v` equals the forward pass on the line's encoding; no model → no `v`; `p`/`seq` never reach the network input

## 4. TD(λ) targets (D4)
- [x] 4.1 `pack_shard`: arrays `p`, `seq`, `v` (−1 / NaN when absent); old cache files read as absent
- [x] 4.2 `train_value.py --lambda L`: chains by (run, game, p) ordered by `seq`; `G_i = (1−λ)·v_{i+1} + λ·G_{i+1}`, `G_n = Z`; samples missing a field keep Z; oust head unchanged
- [x] 4.3 Validation and best epoch against Z; summary and model `training` record λ and the generator identities from `run.json`
- [x] 4.4 Checkpoint signature gains λ and the generator SHA1s
- [x] 4.5 Runner option `lambda` (default 1.0), frozen, passed to the trainer
- [x] 4.6 Tests: λ = 1 gives identical weights to the old trainer on a fixture; a hand-built chain's targets; last sample = Z; a sample without `v` left out (A bootstraps from C); equal `seq` ordered turn before quiet; the same game number in two folders makes two chains; a changed λ does not resume a checkpoint

## 5. Wrap-up
- [x] 5.1 `docs/value-network-design.md` §12 (v3): the plateau numbers, D1–D4, the measurements of 2.6 and 3.3
- [x] 5.2 Version bump, `npm run typecheck`, `npm test`, `npx vite build` green; commit, no push
- [ ] 5.3 Report to the owner; generation 4 is the owner's to start

## 6. After generation 4's self-play (D5)
- [x] 6.1 Train λ = 0.7 on generation 4's training folders with the runner's seed and epochs
- [x] 6.2 Sequential bench: λ = 0.7 model against the λ = 1 model
- [x] 6.3 Record both validation errors (against the final result) and the verdict; change the runner's default λ only on a proven gain
