# Tasks: value network v3

## 1. Generator and champion (D1)
- [ ] 1.1 `models/value/generator.json` + `generator.meta.json`; `currentGenerator()` falls back to the champion
- [ ] 1.2 The runner freezes the generator in `state.json` at the start of self-play; `plannerModel` comes from it; the report names it
- [ ] 1.3 After the bench: promote → champion and generator; `gap − margin > limit` → generator only; `--generator-limit` (default −0.05)
- [ ] 1.4 Record gen-3 as the generator (300-deal bench: +0.047 ± 0.070); copy `data/value/gen-3/model.json` to `models/value/gen-3.json`
- [ ] 1.5 Tests: fallback, freeze on resume, the three outcomes, the limit's edge

## 2. Sequential bench (D2)
- [ ] 2.1 Looks of N deals up to M (defaults 200 and 1,000); O'Brien–Fleming boundaries `2.04·sqrt(K/k)`; promote / proven worse / futility from look 2
- [ ] 2.2 Resumable: a stopped bench continues from its last finished look (looks stored in the generation's state)
- [ ] 2.3 Report: one row per look (deals, gap, SE, boundary, decision); engine errors still refuse promotion; blunders on every look
- [ ] 2.4 `aibench.mts --sequential` for manual benches
- [ ] 2.5 Tests: boundaries, each stop rule on synthetic results, look 1 equals the first 200 deals of a fixed bench

## 3. Seat and estimate in samples (D3)
- [ ] 3.1 Shard lines gain optional `p` and `v`; the collector computes `v` with the generator model from the written encoding
- [ ] 3.2 The trainer reads lines with and without them (gen-1..3 shards unchanged)
- [ ] 3.3 Measure self-play games/s with and without `v` (same seeds); record the cost
- [ ] 3.4 Tests: old shard reads as before; new line carries both; `v` equals the model's forward pass on the line's encoding; `p` does not reach the network input

## 4. TD(λ) targets (D4)
- [ ] 4.1 `train_value.py --lambda L`: per game and seat chain, `G_i = (1−λ)·v_{i+1} + λ·G_{i+1}`, `G_n = Z`; oust head unchanged; samples without `p` keep Z
- [ ] 4.2 Summary records λ and the generator; runner setting `lambda` (default 1.0) frozen in `state.json`
- [ ] 4.3 Tests: λ = 1 gives identical weights to today on the same data and seed; a hand-built chain's targets; last sample = Z

## 5. Wrap-up
- [ ] 5.1 `docs/value-network-design.md` §12 (v3): the plateau numbers, D1–D4, the measurements of 3.3
- [ ] 5.2 Version bump, `npm run typecheck`, `npm test`, `npx vite build` green; commit, no push
- [ ] 5.3 Report to the owner; generation 4 is the owner's to start (it will play with the gen-3 generator and bench sequentially)

## 6. After generation 4's self-play (D5)
- [ ] 6.1 Train λ = 0.7 on generation 4's folders with the runner's seed and epochs
- [ ] 6.2 Sequential bench: λ = 0.7 model against the λ = 1.0 model
- [ ] 6.3 Record both validation errors (against the final result) and the verdict; change the runner's default λ only on a proven gain
