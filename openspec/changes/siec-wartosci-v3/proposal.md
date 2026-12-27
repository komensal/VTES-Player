# Proposal: value network v3 — break the plateau: a data generator that moves, a bench that can see small gains, bootstrapped targets

## Why

Three generations, measured on the promotion set (`config/promotion-precons.json`):

| | against | gap (VP) | margin | verdict |
|---|---|---|---|---|
| gen-1 | Balanced | +0.205 | ±0.125 | promoted |
| gen-2 (old trainer) | champion gen-1 | — | — | training died in epoch 9, never benched |
| v2-check (gen-1 + gen-2 data, traits) | champion gen-1 | +0.034 | ±0.120 | no difference proven |
| gen-3 | champion gen-1 | +0.054 | ±0.120 | no difference proven, champion stays |
| gen-3, 300 deals | gen-1 | +0.047 | ±0.070 | no difference proven |
| gen-3 | Balanced | +0.349 | ±0.121 | real |

Validation VP error: 1.250 → 1.228 → 1.221 (always guessing the mean: 1.615).
Every bench against gen-1 lands near +0.05: probably a real but small gain that a
100-deal bench (margin ±0.12) cannot see. Two causes are facts in the code, the
third is a hypothesis to be measured:

1. **The data generator never changes (fact).** Self-play planner tables use the
   CHAMPION's model (`scripts/value/generation.ts`, `plannerModel`; gen-3's
   `run.json` names `models/value/champion.json`). Nothing was promoted after
   gen-1, so gen-2 AND gen-3 were both played by gen-1's planner. The loop
   "better model → better games → better model" is cut at the promotion gate.
2. **The bench cannot see the gains that are left (fact).** The promotion bench
   is a fixed 100 deals (margin ±0.12); a 0.05 VP gain needs ~600–700 deals.
   A fixed large bench costs ~4.6 h every generation; a fixed small one rejects
   every real but small gain.
3. **The label may be mostly noise (hypothesis).** Each sample is labelled with
   the seat's FINAL VP, decided up to ~40 turns later. 1.22 of 1.62 is still
   unexplained; that may be outcome noise, or a limit of the model. Bootstrapped
   targets (TD(λ)) are the standard way to cut outcome noise; they go in behind a
   switch and are adopted only if a bench proves them better.

## What changes

1. **A generator separate from the champion.** The champion stays "proven best,
   what the browser plays". The generator is "what self-play planners use". A
   candidate becomes the generator when it is promoted, or when the sequential
   bench runs to its last look without rejecting it (no engine errors, not proven
   worse, not stopped for futility, blunders not risen). The generator a
   generation plays with is frozen as a COPY in the generation's folder with its
   hash; a resume checks the hash. The decision is recorded once, like promotion.
2. **A sequential promotion bench.** Only the promotion bench (against the
   champion, or against Balanced when there is no champion) becomes sequential:
   looks of 200 deals up to 1,000, O'Brien–Fleming boundaries (false promotion
   ≤ 2.5%), standard error computed per DEAL (the five rotations of a deal are one
   observation), stops for errors, proven worse, futility from look 2, and the
   existing blunder rule. Each look is saved; a killed bench replays only the
   unfinished look. The other benches stay fixed at `--deals` (default 100).
3. **Seat, order and estimate in each sample.** New shard lines carry the
   perspective seat (`p`), a per-game observation index (`seq`) and, when the
   generation has a generator, its VP estimate of the position (`v`, computed only
   for samples that survive the reservoir). `run.json` records the generator's
   identity. Old shards stay readable unchanged. `ENCODING_VERSION` stays 1.
4. **TD(λ) targets in the trainer, behind a switch.** Chains per (folder, game,
   seat) ordered by `seq`; default λ = 1 trains the same weights as today;
   validation and best-epoch choice stay against the final result; λ and the
   generator's identity enter the checkpoint signature and the summary.
5. **A comparison experiment** after generation 4's self-play: a λ = 0.7 model
   against the λ = 1 model on the same data, sequential bench. The runner's default
   λ changes only on a proven gain.

## Out of scope

- Running generation 4 (the owner starts it).
- A deeper planner (more than one turn) or a new search.
- Rewriting the engine in another language (decided against, 2026-12-21: the
  engine is not the bottleneck; every card handler would be rewritten).
- Changing the encoding or the model file format.
- Re-evaluating old samples with a newer model ("reanalyse").
- A language-model teacher.
