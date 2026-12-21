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
| gen-3 | Balanced | +0.349 | ±0.12 | real |

Validation VP error: 1.250 → 1.228 → 1.221 (always guessing the mean: 1.615).
Every bench against gen-1 lands near +0.05: probably a real but small gain that a
100-deal bench (margin ±0.12) cannot see. Three causes, all in the code:

1. **The data generator never changes.** Self-play planner tables use the
   CHAMPION's model (`plannerModel: models/value/champion.json`). No generation
   since gen-1 was promoted, so gen-2 AND gen-3 were both played by gen-1's
   planner. The loop "better model → better games → better model" is cut at the
   promotion gate: the games each new model learns from are the same kind of games.
2. **The bench cannot see the gains that are left.** The promotion bench is a
   fixed 100 deals (margin ±0.12). Gains of 0.05 VP need ~600–700 deals to be
   proven. A fixed large bench costs ~4 h every generation; a fixed small one
   rejects every real but small gain.
3. **The label is mostly noise.** Each sample is labelled with the seat's FINAL
   VP, decided up to ~40 turns later by dice-free but very branching play of five
   seats. The error floor is high (1.22 of 1.62 is still unexplained) and later
   generations shave hundredths off it. Bootstrapped targets (the previous model's
   own estimate a few turns later, blended with the final result: TD(λ)) are the
   standard way to cut that variance.

## What changes

1. **A data generator separate from the champion.** The runner keeps two roles:
   the *champion* (proven best; what the browser plays) and the *generator*
   (the newest model that is not proven WORSE than the champion; what self-play
   planners use). After its bench a candidate becomes the generator when its
   gap's lower bound is above a non-inferiority limit (default −0.05 VP), even if
   it is not promoted. Recorded in `models/value/generator.meta.json`; the
   generation's state names the generator it used.
2. **A sequential promotion bench.** The bench is played in looks of 200 deals,
   up to 1,000, with O'Brien–Fleming boundaries so that looking several times
   does not raise the false-promotion rate. It stops early when the gain is
   proven (promote), when the candidate is proven worse (stop), or when after a
   look the gap is ≤ 0 past the second look (futility). The report shows every look.
3. **The seat and the generator's estimate in each sample.** New shards carry
   the perspective seat's index (optional field `p`) and the generator model's VP
   estimate of the position (optional field `v`, one forward pass, under a
   millisecond); old shards stay readable unchanged (no `p`: final-VP label
   only). `ENCODING_VERSION` stays 1.
4. **Bootstrapped targets (TD(λ)) in the trainer, behind a switch.** For samples
   with `p`, the target blends the final VP with the previous model's estimate at
   that seat's later samples in the same game, as recorded in `v` by the
   generator during self-play (no model is loaded by the trainer). λ is a
   setting (default 1.0 = today's label, until a bench shows a better value).
5. **A target comparison bench.** On one generation's data, train the final-VP
   model and a TD model (λ = 0.7) with the same seeds, bench them against each
   other and against the champion; record which label the runner uses from then on.

## Out of scope

- Running generation 4 (the owner starts it).
- A deeper planner (more than one turn) or a new search.
- Rewriting the engine in another language (decided against, 2026-12-21: the
  engine is not the bottleneck; card handlers would all be rewritten).
- Changing the encoding or the model file format.
- A language-model teacher.
