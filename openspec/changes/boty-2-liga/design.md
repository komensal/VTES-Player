# Design

## Context

See `proposal.md` (Why) for the motivation and the measurements. The current
state that shapes the approach:

- **Agent seam.** `Agent.decide(dp, options, view, masked?)` is synchronous.
  `decideAsync?(dp, options, view, signal)` already exists, and the transport
  pump uses it (`src/engine/agent.ts`). Bots are built in
  `src/ui/botagent.ts` (`botAgentFor`). Precons already map to a playstyle
  there (`deckPlaystyle`).
- **Safety rules are duplicated:**
  - the heuristic scores own-vampire diablerie at `selfOustGuard` (−1000) and
    prices blood-hunt votes on its own minion negatively
    (`src/ai/heuristic.ts`);
  - `MlAgent` re-implements both as an `allowed[]` filter;
  - `OllamaAgent` only filters influence and hopeless blocks.

  The tuner (`src/ai/trainer.ts`) mutates `voteBurnMyMinion` within
  [−50, +10].
- **Simulation is available.** `SearchAgent` clones the masked state, applies
  a move and runs to the end of the action at about 0.84 ms per option, with
  a 100% success rate (`docs/ai-v2-design.md` §3).
- **Full replays already exist.** The dev server writes a full replay of
  every played game to `logs/*.log`: a `SETUP` JSON line plus one `>` option
  id per decision (`docs/game-log-design.md`). The header does not record
  which bot kind played each seat. Every engine event is kept in
  `state.eventLog`.
- **The existing LLM path is the Ollama-only bridge.** `scripts/ollama-bridge.ts`
  is loopback-only, Vite middleware, and hard-wired to `127.0.0.1:11434`.
  Card texts come from `loadCatalog()`.
- **Batch running.** `src/ai/batch.ts` (`runGame`, `runBatch`) is synchronous
  and has no per-decision observer. `npm run bench` gives paired, rotated
  matches with margins and controls (`docs/ai-bench-design.md`).
- **Speed.** A full 5-seat game runs at 1.9 games/s on one thread.
- **Constraints:**
  - no new runtime dependency (only `peerjs`);
  - the engine stays untouched, and cards are never special-cased;
  - the information boundary is `redactFor`;
  - every change bumps `PLATFORM_VERSION`.

## Goals / Non-Goals

**Goals:**

- Close the blunders the owner sees with one shared safety layer (stage 0a).
- Measure bot quality synthetically: detectors, a post-game report and
  puzzles. This gives a baseline per existing bot kind before any new bot
  exists (stage 0b).
- Find out cheaply whether an LLM is worth building on, using a model probe
  on puzzles (stage 1). **This is a go/no-go gate for stage 3.**
- Give bots a plan at three levels: deck knowledge (playbook), a memory of
  this game (table read) and a plan for this round (intent + tactician)
  (stages 2–3).
- Keep every stage measurable against a control.

**The "second league" exam (acceptance yardstick for stage 3):**

1. Zero `blunder`-severity detector hits per 100 games for the strategist.
2. A puzzle pass rate above the heuristic's in every category.
3. A positive VP margin against Balanced on paired 5-seat matches over at
   least three precon archetypes.
4. The owner's judgement from playing.

The thresholds for 2 and 3 are set by the owner after the stage-0b baseline
exists. Setting them earlier would be guessing.

**Non-Goals:**

- No engine or rules change. Card defects found by detectors go to
  `weryfikacja-zasad-i-kart`.
- Stage 4 (a planner with a learned value network as an offline strategist),
  PPO repairs, imitation or distillation, and LLM-as-judge are later changes.
  The intent seam is built so stage 4 plugs in as one more strategist.
- No bot on the published static site. LLM kinds are dev-server only.
- No deeper opponent modelling or determinization of opponents' hands.
- No knowledge of opponents' real deck lists. Precon recognition (D14) uses
  public cards plus published precon lists only, and is off by default.

## Decisions

### D1. Safety is a decorator, not a per-agent rule

The layer is a pure `guardedOptions(dp, options, view)` plus a `SafeAgent`
wrapper around any `Agent`. The wrapper:

1. removes guarded options before calling the inner agent, whenever an
   unguarded one exists;
