# One safety layer for every bot

OpenSpec change `boty-2-liga`, group 1 (specs: `bot-safety-guards`).

A second-league player never diablerises their own vampire, votes to burn
their own minion or empties their own pool. Until now each bot kind carried
its own private copy of those rules, and the Ollama bot carried almost none.
There is now **one predicate** (`src/ai/safety.ts`) and **one decorator**
(`src/ai/safe-agent.ts`) that every bot kind sits behind.

## 1. The rules (`src/ai/safety.ts`)

`guardedOptions(dp, options, view)` returns the guarded options by id, each
with a reason. It is pure, reads only the option and the seat's
`PlayerView`, and treats an option it does not recognise as unguarded.

| Reason | An option is guarded when |
|---|---|
| `own-diablerie` | it is a `takeAction` `diablerize` whose `targetMinion` the deciding seat controls. Another seat's torpid vampire is judged as usual. |
| `own-burn-vote` | it is a `castVote` FOR while the referendum is a blood hunt whose target the seat controls. |
| `own-oust-vote` | it is a `castVote` FOR while the referendum's declared `perSeat` effect takes the seat's own pool to 0. An absent `perSeat` is *unknown*, never "no effect". |
| `self-oust` | `poolCostOf(option)` is positive and the seat's pool minus it is 0 or less. |

`poolCostOf` is the one place that knows every pool-cost shape a
`LegalOption` carries: a card's `cost.pool` (net of its own `poolGain`
effects, as the heuristic already read it), an entry action's `cost.pool`,
the `poolBurn`, `give` and `pays` params of any card, ability or answer,
an Infernal unlock (`infernalUnlock`, one pool), an influence transfer to a
vampire, a crypt draw and a vampire merge (one pool each), an `influenceOut`
`poolBurn`, a `payToCancel` `pool`, `burnForIntercept` with `currency:
"pool"` (one pool), and a `chooseTerms` whose declared `perSeat` delta for
the deciding seat is negative. `tests/ai/safety.test.ts` has a positive
and a negative control for each.

The heuristic's wider pool *floor* (`poolFloor`), boons and gifts are a
style, not a rule, and stay in its weights.

### Who asks the predicate

- `HeuristicAgent` uses the helpers (`isOwnDiablerie`, `selfOusts`,
  `referendumBurnsOwnMinion`, `referendumOustsSeat`) for its own-diablerie,
  own-burn-vote and self-oust special cases. Scores are unchanged. This is why
  the direct `HeuristicAgent` constructions in `scripts/simulate.mts`,
  `src/ai/trainer.ts` and `scripts/aibench.mts` need no wrapper.
- `MlAgent`'s `allowed[]` mask is `guardedOptions` (when an unguarded option
  exists) plus the expert-score cliff it always had.
- `SafeAgent` is the backstop for every kind, including the ones with no
  rules of their own (the LLM bots).

## 2. The decorator (`SafeAgent`)

`SafeAgent(inner)`:

1. removes guarded options before the inner agent is asked, whenever an
   unguarded one exists, and hands it the very same array when none is
   guarded (so a wrapped bot draws the same random numbers as a bare one);
2. checks the id that comes back;
3. replaces a guarded answer with the best unguarded option by the
   heuristic's score and queues a notice, which the transport writes to the
   game log with `GameLog.note()`.

When every option is guarded the inner agent is asked the full list and its
answer stands: a game never stalls. It is **transparent**: `playstyle`
(saved with a game), `requests`, `fallbacks`, `lastError`,
`maxPromptTokens`, `asyncAlways` and `reset` are forwarded, and
`decideAsync` exists only when the inner agent has one.

Wrapped: every bot `botAgentFor` builds (`styled()` in
`src/ui/botagent.ts`), the bot-comparison candidate and its opponents, the
AI Lab neural candidate, and the bench challenger with `--safe` (always for
`--search`). The bot comparison reads telemetry off the wrapper instead of
`instanceof OllamaAgent`.

## 3. The agent seam

`Agent` (`src/engine/agent.ts`) gained, all optional:

- a fifth `masked` parameter on `decideAsync`;
- `asyncAlways`, replacing the transport's guess `"requests" in agent`;
- `reset()`.

The transport passes `redactFor(state, seat)` on the asynchronous path (and
to its synchronous fallback) as it already did on the synchronous one;
`bot-comparison.ts` passes it on both. The batch harness is synchronous and
already passed it.

## 4. Reset and per-seat memory

`LocalTransport` calls `reset()` on every agent on `undo`,
`undoToActionStart`, `restart` and `load`, after cancelling any pending
request, so an answer still in flight is dropped. `SafeAgent.reset()` clears
its notices and forwards. `OllamaAgent.reset()` clears its memory, retry
cool-down and telemetry counters, and `decideAsync` refuses to remember an
answer once its signal is aborted.

`OllamaAgent` memory used to be a module-level map keyed by a seat that
`botAgentFor` never passed, so every seat wrote under `"unknown"` and a new
game inherited the last one's choices. It is now held by the agent (one seat
of one game), keyed by the seat `botAgentFor` passes, and shown to the model
through a new `memory` argument of `ollamaPrompt`.

## 5. The tuner keeps the sign

`SAFETY_SIGNS` (`voteBurnMyMinion` must stay negative) is enforced in
`randomWeights`, in `mutate` and in `cleanTrainedWeights` when a saved
profile is loaded. A weight that is not already a penalty becomes `-1`; a
penalty of any size is left alone, because its magnitude is legitimately
tunable.

## 6. The control run

`npm run bench -- --safe --deals 80 --seats 5` puts `SafeAgent(Heuristic)`
against the bare heuristic on the Fifth Edition / Hecata mirror (seed 1,
400 games):

```
400 games, 0 draws, 0 errors
  current default (safe) 1.000 VP ±0.091   240 wins   960 ousted
  current default        1.000 VP ±0.112   160 wins   640 ousted
NO DIFFERENCE PROVEN — gap -0.000 VP is inside its own margin of ±0.147
```

The gap is 0.000 (the printed minus sign is floating-point residue of
`1.000 - 1.000`), and the win rate is identical, 20.0% on each side. The
wrapper changes nothing for a bot that already obeys the rules. Reproduce
with the command above (about 220 seconds).

## 7. Known limits

- The layer guards the rules above, nothing else. A bot can still make
  other bad moves; that is what the detectors and puzzles of later groups
  measure.
- `chooseTerms` aimed at the own seat, `give` and `pays` are guarded only
  when they would take the pool to 0; the heuristic's stricter floor stays
  its own.
- An Ollama bot never sees a guarded option, so the "model returned a
  guarded option" override fires only for a model that invents an id it was
  not offered (and the existing retry/fallback handles the rest).
