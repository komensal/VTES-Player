# Design: value network v3

Context, numbers and the causes: `proposal.md`. Background:
`docs/value-network-design.md` (§3 samples and labels, §8 the bench, §10 the
runner, §11 v2). Runner, bench, shard and trainer work only; the engine, the
encoding (`ENCODING_VERSION = 1`), the model file format (`vtes-value-v1`) and
the in-game forward pass do not change.

Revised 2026-12-21 after a review; the review's points and what was done with
each are listed at the end (§R).

## D1. Generator and champion are two roles

**Files.** `models/value/champion.json` stays "proven best". New:
`models/value/generator.json` + `generator.meta.json {generation, sha1, since,
reason, benchKey}`. `currentGenerator()` reads them; with no generator file it
returns the champion; with neither, null (self-play has no planner model, as in
generation 1).

**Frozen copy.** At the start of self-play the runner copies the generator's
model to `data/value/gen-N/generator.json` and records `generator: {generation,
sha1, file}` in `state.json` (next to `trainData`). Self-play planners AND the
sample estimates (D3) use the copy. On resume the runner recomputes the copy's
SHA1 and refuses to continue if it differs. `run.json` settings carry the same
`{generation, sha1}`, so the shard folder names its generator without the state.

**Decision rule** (made once, after the promotion bench, stored as
`state.generatorDecision` next to `state.promotion`; a rerun of a finished
generation reads it and changes nothing):

| promotion bench outcome (D2) | champion | generator |
|---|---|---|
| promoted | candidate | candidate |
| reached the last look, no boundary crossed, blunders not risen | stays (`no-proven-gain`) | candidate |
| reached the last look, no boundary crossed, blunders risen | stays (`no-proven-gain`) | stays (reason: blunders risen) |
| stopped: engine errors | stays | stays |
| stopped: proven worse | stays | stays |
| stopped: futility (gap ≤ 0 at a look ≥ 2) | stays | stays |
| boundary crossed but blunders rose ("sloppier") | stays | stays |
| no champion (bench vs Balanced), not promoted | none | none |

**Why this rule and not a non-inferiority bound.** The first draft made the
candidate the generator when `gap − margin > −0.05`, evaluated wherever the
sequential bench stopped. That is not a valid 95% bound under sequential
monitoring, and it interacted with futility: an equal candidate stopped at look 2
(margin ≈ 0.06) failed it, the same candidate with lucky noise passed it later.
"Not rejected by the bench" is deterministic, uses the bench's own stop rules,
and does not lengthen the bench. It is a practical rule, not a confidence bound;
roughly, an equal candidate passes it about a third of the time (it must stay
ahead at looks 2–5), a candidate 0.05 VP worse under 5% of the time (it must be
ahead at look 2, where the standard error is ≈ 0.03). The champion, which players
meet, still needs a proven gain.

**Why a separate generator at all.** Gen-2 and gen-3 were both played by gen-1's
planner, so no new model's gains reached its successor's data. AlphaZero dropped
gating for this reason; the rule above keeps a weak gate.

**Right now.** No generator file exists, so generation 4 would still use gen-1.
Gen-3's bench was the old fixed bench (+0.054 ± 0.120 at 100 deals; +0.047 ±
0.070 at 300 in a separate bench), which the new rule cannot read. Task 1.6
records gen-3 as the generator by OWNER DECISION, or leaves it to the first
sequential bench. If the owner decides: `models/value/gen-3.json` (copy of
`data/value/gen-3/model.json`), `models/value/generator.json`, and
`generator.meta.json {generation: 3, sha1, since, reason: "owner", benchKey:
"owner", benches: [the 100-deal and 300-deal results]}`.

**Archive.** `data/` is git-ignored and per machine, so whenever a candidate
becomes the generator without being promoted, its model is also kept as
`models/value/gen-N.json`, as a promotion already does.

## D2. Sequential promotion bench