2. checks the returned id;
3. replaces a guarded answer with the best unguarded option by the heuristic
   score, and emits a log notice.

`botAgentFor` and every CLI or bench factory wrap their agents. `MlAgent`'s
private filter and the heuristic's diablerie and vote special cases then
delegate to the shared predicate, so there is one place to read.

*Alternative:* add the missing guards to `OllamaAgent`. This was rejected
because it is the third copy of one question, and the next bot kind would
miss them again (CLAUDE.md, "funnel through one helper").

*Control:* `bench` with `SafeAgent(Heuristic)` against `Heuristic` must show
0.000. The heuristic never picks a guarded option, but removing options could
in principle shift its tie-break stream, and this control proves it does not.

### D2. Tuner bounds keep the sign

A `SAFETY_SIGNS` table (`voteBurnMyMinion < 0`, plus any future safety-carrying
weight) is enforced in `randomWeights`, in `mutate`, and when a tuned profile
is loaded from settings.

*Alternative:* remove the weight from `TRAINABLE_WEIGHT_KEYS`. This was
rejected because tuning its magnitude is legitimate. Only the sign is a rule.

### D3. Detectors are observers over decisions

- A detector is a pure function. It receives a `DecisionRecord`: the
  decision, the options, the chosen id, the seat's view and masked state
  before the choice, and the `eventLog` index at that moment.
- Outcome detectors (`card-without-effect`, `permanent-never-used`) also
  receive a later `OutcomeRecord` once the card's resolution is complete.
  Effect is decided by an **event classification**: bookkeeping events
  (cost paid, card moved to the ash heap, draw) versus effect events. An
  unknown event type counts as an effect, which errs towards fewer false
  positives.
- "Another seat responded" means that between the play and its resolution
  some other seat chose a non-pass option.
- `runGame` gains an optional `observer` argument, and an async twin
  `runGameAsync` drives agents with `decideAsync` for LLM kinds in Node.
- The post-game report parses a log file (`SETUP` plus the `>` lines),
  replays it with `replay()`-equivalent engine calls, and feeds the same
  observer.

*Why judge on the masked state:* this is the same object the bot had, so a
detector cannot call something a blunder because of a card the bot could not
see.

### D4. The bot kind goes into the log header

A new header line `bots      <seat>=<kind>[:<detail>], …` is added (for
example `strategist:kimi-k2.6`). The parser treats a missing line as
`unknown`, so older logs keep working.

### D5. Profiles cross into Node as files

Trained weights and the neural model live in browser local storage. The AI
Training Lab gains "download profile JSON". The CLIs take
`--trained <file>` and `--neural <file>`. LLM kinds in Node use the provider
client directly (D7), not the browser bridge.

### D6. Puzzles are a ratchet, not an exam, in `npm test`

- Extracted puzzles are JSON (`tests/ai/puzzles/*.json`: setup, prefix, seat,
  accepted or forbidden prefixes, category, severity, description).
- Fixture puzzles are TS builders (`tests/ai/puzzles/fixtures/*.ts`).
- The runner lives in `src/ai/puzzles/` (pure TS) and is used by the tests
  and the CLI.
- `npm test` compares local kinds against a recorded baseline
  (`tests/ai/puzzles/baseline.json`: the ids each kind passes). A newly
  failing previously-passing puzzle is red. An improvement updates the
  baseline deliberately.
- Stale puzzles are counted, never red.

*Alternative:* require every puzzle to pass. This was rejected because the
current bots fail many puzzles, and that is exactly what is being measured.

### D7. One provider client, two front doors

`scripts/llm/client.ts` is server-side Node with no DOM. It speaks the OpenAI
chat-completions protocol to the configured base URL.

- **Front doors:**
  - the Vite middleware `/__vtes_llm/*`: loopback-only, `apply: "serve"`,
    keeping the security rules of the Ollama bridge;
  - direct calls from CLIs.

  Browser-side agents get a `transport` function that posts to the
  middleware. Node-side agents get one that calls the client.
- **Configuration** comes from `.env.local`: `VTES_LLM_BASE_URL`,
  `VTES_LLM_MODEL` (the default model), `VTES_LLM_API_KEY`, `VTES_LLM_RPM`,
  `VTES_LLM_TIMEOUT_MS`. **There is no `VITE_` prefix, so Vite never
  exposes these to the client bundle.** `.env.local` is added to
  `.gitignore`.
