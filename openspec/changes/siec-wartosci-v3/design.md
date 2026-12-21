# Design: value network v3

Context, numbers and the three causes: `proposal.md`. Background:
`docs/value-network-design.md` (§3 samples and labels, §8 the bench, §10 the
runner, §11 v2). Everything here is runner, shard and trainer work; the engine,
the encoding (`ENCODING_VERSION = 1`), the model file (`vtes-value-v1`) and the
in-game forward pass do not change.

## D1. Generator and champion are two roles

**Decision.** `models/value/champion.json` stays "the proven best"; a new
`models/value/generator.json` + `generator.meta.json {generation, since, reason,
gap, margin}` is "what self-play planners use". `scripts/value/generation.ts`
reads the generator for `plannerModel` (falling back to the champion when no
generator file exists) and freezes it in `state.json` at the start of self-play,
like `trainData`.

After the bench: promoted → champion AND generator. Not promoted, but
`gap − margin > −0.05` (the 95% lower bound above the non-inferiority limit,
`--generator-limit`) → generator only. Otherwise nothing changes.

**Why.** Gen-2 and gen-3 were both played by gen-1's planner, because the
generator WAS the champion and nothing was promoted. The gains a new model makes
cannot show up in the data it trains its successor on. AlphaZero dropped its
gating for the same reason; keeping a non-inferiority limit means a model
measurably worse than the champion never plays the games.

**Alternatives.** (a) Always the newest model, no limit: one bad training run
would poison a whole generation's data. (b) Half the planner tables champion,
half newest: halves the effect; the replay buffer already keeps older games in
the mix. (c) Lower the promotion bar: would put unproven models in front of
players; the champion is what the browser plays.

**Right now.** Gen-3 qualifies: 300-deal bench +0.047, margin ±0.070, lower bound
−0.023 > −0.05. Task 1.4 records it as the generator (its model is
`data/value/gen-3/model.json`; copied to `models/value/gen-3.json`).

## D2. Sequential bench with O'Brien–Fleming boundaries

**Decision.** Looks every 200 deals (1,000 games), at most 5 looks (1,000 deals).
At look k of K = 5 the gap is proven when `|gap| > c_k · SE`, with
`c_k = 2.04 · sqrt(5 / k)`: 4.56, 3.23, 2.63, 2.28, 2.04. Ahead beyond the
boundary → promote; behind beyond it → stop, proven worse; from look 2 on,
`gap ≤ 0` → stop for futility. The overall false-promotion rate stays at 5%
two-sided. The SE is the one the bench already reports (margin / 1.96), computed
on all deals so far; deals are the promotion set's deals in order, so look 1 of a
sequential bench is exactly today's first 200 deals.

**Numbers.** From the 300-deal bench, `SE · sqrt(deals) ≈ 0.62` VP. At 1,000
deals SE ≈ 0.020, so the last boundary is ≈ 0.040 VP; a true +0.05 VP gain is
then promoted about 70% of the time, against ~10% with today's 100-deal bench.
Cost at 0.30 games/s with 14 workers: ~55 min a look, 4.6 h at most; a candidate
that is not better usually stops at look 2 (~1.9 h).

**Alternatives.** Pocock (same boundary every look, ≈ 2.41 for K = 5): stops
large gains sooner but its last boundary is ≈ 0.047 VP, so small gains are rarely
proven, and small gains are what is left. A fixed 1,000-deal bench: 4.6 h every
time, including for clearly worse candidates. SPRT: needs a fixed alternative
gain chosen in advance; O'Brien–Fleming answers the question the runner already
asks ("is it better, with what margin").

**Kept.** A bench with engine errors refuses promotion; blunder detection runs on
every look; the report shows each look's gap, SE and boundary.

## D3. Seat and generator estimate in each sample

**Decision.** Two optional fields in the shard line: `p` (the perspective seat's
index at the table) and `v` (the generator's VP estimate of that position, from
the very encoding written to the line). `v` is one forward pass of the generator
model (well under a millisecond; ~35 samples a game). Heuristic-only tables
compute it too, so every new sample has both. `p` is not an input to the network
(the encoding is already seat-relative); it only orders a seat's samples.

**Why record `v` instead of evaluating in Python.** The trainer would need an
importer for `vtes-value-v1` and the generator's vocabulary; recording at write
time uses the TypeScript forward pass that the parity test already pins to the
Python one (1.5e-6). It also fixes the estimates to the model that played, which
is what TD bootstrapping on these games means.

**Old shards.** No `p`, no `v`: read exactly as before, final-VP label only.

## D4. TD(λ) targets in the trainer

**Decision.** `train_value.py --lambda L` (default 1.0). For each game and seat
`p`, order the samples by turn: s_1 … s_n with recorded estimates v_i and final
VP Z. Targets: `G_n = Z`; `G_i = (1 − λ) · v_{i+1} + λ · G_{i+1}`. λ = 1 gives
`G_i = Z` for every sample, so the default trains the same model as today
(scenario pinned by a test: same data and seed → identical weights). The oust
head keeps the final label. Turn-boundary and quiet samples are both in the
chain (quiet samples sit between turn samples by turn number; ties keep file order).

The chain is sparse: about 35 samples a game over five seats, so a seat has
about 7 and consecutive ones are a few turns apart. That is still the standard
λ-return over the observed states; if the comparison bench shows the chain is
too sparse, raising `turnKeep` is a setting (more data per game, larger shards).

**Measurement before adoption (D5).** λ stays 1.0 in the runner until the
comparison bench shows a better value.

**Alternatives.** Reanalysing every sample with the newest model (MuZero
"reanalyse"): needs the Python importer and a pass over millions of samples per
generation; a later step if TD helps. Auxiliary heads (pool in two turns, next
oust): extra signal, but a format change to the model file. Lower-noise final
labels (rank, win/no-win): changes what "value" means to the planner.

## D5. The target comparison bench

Once a generation's shards carry `p` and `v`: train two models on the same
folders, seed and epochs, λ = 1.0 (the runner's own) and λ = 0.7; bench the TD
model against the λ = 1.0 model with the sequential bench. The verdict and both
validation errors go into `docs/value-network-design.md`; the runner's default λ
changes only on a proven gain. Validation error is reported against the FINAL
result for both, since the TD model is expected to be worse at predicting noise.

## Risks

- **Generator drift:** a chain of "not worse" models each 0.04 behind the last
  could drift down. Mitigation: the limit is measured against the CHAMPION, not
  the previous generator.
- **Bench length:** a close candidate can take 4.6 h. Acceptable: it only happens
  when the candidate is close, and futility stops the rest.
- **λ chosen on one bench:** one value (0.7) is tried, not a sweep, to keep the
  bench count small; the doc records it as a single measurement.