**Which bench.** Only the promotion bench: `vs-champion`, or `vs-balanced` when
there is no champion. `vs-balanced` with a champion and `vs-random` stay fixed at
`deals` (default 100). The look size must be at least `minDeals` of
`config/promotion-precons.json`.

**Looks and boundaries.** Looks of `lookDeals` (default 200) deals, at most
`maxDeals` (default 1,000), K = maxDeals / lookDeals looks. At look k the gap is
proven when `|gap| > c_k · SE`, `c_k = C(K) · sqrt(K / k)` (O'Brien–Fleming,
two-sided α = 0.05, so a false promotion is ≤ 2.5%). The constant depends on K
and assumes equally spaced looks, so the settings are validated when a
generation (or `aibench.mts --sequential`) starts:

- `maxDeals` must be a whole multiple of `lookDeals`, and `lookDeals ≥ minDeals`;
- K must be 1 to 5, with C(K) = 1.960, 1.977, 2.004, 2.024, 2.040
  (Jennison & Turnbull, table 2.3); K = 1 is the ordinary fixed bench (1.96);
- anything else is refused with a message naming both settings.

Defaults give K = 5: c_k = 4.56, 3.23, 2.63, 2.28, 2.04. A test checks each
C(K) by simulation (the false-promotion rate under no difference stays ≤ 2.5%
within simulation error), so a wrong table entry cannot slip in. Stop rules, checked in
this order after each look:

1. any engine error in the look → stop, `bench-errors`;
2. gap < −c_k · SE → stop, proven worse;
3. gap > c_k · SE → decide promotion with today's other rules
   (`scripts/value/promotion.ts`): blunders, counted CUMULATIVELY over all looks
   so far, risen beyond the blunder margin → stop, `sloppier`; else promote;
4. k ≥ 2 and gap ≤ 0 → stop, futility;
5. k = K → stop, no difference proven (the generator case of D1; the blunder
   rule is checked here too).

**Standard error per deal.** `summarizeGames` takes one difference per GAME and
treats the five rotations of a deal as independent. They share the deal's seed,
decks and shuffles, so they can be correlated, in either direction. The
sequential bench uses one value per deal: the mean of its games' differences;
SE = sd(per-deal values) / sqrt(deals). The `SE · sqrt(deals) ≈ 0.62` used for
the numbers below is the per-game figure from the 300-deal bench; the bench JSON
does not keep per-game records, so the per-deal figure is measured in task 2.6
(game-level and deal-level SE side by side, plus an A/A bench: the champion
against itself). With 0.62: SE ≈ 0.044 at 200 deals (first boundary ≈ 0.20 VP),
≈ 0.020 at 1,000 (last boundary ≈ 0.040 VP); a true +0.05 VP gain is promoted
roughly 70% of the time, against ~10% with today's 100-deal bench.

*Measured (task 2.6, 2026-12-21).* Gen-3 against gen-1, 200 deals: SE per game
0.0443, per deal 0.0399, so `SE · sqrt(deals) ≈ 0.56`, about 10% below the 0.62
assumed above; the numbers above are slightly conservative and stand. With 0.56:
first boundary ≈ 0.18 VP, last ≈ 0.036 VP, a true +0.05 VP gain promoted roughly
75% of the time. The A/A bench (gen-1 against itself, 200 deals) gave gap −0.002
± 0.081, no false difference, but its per-deal SE (0.0026) is degenerate: with one
deterministic policy every rotation of a deal is the same game, so per-deal
differences cancel. A/A checks bias, not the per-deal SE; only a real pair does.

**Cost** at 0.30 games/s with 14 workers: ~55 min a look, 4.6 h at most; a
candidate that is not better usually stops at look 2 (~1.9 h).