- **A model per role.** Every request names its role, `strategist` or
  `playbook`. `VTES_LLM_MODEL_STRATEGIST` and `VTES_LLM_MODEL_PLAYBOOK` are
  optional, and a role without one uses `VTES_LLM_MODEL`. Settings may
  override the model name per role only, validated against the existing
  model-name regex. The intended split is a strong, slow model for playbooks
  (drafted once per deck) and a model balancing quality and latency for the
  strategist (1–3 calls per round per bot).
- **Structured output.** The client sends `response_format` with a JSON
  schema. If the provider rejects that parameter with HTTP 400, the client
  remembers this per `(baseURL, model)` and falls back to a "JSON only"
  instruction plus local validation and retry. Reasoning output
  (`reasoning_content`, `<think>…</think>`) is stripped before parsing.
- **Pacing.** A client-side token bucket per `(baseURL, model)` runs at
  `VTES_LLM_RPM` (default 30, under the free NVIDIA tier's ~40 per model),
  so two role models get two independent budgets. A 429 is honoured via
  `Retry-After`, inside the timeout.
- The existing Ollama bot stays on its current bridge in this change, gaining
  only the safety wrapper. Ollama `/v1` is reachable through the new client
  as just another base URL.

*Alternative:* a dedicated NVIDIA client. This was rejected because the same
code then covers OpenRouter, Groq, LM Studio and Ollama, and model names
churn.

*Alternative:* a separate provider and key per role (for example the
playbook model through a paid API). Deferred: one key is simpler for the
owner to set up, and per-role providers can be added later without changing
the roles.

### D8. Intent is one TS definition with two outputs

- `src/ai/intent.ts` defines the intent shape once.
- That one definition produces the JSON schema sent to the LLM and a
  hand-written validator. No schema library is added (no new runtime
  dependency).
- References are resolved against the seat's view at the moment of use, not
  only at adoption, because minions die mid-round ("a target offered is not
  a target delivered").

### D9. The tactician is the heuristic plus a priced overlay

`IntentTactician` wraps a `HeuristicAgent` and adds intent terms to
`HeuristicAgent.score`. The terms vary across options, so they can change an
argmax, unlike the measured dead terms in `richer-options-design.md` §8.

| Intent field | Effect on the score |
| --- | --- |
| posture | overlay of an existing playstyle: build/defend → `turtle`, pressure → `bruiser`, race → stronger bruiser |
| `reserve` | −50 on `takeAction` by that minion; a soft prohibition, below safety (−1000) and above any weight |
| actors | + bonus when the minion takes its preferred action kind |
| avoid / hold | penalty on `playCard` of that name, lifted when the safety layer flags an own oust or burn as imminent |
| `blockPolicy` | relation-dependent block bonus and minimum bleed |
| influence target | bonus on `transferToVampire` for that crypt card |
| politics | sign overlay on votes affecting the opposed seat |

With no intent, the overlay is zero and the RNG stream is shared, so
decisions are identical. Control: **0.000 on bench**.

*Alternative:* let the LLM pick options directly. This was rejected because
it means hundreds of calls per game, no plan continuity, and no cheap
measurement. It is exactly what the current Ollama bot does.

### D10. The "changes nothing" gate reuses SearchAgent's simulation

- For each non-pass option: clone the masked state, apply the option, run
  until the current action or combat resolves with every seat passing, and
  take a **material fingerprint**: pools, VP, minions with blood, lock,
  torpor and burned state, cards in play, the action's success, counters.
- Compare it with the pass branch, ignoring the played card's own move to
  the ash heap and its cost.
- If every option matches pass, then out of turn the bot passes with no
  strategist or LLM call. In its own action, the tactician scores such a
  card below pass, unless the playbook marks cycling it.
- A card that enters play (equipment, retainer, location) always counts as a
  change.
- Measured with bench against a control before it becomes the default.

### D11. The strategist is `decideAsync` plus a cheap synchronous path

`StrategistAgent.decideAsync`:

1. If this is the first own-turn decision, or a trigger is set, build the
   planning request.
2. Await the strategist role's model through the provider client, bounded
   by the per-round cap and timeout.
3. Validate the intent, adopt it, log its reason.
4. Delegate to `IntentTactician`.

`decide` (sync) delegates to the tactician with the current intent, so the
synchronous batch runner still works.

- **Triggers** come from comparing successive views: own minion burned or
  torpid, ousted set changed, pool below threshold, a new referendum by
  another seat.
- **The public-event summary is built from view diffs, not from the engine
  log.** The log narrates hidden draws, as `logs/*.log` shows.
- **Planning input:** view, own `deckList`, playbook, visible card texts
  (`loadCatalog`), the summary, the previous table read (D13) and, when the
  setting is on, suspected precon lists (D14).
- **The adopted intent JSON** goes into the log as a comment line, so a run
  can be re-analysed without the LLM.
- **Prefetch** (planning during the predator's turn) is a later option and
  off by default. The owner accepts thinking time.

### D12. Playbooks

`src/ai/playbook.ts` holds the shape and validator. Generation goes through
the D7 client with the playbook role's model and a larger context: the full
deck list and card texts.

The key is a deterministic content hash: sorted crypt ids plus library names
with counts.

| Deck kind | Storage |
| --- | --- |
| Bundled precon | `config/playbooks/<set>--<name>.json`, written by a dev-server endpoint only on the owner's save, committed after review |
| Saved deck | browser local storage, under the hash |

An outdated playbook is one whose hash differs from its deck's. The UI offers
keep, edit or regenerate, and regenerating over an edited playbook needs
confirmation. The playbook's default posture supersedes `deckPlaystyle` when
present.

### D13. The table read is the strategist's game memory

The three layers, from slowest to fastest:

```
 PLAYBOOK   per deck    made before any game   "how this deck plays"
 TABLE READ per game    first plan, then each  "who is who at THIS table,
                        plan                    and my plan for this game"
 INTENT     per round   each plan              "what I do this round"
```

- `src/ai/table-read.ts` holds the shape (per-opponent archetype, threat,
  revealed key cards, note; own game plan) and its validator, built the same
  way as the intent (D8): one definition, one JSON schema, one validator.
- **One request, two outputs.** The planning answer schema is
  `{ intent, tableRead }`, so the memory costs no extra LLM call.
- The previous table read is part of every planning input. The input's
  public-event summary (built from view diffs, D11) carries what is new since
  then: reveals, plays, ash heaps.
- The table read is per game and not stored in saves. After a load, the next
  plan starts fresh from the public state, which a person reloading the game
  could also see. It is logged as a comment line, like the intent.

*Alternative:* a separate "table read" LLM call on every reveal. Rejected:
more calls for information that matters only at the next plan.

### D14. Precon recognition is a public-information matcher

- Setting `botsRecognisePrecons`, **off by default**. Turning it on extends
  the owner's 2026-09-06 information ruling with *product knowledge*: what a
  seasoned player knows about the published V5 precons.
- The matcher sees, per opponent seat, only public card names: face-up
  minions, cards in play, and the ash heap.
- It compares them with every bundled precon list (the same source as
  `preconDeck()` in `src/ui/deckimport.ts`, moved behind a pure function the
  AI can import) and respects copy counts.
- It requires **exactly one** fitting precon and a minimum number of distinct
  revealed cards. The threshold is a constant tuned in tests.
- A contradicting public card drops the suspicion for the rest of the game.
- The real `deckList` is never an input. `redactFor` already strips it, and
  the matcher takes the redacted state only, so the boundary holds by
  construction. The boundary test (task 7.6) adds a positive control that
  leaks a real list.

*Alternative:* give bots the opponents' real lists in local play, because the
owner knows the bots' decks anyway. Rejected: it breaks the ruling and lets
bots "read" a custom deck no human could.

### D15. Auto-draft before the first turn

At game start, before the first turn, every strategist seat whose deck has
no playbook gets a draft (D12) with the playbook role's model, stored as
`reviewed: false` and listed in a notice. A failure or timeout starts the
game without a playbook for that seat. An outdated playbook is used as is,
with a notice, and never redrafted automatically, because the owner's edits
outrank a fresh draft.

### D16. Post-game playbook review

- The input is a seat-perspective game transcript built from the dev-server
  log (D3 parser plus replay). At each of that seat's decisions it records
  `redactFor(state, seat)`-derived facts, its own cards, and the public
  events, plus the final outcome.
- The output is a list of amendments: `{ field, change, reason }`, validated
  against the playbook shape. Card names outside the deck are dropped.
- The UI lists the amendments with accept and reject per item. Accepted
  amendments set `reviewed: true` and count as owner edits.
- Triggered on request after a game with a strategist seat, not
  automatically. It runs once per game, at the owner's choice, with the
  playbook role's model.

*Alternative:* apply amendments automatically. Rejected: one game is a tiny
sample, and an unattended learner can drift. The owner's approval is the
regulariser.

## Risks / Trade-offs

- **[LLM quality unknown]** → Stage 1 is a gate: if no configured model beats
  the heuristic on puzzles in at least the table and cards categories, stop
  before stage 3 and report to the owner. Stages 0a, 0b and 2 still stand on
  their own.
- **[Free-tier terms and limits]** NVIDIA's free tier is rate-limited
  (~40 RPM) and described as evaluation use → it is configurable per
  provider, any OpenAI-compatible endpoint works, the token bucket stays
  under the limit, and the owner reviews the provider's terms.
- **[Privacy]** A cloud provider receives the bot seat's view including its
  hand → opt-in only, documented in `docs/ollama-bots.md`, never other
  seats' hidden cards (boundary test with a positive control).
- **[Slow, noisy LLM measurement]** → puzzles are the primary fast signal,
  benches with LLM kinds run overnight, and logged intents allow
  re-analysis.
- **[Detector false positives]** → every detector has positive and negative
  controls, `suspicious` is separate from `blunder`, and the owner reviews
  samples before a detector counts towards the exam.
- **[Puzzles rot as card verification changes the engine]** → stale status,
  never red. The baseline ratchet is updated deliberately.
- **[Inert cards make bots look dumb]** → separate "possible card defect"
  list for `weryfikacja-zasad-i-kart`.
- **[The safety filter changes heuristic behaviour]** → D1 bench control at
  0.000.
- **[The changes-nothing gate misjudges delayed value]** → permanents always
  count as a change, cycling is allowed via the playbook, and bench
  measurement comes before the default.
- **[The owner is new to terminals]** → `.env.local` setup is documented
  step by step, and the settings screen shows "provider configured: yes/no"
  and runs the connection test.
- **[A precon suspicion is wrong]**, for example a modified precon → the
  suspicion needs a unique fit and is dropped at the first contradicting
  card. A human makes the same mistake, which fits "like people".
- **[The table read drifts or hallucinates]** → it is rebuilt from public
  facts at every plan, invalid fields are dropped, and references are checked
  against the view (D8).
- **[Auto-draft delays the game start]** → it happens once per deck, the
  timeout falls back to no playbook, and precons are drafted in advance
  (task 6.8).
- **[Post-game amendments overfit one game]** → each amendment carries a
  reason and needs the owner's approval, and nothing applies automatically.

## Migration Plan

- No save or log format break: one new optional header line, read as
  `unknown` when absent.
- Tuned profiles with an inverted safety sign are clamped on load.
- The Ollama bot keeps its bridge and settings, gaining only the safety
  wrapper.
- New bot kinds are opt-in. The only default-behaviour change is the safety
  layer, which removes self-harm and nothing else.
- Precon recognition ships off, and the table read is not stored in saves,
  so neither changes an existing save.
- `docs/ollama-bots.md` "no cloud request" sentence → opt-in rule (owner
  decision on record in this change).
- Rollback: unselect the strategist. Removing `.env.local` disables every
  cloud path.

## Open Questions

- Default re-plan thresholds (the pool level) and the per-round planning cap.
  Tune after stage 3's first runs.
- Default token-bucket RPM per provider. It depends on the limit the owner's
  account actually shows.
- Which model wins each role. Starting candidates: Kimi K3.1 Pro for the
  playbook role; Nemotron 3.5 Super VL and Kimi K3.1 Pro for the strategist
  role. Free API access to Kimi K3.1 Pro through NVIDIA is reported but
  unconfirmed. The probe decides per role, and the owner confirms.
- Whether to enable planning prefetch during the predator's turn (built
  later, if at all).
- The minimum number of distinct revealed cards before a precon can be
  suspected. Set from test games, without changing the matcher.