**Running and resuming.** Each look is its own `runBench` call over deals
`[lookStart, lookEnd)`: `runBench` gains a `firstDeal` setting (deals are
generated by index in `playDeal(opts, d)`, so look 1 is exactly a fixed bench's
first 200 deals). After a look the runner writes the look's game
records (the `GameRecord[]` `runBench` returns: VP, seats, pools, winner,
blunders) to `data/value/gen-N/seqbench/look-k.json` (about 1,000 games, a few
hundred KB) and appends `{k, deals, file, decisionAtLook}` to `state.seqBench`.
Everything the report and live page show (each policy's VP, wins, ousted, VP by
seat, draws, blunders, per precon) comes from `scoreBench` over the records of
all finished looks: the code that scores a fixed bench today, so nothing is
recomputed by hand. The per-deal SE is computed from the same records. The
runner checks its stop signal between looks; a look killed midway (no file yet)
is replayed from its first deal.

**Report.** One row per look (deals so far, gap, SE, boundary, decision), the
stop reason, the generator decision, and the generator the generation played
with. Live page and report texts that say "champion planners" say "generator".

**Settings.** `--look-deals`, `--max-deals` on `scripts/generation.mts` and on
`scripts/aibench.mts --sequential` (its `FLAGS` list); frozen in
`state.options`; a resume with a different value is refused, naming it.

**Alternatives.** Pocock (≈ 2.41 at every look): stops large gains sooner but
its last boundary is ≈ 0.047 VP, so small gains are rarely proven. A fixed
1,000-deal bench: 4.6 h every time. SPRT: needs a fixed alternative gain.

## D3. Seat, order and estimate in each sample

**Fields.** Optional fields in the shard line: `p` (the perspective seat's index
at the table), `seq` (the collector's observation counter at the moment the
sample was taken: it increases with every `observe` call, so it orders all
samples of a game chronologically), `v` (the generator copy's VP estimate of the
encoded position). None is a network input; the encoding is already
seat-relative.

**Why `seq`.** `SampleCollector.finish` writes all turn samples before all quiet
ones, each sorted by (turn, seat), and the reservoir (`take`) overwrites random
slots, so file order is not observation order; two quiet samples of one seat in
one turn could come out reversed. `seq` is recorded when the sample is made.

**Run identity.** `run.json` gains `generator: {generation, sha1}`, and
`SAME_RUN_KEYS` in `scripts/value/selfplay-run.ts` gains `generator`, so a
self-play folder cannot be resumed with a different generator (the check that
already refuses a different `plannerModel`).

**When `v` is computed.** In `finish`, for the kept samples only (about 35 a
game), not when the reservoir takes a candidate (which can be 100+ a game).
The collector receives the generator copy's model from `ShardEnv`, independent
of the planner (`plannerShare = 0` tables get `v` too). Without a generator:
`p` and `seq` are written, `v` is absent.

**Why record `v` rather than evaluate in Python.** The trainer would need an
importer for `vtes-value-v1`; the TypeScript forward pass is already pinned to
the Python one by the parity test (1.5e-6), and the estimates are then those of
the model that played.

**Old shards.** No `p`, `seq`, `v`: read exactly as before.

## D4. TD(λ) targets in the trainer

**Chains.** Group samples by (run, game, p): `run` is the folder index the trainer
already keeps (game numbers repeat across folders), ordered by `seq`, ties
broken by kind (turn sample before quiet sample; a seat gets at most one of each
per observation, so (seq, kind) is unique within a chain). A chain
s_1 … s_n with estimates v_i and final VP Z: `G_n = Z`,
`G_i = (1 − λ) · v_{i+1} + λ · G_{i+1}`. A sample with `p` but no `v` or `seq`
is LEFT OUT of the chain and keeps Z; the chain joins its neighbours (samples A,
B, C with B lacking `v`: A bootstraps from C). Real runs are all-or-none, but
the rule is fixed and tested. Samples of old shards
keep Z. The oust head keeps the final label.

**Default.** `--lambda 1.0`: every target is Z, the loss and batches are
unchanged, so the same data and seed give the same weights. Measured on a real
gen-3 shard (CPU, one epoch): the old trainer against itself differs by at most
1.2e-7 per weight (float summation order on CPU threads), and the new trainer at
λ = 1 against the old by the same 1.2e-7; so "identical" means "within the
trainer's own run-to-run difference". The model file differs in its `createdAt` and `training`
record (λ, generator identities).

**Validation.** Validation error and best-epoch choice are against Z for every λ,
so runs with different λ compare.

**Checkpoint and cache.** The checkpoint signature gains λ and the sorted
generator SHA1s of the folders (from their `run.json`); a different λ trains
from scratch, as for any other setting. `pack_shard` adds arrays `p`, `seq`, `v`
(−1 / NaN when absent); a cache file without them, built from an old shard,
reads as "absent", which is what its shard holds.

**Runner.** `lambda` is a generation option, frozen in `state.options` (D2's
resume rule), passed to `train_value.py --lambda`.

**The chain is sparse:** about 7 samples per seat per game, a few turns apart.
That is still the λ-return over the observed states; raising `turnKeep` is a
setting if D5 shows the chain is too sparse.

## D5. The target comparison experiment

After generation 4's self-play (shards with `p`, `seq`, `v`): train λ = 0.7 on
generation 4's training folders with the runner's seed and epochs, and bench it
against the runner's λ = 1 model with the sequential bench. Only these two are
benched (a bench against the champion for each would add hours). Both
validation errors (against Z) and the verdict go into
`docs/value-network-design.md`; the runner's default λ changes only on a proven
gain. This is an experiment, so it is in the design and tasks, not in the specs.

## Risks

- **Generator drift:** each generator is checked against the CHAMPION, not
  against the previous generator, so a chain of slightly worse generators cannot
  walk away from the proven model unnoticed.
- **Bench length:** a close candidate can take 4.6 h; futility stops most others
  at ~1.9 h.
- **SE assumption:** if per-deal SE turns out much larger than per-game SE, the
  numbers in D2 change (more deals needed); task 2.6 measures it before
  generation 4.
- **λ chosen on one bench:** one value (0.7), recorded as a single measurement.

## §R. Review of 2026-12-21: points and outcomes

| # | point | outcome |
|---|---|---|
| 1 | non-inferiority bound conflicts with futility; not a valid sequential bound; scenario used 300-deal numbers | rule replaced by "not rejected by the bench" (D1); scenarios use real looks |
| 2 | frozen path to a mutable file; decision not idempotent; task 1.4 incomplete | frozen copy + SHA1 checked on resume; decision stored once; tasks 1.2–1.6 |
| 3 | sequential bench not integrated (which benches, flags, blunder rule, errors, resume) | D2 "which bench", stop order, per-look state, `firstDeal`, flags |
| 4 | SE counts rotations as independent; "5%" vs two-sided | SE per deal; measured with an A/A bench (task 2.6); false promotion ≤ 2.5% |
| 5 | file order is not chronological; chains must include the folder; `p` without `v` | `seq`; chains by (run, game, p); such samples keep Z |
| 6 | generator identity unknown to the trainer; no-model case; cost of `v` | identity in `run.json`; `v` absent without a model; computed in `finish` only |
| 7 | checkpoint signature, cache, "identical model", validation, λ on resume | all in D4 and the specs |
| 8 | proposal and design disagreed on D5's benches | two models only; experiment, not a spec |
| minor | no-champion case, report texts, flags | D1 table, D2 report and settings |

Second review, same day:

| # | point | outcome |
|---|---|---|
| 1 | configurable looks vs a constant for K = 5 | K = maxDeals / lookDeals, must divide, K ≤ 5, C(K) table, checked by simulation; bad settings refused |
| 2 | what `state.seqBench` stores vs what the report reads | per-look `GameRecord[]` files; everything scored by `scoreBench` |
| 3 | missing `v`/`seq` in a chain; equal `seq` | left out, chain joins neighbours; ties by kind |
| 4 | D1 last-look row lacked the blunder condition | row split; kind `no-proven-gain`, not generator |
| 5 | task 1.6 files; archive generator-only models; `SAME_RUN_KEYS`; frozen look settings scenario | D1 "Right now" and "Archive"; D3 "Run identity"; spec scenario |
