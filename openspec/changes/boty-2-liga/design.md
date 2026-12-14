# Design

## Context

See `proposal.md` (Why) for the motivation and the measurements. The current
state that shapes the approach:

- **Agent seam.** `Agent.decide(dp, options, view, masked?)` is synchronous.
  `decideAsync?(dp, options, view, signal)` already exists, but it gets **no
  masked state** (`src/engine/agent.ts:632`). The transport passes `redactFor`
  on the sync path only (`src/ui/transport.ts:822`), and `bot-comparison.ts`
  passes it on neither path. Bots are built in `src/ui/botagent.ts`
  (`botAgentFor`). Precons already map to a playstyle there
  (`deckPlaystyle`).
- **The transport reads bot internals.** It goes async for a single option
  only when `"requests" in agent` (`transport.ts:782`), reads `.fallbacks` and
  `.lastError` (`transport.ts:797`), and saves `.playstyle` via
  `playstyleOf`. `bot-comparison.ts` tests `instanceof OllamaAgent`.
- **Bots outlive rewinds.** `undo`, `undoToActionStart`, `restart` and `load`
  replace the engine and keep the same agent objects (`transport.ts:631`,
  646, 654, 683). `OllamaAgent` keeps a module-level memory keyed by a seat
  that `botAgentFor` never passes, so every Ollama seat writes under
  `"unknown"` (`ollama-agent.ts:38`, 246).
- **Safety rules are duplicated:**
  - the heuristic scores own-vampire diablerie at `selfOustGuard` (−1000),
    prices blood-hunt votes on its own minion negatively, and prices a
    referendum that ousts its own seat (`src/ai/heuristic.ts`);
  - `MlAgent` re-implements part of this as an `allowed[]` filter;
  - `OllamaAgent` only filters influence and hopeless blocks.

  The tuner (`src/ai/trainer.ts`) mutates `voteBurnMyMinion` within
  [−50, +10]. `scripts/simulate.mts`, `trainer.ts` and `scripts/aibench.mts`
  construct `HeuristicAgent` directly, not through `botAgentFor`.
- **Simulation is available.** `SearchAgent` clones the masked state, applies
  a move and runs to the end of the action at about 0.84 ms per option, with
  a 100% success rate (`docs/ai-v2-design.md` §3).
- **Card roles exist.** Options carry a coarse effect summary
  (`PlayEffectTag`: bleed, stealth, intercept, wake, combat, damage,
  prevent, …), mapped from card primitives in `src/cards/effects/summary.ts`.
- **Full replays already exist.** The dev server writes a full replay of
  every played game to `logs/*.log`: a `SETUP` JSON line plus one `>` option
  id per decision (`docs/game-log-design.md`), and an undo writes
  `~~ rewound to decision N ~~`. The header is written in the `GameLog`
  constructor, before bots are seated, and records no bot kind. Loading a
  file at the table (`loop.ts:1239`) reuses the same log. Every engine event
  is kept in `state.eventLog`, and `redactFor` keeps a masked copy of it.
- **The existing LLM path is the Ollama-only bridge.** `scripts/ollama-bridge.ts`
  is Vite middleware, hard-wired to `127.0.0.1:11434`, and guarded: loopback
  address, same-origin localhost `Origin`, POST, JSON, 512 KB body. The dev
  server listens on `0.0.0.0` with `allowedHosts: true`. Card texts come from
  `loadCatalog()`.
- **Batch running.** `src/ai/batch.ts` (`runGame(seed, state, …)`, `runBatch`)
  is synchronous, receives a built state rather than a setup, and has no
  per-decision observer. `npm run bench` gives paired, rotated matches with a
  95% margin (`src/ai/bench.ts`, `docs/ai-bench-design.md`).
- **Bundled decks.** `reg.precons` holds 42 entries: 32 published precons
  (Fifth Edition and New Blood) and 10 tournament winners, whose names hold
  `/`, `:` and emoji.
- **Speed and size.** A full 5-seat game runs at 1.9 games/s on one thread. A
  published precon averages 33 distinct cards, about 5,900 characters of card
  text (about 1,500 tokens).
- **Constraints:**
  - no new runtime dependency (only `peerjs`);
  - no game-mechanic change, and cards are never special-cased. The engine
    changes only in its information projection (the open-decklists rule in
    `redactFor`) and the `Agent` interface (an optional masked state on
    `decideAsync`, an optional `reset`);
  - the information boundary is `redactFor`;
  - every implementation group bumps `PLATFORM_VERSION`.

## Goals / Non-Goals

**Goals:**

- Close the blunders the owner sees with one shared safety layer (stage 0a).
- Measure bot quality synthetically: detectors, a post-game report and
  puzzles. This gives a baseline per existing bot kind before any new bot
  exists (stage 0b).
- Find out cheaply whether an LLM is worth building on, using a trial of
  played games on matched tables (stage 1, D7b). **This is a go/no-go gate for
  stage 3.**
- Give bots a plan at three levels: deck knowledge (playbook), a memory of
  this game (table read) and a plan for this round (intent + tactician)
  (stages 2–3), with the strategist on call for hard decisions.
- Keep every stage measurable against a control.

**The "second league" exam (acceptance yardstick for stage 3):**

1. Zero `blunder`-severity detector hits per 100 seat-games for the
   strategist. The report also gives the 95% upper bound (about 3/N for zero
   hits in N seat-games).
2. A pass rate on the held-out exam puzzles above the heuristic's in every
   category. This applies only if the owner has confirmed an exam set;
   otherwise it is recorded as not applied, and 1, 3 and 4 decide.
3. A VP margin against Balanced on paired, rotated 5-seat matches that is
   positive and larger than its own 95% margin, reported per archetype over
   at least three.
4. The owner's judgement from playing.

The thresholds for 3, and for 2 when it applies, are set by the owner after the stage-0b baseline
exists. Setting them earlier would be guessing.

**Non-Goals:**

- No game-mechanic or rules change. Card defects found by detectors go to
  `weryfikacja-zasad-i-kart`.
- Stage 4 (a planner with a learned value network as an offline strategist),
  PPO repairs, imitation or distillation, and LLM-as-judge are later changes.
  The intent seam is built so stage 4 plugs in as one more strategist.
- No bot on the published static site. LLM kinds are dev-server only.
- No inference of opponents' decks when lists are hidden (precon
  recognition). The owner chose open decklists for this first phase.
- No determinization of opponents' hands. The outlook gives chances, not
  sampled hands.

## Decisions

### D1. Safety is a transparent decorator, not a per-agent rule

The layer is a pure `guardedOptions(dp, options, view)` plus a `SafeAgent`
wrapper around any `Agent`. The wrapper:

1. removes guarded options before calling the inner agent, whenever an
   unguarded one exists;
2. checks the returned id;
3. replaces a guarded answer with the best unguarded option by the heuristic
   score, and queues a notice.

**It is transparent.** It forwards the inner agent's `playstyle`,
`requests`, `fallbacks`, `lastError` and `maxPromptTokens` through getters,
defines `decideAsync` only when the inner agent has one, and forwards the
explicit flag `asyncAlways` (D1b). Callers read telemetry from the wrapper
exactly as from the bot, so `bot-comparison.ts` drops `instanceof OllamaAgent`
for a telemetry read. Queued notices are drained by the transport into the
existing `GameLog.note()`.

**Self-oust** uses one helper, `poolCostOf(option)`, that knows every
pool-cost shape `LegalOption` carries (the task enumerates them from
`src/engine/options.ts`, one test per shape), plus a FOR vote on a referendum
whose declared per-seat effect takes the own pool to zero, read the way
`HeuristicAgent.oustWeight` reads it.

`botAgentFor` and every CLI, bench, batch, AI Lab and comparison factory wrap
their agents. `MlAgent`'s private filter and the heuristic's special cases
delegate to the shared predicate, so there is one place to read. The direct
`HeuristicAgent` constructions in `simulate.mts`, `trainer.ts` and
`aibench.mts` are covered because the heuristic itself routes through the
predicate.

*Alternative:* add the missing guards to `OllamaAgent`. This was rejected
because it is the third copy of one question, and the next bot kind would
miss them again (CLAUDE.md, "funnel through one helper").

*Control:* `bench` with `SafeAgent(Heuristic)` against `Heuristic` must show
0.000. The heuristic never picks a guarded option, but removing options could
in principle shift its tie-break stream, and this control proves it does not.

### D1b. The agent seam: masked state everywhere, explicit async, reset

- `decideAsync(dp, options, view, signal, masked?)`: the optional fifth
  parameter keeps old agents compiling. The transport and
  `bot-comparison.ts` pass `redactFor(state, seat)` on every path.
- `asyncAlways?: boolean` replaces the `"requests" in agent` test: an agent
  that wants `decideAsync` even for one option says so. Ollama and the
  strategist set it.
- `reset?(): void`. The transport calls it on every engine replacement
  (`undo`, `undoToActionStart`, `restart`, `load`). The strategist clears its
  intent, table read, counters and event cursor. `OllamaAgent` clears its
  memory. An answer arriving after a reset is discarded: the agent checks
  `signal.aborted` before adopting anything.
- `OllamaAgent` memory is keyed by the real seat (`botAgentFor` passes it)
  and starts empty in each game.

### D2. Tuner bounds keep the sign

A `SAFETY_SIGNS` table (`voteBurnMyMinion < 0`, plus any future safety-carrying
weight) is enforced in `randomWeights`, in `mutate`, and when a tuned profile
is loaded from settings.

*Alternative:* remove the weight from `TRAINABLE_WEIGHT_KEYS`. This was
rejected because tuning its magnitude is legitimate. Only the sign is a rule.

### D3. Detectors are observers over decisions

- A detector is a pure function. It receives a `DecisionRecord`: the
  decision, the options, the chosen id, the seat's view and masked state
  before the choice, the command index and the `eventLog` index at that
  moment. The observer context carries the game setup, so every hit is
  reproducible: `runGame` gains a context argument with the setup, and
  `runBatch` passes it.
- `card-without-effect` is judged **at decision time** on the masked state,
  with the D10 simulation: the play versus passing, same fingerprint. A hit
  needs matching outcomes, a resolved card and no response by another seat.
  This also keeps the "judged on what the seat knew" rule.
- **Possible card defects** use an event classification over the card's
  whole life: from the play to `CardResolved` and, when the card started an
  action, on to that action's `ActionResolved`. Cost payment, the card's move
  to the ash heap and the replacement draw are bookkeeping. A draw inside the
  card's own resolution is an effect. An unknown event type counts as an
  effect, which errs towards fewer false positives.
- "Another seat responded" means that between the play and its resolution
  some other seat chose a non-pass option.
- `runGame` gains an optional `observer`, and an async twin `runGameAsync`
  drives agents with `decideAsync` for LLM kinds in Node.
- The post-game report parses a log file (`SETUP`, the `>` lines and the
  rewind markers: at `~~ rewound to decision N ~~` the command list is cut to
  N), replays it, and feeds the same observer.
- Rates are per 100 seat-games and per 1,000 decisions. Fallback decisions
  after a provider failure are counted in their own column.

| Detector | Severity | Fires when (judged on the masked state) |
| --- | --- | --- |
| `vote-burns-own-minion` | blunder | votes FOR a referendum whose declared effect burns an own minion, while against or abstain is offered |
| `diablerie-own-vampire` | blunder | diablerie of an own vampire while another option is offered |
| `self-oust` | blunder | an option taking own pool to 0 (any cost shape, or a FOR vote on an ousting referendum) while another option is offered |
| `card-without-effect` | blunder | as above |
| `diablerie-likely-burns-diablerist` | suspicious | diablerie of another seat's vampire when the public votes against the bot can pass a blood hunt |
| `permanent-never-used` | suspicious | a permanent whose use was offered several times and never taken while it was in play |
| `pool-to-brink` | suspicious | an option leaving own pool at or below a threshold when an option leaving more was offered and the predator has ready minions |
| `hunt-at-full-blood` | suspicious | a hunt by a vampire already at capacity |
| `bleed-not-prey` | suspicious | a bleed aimed at a seat other than the prey |
| `hopeless-block` | suspicious | a block whose visible combat outcome is the blocker's torpor or burn, against an action of small visible cost |

*Why judge on the masked state:* this is the same object the bot had, so a
detector cannot call something a blunder because of a card the bot could not
see.

### D4. One game per log, with the bot kinds in the header

- A new header line `bots      <seat>=<kind>[:<detail>], …` (for example
  `strategist:kimi-k3.1-pro`). The header is written at the first
  `observe`, not in the constructor, with the seat kinds handed over by the
  transport once bots are seated. The parser treats a missing line as
  `unknown`, so older logs keep working.
- Loading a different game at the table (`history.load` with a different
  setup) starts a new `GameLog` with its own file and header.
- Tests: game B loaded after game A, an undo after `GAME OVER`, and a new
  branch after a rewind.

### D5. Profiles and playbooks cross into workers and Node as data

Trained weights and the neural model live in browser local storage. The AI
Training Lab gains "download profile JSON". The CLIs take
`--trained <file>` and `--neural <file>`. LLM kinds in Node use the provider
client directly (D7), not the browser bridge. Playbooks follow the same rule
as `trainedBotWeights` in `ComparisonConfig`: the factory receives them as
data, and `src/ai/` never reads storage. Precon playbooks are files the CLIs
read directly.

### D6. Puzzles are a ratchet, not an exam, in `npm test`

- Puzzles are JSON (setup, prefix, seat, accepted and forbidden prefixes,
  category, severity, description) or TS fixture builders
  (`tests/ai/puzzles/fixtures/*.ts`).
- **Folders:** `tests/ai/puzzles/` (reviewed, counted), `candidates/`
  (extracted from hits, not counted until promoted) and `exam/` (held out,
  never used while tuning).
- **Matching:** a forbidden match fails first; then, if accepted prefixes
  exist, the choice must match one; otherwise it passes.
- **Stale:** the replay diverges, the seat differs, or none of the puzzle's
  accepted prefixes (or, for a forbidden-only puzzle, none of its forbidden
  prefixes) is on offer.
- The runner lives in `src/ai/puzzles/` (pure TS) and is used by the tests
  and the CLI.
- `npm test` compares local kinds against a recorded baseline
  (`tests/ai/puzzles/baseline.json`: the ids each kind passes). A newly
  failing previously-passing puzzle is red. An improvement updates the
  baseline deliberately. Stale puzzles are counted, never red.

*Alternative:* require every puzzle to pass. This was rejected because the
current bots fail many puzzles, and that is exactly what is being measured.

### D7. One provider client, two front doors

`scripts/llm/client.ts` is server-side Node with no DOM. It speaks the OpenAI
chat-completions protocol to the configured base URL.

- **Front doors:**
  - the Vite middleware `/__vtes_llm/*`, `apply: "serve"`;
  - direct calls from CLIs.

  Browser-side agents get a `transport` function that posts to the
  middleware. Node-side agents get one that calls the client.
- **One guard for every local endpoint.** The Ollama bridge's checks
  (loopback address, `Origin` a localhost page matching `Host`, method, JSON,
  body limit) move into one helper, used by the Ollama bridge, the LLM
  bridge and the playbook save endpoint (D12). This matters because the dev
  server listens on every interface.
- **Configuration** comes from `.env.local`: `VTES_LLM_BASE_URL`,
  `VTES_LLM_MODEL` (the default model), `VTES_LLM_API_KEY`, `VTES_LLM_RPM`,
  `VTES_LLM_RPM_TOTAL` (optional, per base URL), `VTES_LLM_TIMEOUT_MS`, and
  for cut-off answers `VTES_LLM_TRY_TIMEOUT_MS`, `VTES_LLM_MAX_TOKENS`,
  `VTES_LLM_PROVIDER_ORDER` and `VTES_LLM_CUT_DIR`.
  **There is no `VITE_` prefix, so Vite never exposes these to the client
  bundle.** Vite does not put `.env.local` into `process.env` while the
  config runs, so `vite.config.ts` calls `loadEnv(mode, cwd, "")` and hands
  the values to the plugin. The CLIs read the same file through one small
  reader, `scripts/llm/env.ts`. `.env.local` is added to `.gitignore`.
- **The key stays with its host.** The base URL must be http or https.
  Requests use `redirect: "error"`, so a redirect can never carry the key to
  another host. Answers above a size cap are rejected.
- **A model per role.** Every request names its role, `strategist` or
  `playbook`. `VTES_LLM_MODEL_STRATEGIST` and `VTES_LLM_MODEL_PLAYBOOK` are
  optional, and a role without one uses `VTES_LLM_MODEL`. Settings may
  override the model name per role only, validated against the existing
  model-name regex. Both roles target large cloud models. The owner judges
  local Ollama models too small for the strategist, so the model trial (D7b)
  runs on cloud candidates, in this order: Nemotron 3 Ultra, Nemotron 3.5
  Super VL, Kimi K3.1 Pro, GLM-5.3 Flash and Inkling 2 Small.
- **Why these candidates (checked 2026-12-13).** All five answered on the
  owner's free NVIDIA key. Both Nemotrons were first dropped for their low
  Artificial Analysis index, then restored by the owner after a live test: ten
  independent multiple-choice VTES situations per model, with the needed rules
  in the prompt and one provable answer each.

  | Model | Index | Correct | Mean answer | Failed requests |
  | --- | --- | --- | --- | --- |
  | Nemotron 3 Ultra | 12 | 10/10 | 35 s | 0 of 10 |
  | Nemotron 3.5 Super VL | 14 | 10/10 | 38 s | 0 of 10 |
  | Kimi K3.1 Pro | 47 | 10/10 | 53 s | 13 of 23 (404, 503) |
  | MiniMax M3.1 Flash | 29 | 10/10 | 72 s | 0 of 10 |
  | GLM-5.3 Flash | 28 | 10/10 | 158 s | 0 of 10 |
  | Inkling 2 Small | 31 | 10/10 | 227 s | 12 of 22 (290 s limit) |

  The test hit its ceiling, so it ranks speed and reliability, not playing
  strength: every situation stated its goal and hid nothing. The trial order
  follows it. It is one sample from one morning; GLM averaged 39 s on
  shorter prompts the night before. Both Nemotrons carry the open OpenMDW 1.1
  licence. MiniMax M3.1 Flash is licensed for research and development only,
  so it stays a reserve. Mistral Large 4 (26) is shut down
  at NVIDIA on 2026-12-15.
- **Backup models.** `VTES_LLM_FALLBACK_MODELS` is an optional ordered list
  at the same provider. When a role's model still fails after its retries
  (refused, overloaded, timed out, withdrawn, or no valid answer), the client
  asks the next one. The whole chain shares one deadline, with part of it
  kept for the backups, and a failed model is skipped for a cooldown so that
  later requests do not wait for it again. A rejected key stops the chain,
  because every model shares the key. Each answer names the model that gave
  it, and the log shows it. Trials and probes switch backups off, so a score
  always belongs to one model.
- **Structured output.** The client sends `response_format` with a JSON
  schema. If the provider rejects that parameter with HTTP 400, the client
  remembers this per `(baseURL, model)` and falls back to a "JSON only"
  instruction plus local validation and retry. Reasoning output
  (`reasoning_content`, `<think>…</think>`) is stripped before parsing.
- **Cut-off answers are asked again.** Muse Ember 1.1 now and then reasons
  without end and names no move. One such move was recorded on 2026-12-14:
  its summaries reach "pass" after a few steps and then turn to text that has
  nothing to do with the game. At temperature 0 it ran to the token limit in
  5 of 5 tries. At another temperature (5 tries), a lower reasoning effort (5)
  or without the JSON format (1) every try answered "pass" in 9-61 s. So an
  answer cut at the token limit, or at `VTES_LLM_TRY_TIMEOUT_MS`, is asked
  again at most three times inside the deadline, at the same reasoning effort
  but with no temperature in the request. On OpenRouter the second repeat
  starts from the next company in `VTES_LLM_PROVIDER_ORDER`.
  With `VTES_LLM_CUT_DIR` set the client asks for a stream, because an
  unstreamed answer has sent nothing when it is cut, and keeps the cut ones.
- **Pacing.** A client-side token bucket per `(baseURL, model)` runs at
  `VTES_LLM_RPM` (default 30, under the free NVIDIA tier's ~40 per model), and
  an optional bucket per base URL runs at `VTES_LLM_RPM_TOTAL` for providers
  that limit the whole key. A 429 is honoured via `Retry-After`, inside the
  timeout.
- The existing Ollama bot stays on its current bridge in this change, gaining
  the safety wrapper and the shared guard. Ollama `/v1` is reachable through
  the new client as just another base URL.

*Alternative:* a dedicated NVIDIA client. This was rejected because the same
code then covers OpenRouter, Groq, LM Studio and Ollama, and model names
churn.

- **The temperature is left to the provider** (owner, 2026-12-14). The
  measurement above is why. The first try of a request still sends 0 until
  task 4.10b, so that the trial games already played stay comparable.
- **Engines.** An engine is a name, a base URL, a model, an optional key and
  an optional "paid" mark: `VTES_LLM_ENGINES=muse,nemotron`, then
  `VTES_LLM_ENGINE_MUSE_BASE_URL`, `…_MODEL`, `…_API_KEY` and `…_PAID` for
  each. The variables above stay as the engine `default`, so today's
  `.env.local` keeps working. A request carries the engine's name and never
  its address; the server side looks the rest up. Pacing, cooldowns and the
  schema downgrade are already keyed by base URL and model. This replaces the
  earlier decision to have one provider and key for everything: a replacement
  engine is of little use at the provider that has just failed.
- **Claude through the owner's login** (owner, 2026-12-14). The server side
  starts the installed `claude -p` with the question on its input, no tools
  and an empty working folder, as the trial of 2026-12-13 did with a test
  script. It is a second kind of engine beside the HTTP one, switched on with
  `VTES_LLM_CLAUDE=sonnet,haiku`, absent by default.
  - *Terms.* Anthropic's page on Claude Code (read 2026-12-14) lets a person
    sign in to the unmodified program with their own subscription, forbids
    routing other people's requests through it, and tells developers of
    products to use API keys. It does not settle a private program on one's
    own machine. So the engine stays local, opt-in, and out of games with
    players on other machines.
  - *Limit.* Sonnet deciding everything for one seat used 20-40% of the
    5-hour window of a Pro plan per game, so it suits the strategist role, not
    four tacticians. The engine list says so.

### D7b. Models are validated by played games, not by puzzles

The owner doubts that enough puzzles can be written and confirmed, so the
first validation is a trial of whole games (owner's idea, 2026-12-13).

- **Same tables.** A deal is a seed that fixes five random published precons,
  the seating and the shuffles. The reference run puts Balanced in all five
  seats. Each model then replays every deal from the same candidate seat,
  with Balanced in the other four. The candidate seat rotates over the deals,
  so 100 deals use every seat 20 times. Games start from turn one with full
  decks, not from the lab's mid-game snapshots. After the first different
  choice the games diverge; the match is in the starting conditions.
- **Built on what exists.** `src/ui/bot-comparison.ts` already plays matched
  pairs from one seed, in a worker, and refuses to score a fallback game. It
  grows from two bots to a reference plus a list of models, with all-Balanced
  opponents as a setting. The panel sits beside "Bot comparison" in the AI
  Training Lab, and `npm run bots:trial` runs the same core.
- **What the model decides: everything** (owner, 2026-12-13). Every decision
  of its seat with more than one legal option goes to the model: influence,
  masters, actions, action modifiers and reactions, blocks, all combat
  choices, votes and discards. Only a forced choice sends no request. The
  safety layer stays on and its interventions are counted. The existing
  Ollama agent's shortcut for ordinary influence is switched off here.
- **Two different bots.** In this trial the model is asked about each
  decision on its own, with no plan between them (the *direct* bot). The
  strategist of stage 3 is a different bot: the model plans a round, and the
  tactician carries the plan out. Task 9.3 plays both on the same tables, so
  the better one is chosen by results.
- **Cost.** Measured over 20 full five-seat Balanced games (Fifth Edition
  precons): a seat has 72 real choices per game on average (middle 80%: 52 to
  94). So 100 games are about 7,200 requests per model. At 30 requests per
  minute that is at least 4 hours per model, and longer when the model thinks
  slowly. Several games therefore run at once, within the request limits. A
  daily cap, which some users report at NVIDIA, would stretch this to weeks;
  the pilot game and the first 10 games show it early.
- **What is scored.** Per model: games completed, request failures, latency,
  `blunder` and `suspicious` hits (D3), how often the safety layer had to
  replace the model's choice, wins, and the mean paired VP difference with
  its 95% margin.
- **What 100 games can say.** The default is 100 deals (owner, 2026-12-13).
  After the first 10 the trial checks reliability only, and stops a model
  that cannot finish its games or fails too often. Playing strength is judged
  on all the deals. VP is noisy, so even 100 may not separate two close
  models. A model is **eliminated** when it cannot
  finish its games, when its failure rate is above the limit, when it makes
  clearly more `blunder` hits than the reference (the whole 95% margin of the
  paired difference is above zero), or when its whole VP margin lies below
  zero. The others are **kept**. The report never calls a kept model
  better unless its margin clears zero; the owner can add deals for the
  finalists.
- **Long runs.** Finished games are stored as they end, so a trial survives
  a rate limit, a reload or a cancel, and resumes at the next missing game.
  A game with a failed request is set aside and replayed on resume, never
  scored. Before a run the panel shows the estimated requests and time from
  one pilot game (measured requests, mean answer time, games at once, and
  the requests-per-minute limit; the longer of the two bounds is shown).
- **Resume by replay.** The trial's transport records the option id of
  every answer, and the store keeps them for a game that did not finish
  (failed, cancelled, or running, saved every few answers). A resume plays
  the game again from its seed: the stored ids are returned without a request
  (their usage stands from the first run), and the first missing choice is
  the first request. If a stored id is not among the options offered, the
  stored part is dropped and the game restarts. Answers are exact only
  because the engine is deterministic from the seed.
- **Patient requests and a trial's own limits.** A request of a trial carries
  its own deadline (`timeoutMs`, default 600 s, a setting of the command and
  of the panel; play keeps `VTES_LLM_TIMEOUT_MS`) and `patient: true`: an
  overloaded provider, a server error, a 404 and a dropped connection are
  retried with a backoff capped at 30 s until the deadline, and the retries
  are counted. The answer budget is `DEFAULT_MAX_TOKENS = 24000`, since
  reasoning models spend much of it before the answer. A game over 400
  of the model's choices is stopped, counted as not finished by the model
  and not scored. Results never depend on the number of games at once: after
  an early stop, games from deal 11 on of the stopped model are discarded.
- **One pacing for all parallel games.** Games of a model run 4 at a time
  (settable), all through one provider client, so pacing per model and per
  key holds across them; in the browser the bridge does the pacing. The
  trial core takes its storage and its transport as parameters, so the lab
  (browser storage, in a worker) and the command (an atomically written JSON
  file in `trials/`, which is git-ignored) play the same tables from the
  same code.

*Alternative:* puzzles as the gate. Kept only as extra evidence: they are
fast, but they depend on answers the owner can confirm.
*Alternative:* four copies of the model at one table. Rejected: it costs four
times the requests, and the model would mostly play against itself.

### D8. Intent is one TS definition with two outputs

- `src/ai/intent.ts` defines the intent shape once.
- That one definition produces the JSON schema sent to the LLM and a
  hand-written validator. No schema library is added (no new runtime
  dependency).
- Validation resolves conflicts inside one intent: an actor also in reserve
  is reserve only, and a card both held and avoided is avoided only.
- References are resolved against the seat's view at the moment of use, not
  only at adoption, because minions die mid-round ("a target offered is not
  a target delivered").

### D9. The tactician is the heuristic plus a priced overlay

`IntentTactician` wraps a `HeuristicAgent` and adds intent terms to
`HeuristicAgent.score`. The terms vary across options, so they can change an
argmax, unlike the measured dead terms in `richer-options-design.md` §8.
Starting magnitudes are below. Task 5.7 tunes them on fixture positions and a bench,
but the precedence order is fixed.

| Precedence | Intent field | Term | Ignored when |
| --- | --- | --- | --- |
| 1 | (safety) | guarded options removed (D1) | never |
| 2 | `reserve` | −50 on `takeAction` by that minion | it is the only unguarded option left |
| 2 | `avoid` | −50 on `playCard` of that name | the safety layer flags the own oust or an own burn as imminent |
| 3 | `poolFloor` | −30 on an influence transfer leaving pool below the floor | no other influence option and the transfer is the only way forward |
| 4 | `hold` | −8 on `playCard` of that name | the play ousts the prey or saves an own minion |
| 4 | actors | +6 when the minion takes its preferred action kind, +2 for any action by it | the minion is in reserve (resolved at validation) |
| 4 | `pressureTarget` | +4 on options whose target seat is the pressure target | no option names a target seat |
| 4 | `influenceTarget` | +5 on `transferToVampire` for that crypt card | the floor (3) blocks it |
| 4 | `blockPolicy` | +5 on blocks of allowed seats, −5 on blocks of excluded seats, and no bonus for a bleed below `minBleed` | the block is the only way to stop an own oust |
| 4 | politics | +3 on a vote helping a supported seat, −3 on a vote helping an opposed seat | the vote is guarded |
| — | posture | overlay of an existing playstyle: build/defend → `turtle`, pressure → `bruiser`, race → `bruiser` with the bleed weights ×1.5 | — |

With no intent and the gate off (D10), the overlay is zero and the RNG stream
is shared, so decisions are identical. Control: **0.000 on bench**.

*Alternative:* let the LLM pick options directly. This was rejected because
it means hundreds of calls per game, no plan continuity, and no cheap
measurement. It is exactly what the current Ollama bot does. The
consultation (D18) is the narrow exception: the LLM picks among at most five
candidates the tactician has already scored.

### D10. The "changes nothing" gate reuses SearchAgent's simulation

- For each non-pass option: clone the masked state, apply the option, run
  until the current action or combat resolves with every seat passing, and
  take a **material fingerprint**:
  - pools and VP;
  - minions with blood, lock, torpor and burned state;
  - cards in play and counters;
  - the action's success;
  - every seat's zone sizes (hand, library, ash heap, crypt, uncontrolled
    region);
  - lasting effects held in state, such as effects until the end of the turn.
- Compare it with the pass branch, ignoring the played card's own move to
  the ash heap, its cost and the draw that replaces it.
- If every option matches pass, then out of turn the bot passes with no
  strategist or LLM call. In its own action, the tactician scores such a
  card below pass, unless the playbook marks cycling it.
- A card that enters play (equipment, retainer, location) always counts as a
  change.
- **A separate switch.** The gate has its own on/off setting. The
  empty-intent control runs with it off. The gate is benched on its own
  against the control before it becomes the default.
- `card-without-effect` (D3) uses the same comparison, so the bot and the
  judge agree on what "nothing" means.

### D11. The strategist is `decideAsync` plus a cheap synchronous path

`StrategistAgent` sets `asyncAlways`, so it is asked asynchronously even when
the first decision of its turn has one option. `decideAsync`:

1. If this is the first own-turn decision, or a trigger is set, build the
   planning request.
2. Await the strategist role's model through the provider client, bounded
   by the per-round cap and timeout.
3. Check `signal.aborted`, validate the intent, adopt it, log its reason.
4. Delegate to `IntentTactician`, which may consult (D18).

`decide` (sync) delegates to the tactician with the current intent, so the
synchronous batch runner still works.

- **Triggers and the public-event summary come from the masked event log.**
  The agent keeps the event index of its last plan and reads
  `masked.eventLog` from there: own minion burned or torpid, an oust, a
  referendum called by another seat, plus the pool threshold from the view.
  An event that began and ended between two decisions is still seen. The
  summary is narrated against the masked state, so hidden cards stay face
  down, and it carries no card instance ids. This replaces "view diffs".
  The narrated `logs/*.log` file is never read, because it names hidden
  draws.
- **Planning input:** view, own `deckList`, every seat's `deckList` when open
  decklists are on (D14), the playbook, card texts for every listed or
  visible card with each text sent once, the summary, the previous table read
  (D13) and the outlook (D17). Five full precons cost about 7,500 tokens of
  text before duplicates are removed: fine for the cloud models, too much for
  a small local model.
- **Only the strategist reads lists.** The tactician reads the intent and the
  playbook. It never needs a deck list.
- **The adopted intent JSON** goes into the log as a comment line, so a run
  can be re-analysed without the LLM.
- **Prefetch** (planning during the predator's turn) is a later option and
  off by default. The owner accepts thinking time.

### D12. Playbooks

`src/ai/playbook.ts` holds the shape and validator. Generation goes through
the D7 client with the playbook role's model and a larger context: the full
deck list and card texts.

**Identity and freshness are two things.** A playbook is stored under its
deck identity and carries `madeFor`, a deterministic content hash (sorted
crypt ids plus library names with counts). When the deck's hash differs from
`madeFor`, the playbook is outdated but still found.

| Deck kind | Identity | Storage |
| --- | --- | --- |
| Bundled precon | set + name | `config/playbooks/<slug>-<hash8>.json`, where the slug is `[a-z0-9-]` from set and name and `hash8` comes from set + name, so odd characters never reach the file system |
| Saved deck | its library name (unique; a rename carries the playbook) | browser local storage |

- **Saves** gain an optional `botPlaybooks: { seat: identity }`. On load a
  strategist seat gets that playbook. When the field is absent, the playbook
  is found by the content hash of the seat's resolved list.
- **The save endpoint** (dev server only) uses the shared guard (D7),
  accepts only a precon in the server's own precon list, writes only inside
  `config/playbooks/`, and writes atomically (temporary file, then rename).
- The UI offers keep, edit or regenerate for an outdated playbook, and
  regenerating over an edited playbook needs confirmation. The playbook's
  default posture supersedes `deckPlaystyle` when present.

### D13. The table read is the strategist's game memory

The three layers, from slowest to fastest:

```
 PLAYBOOK   per deck    made before any game   "how this deck plays"
 TABLE READ per game    first plan, then each  "who is who at THIS table,
                        plan                    and my plan for this game"
 INTENT     per round   each plan              "what I do this round"
```

- `src/ai/table-read.ts` holds the shape (per opponent: archetype, threat,
  key cards, what is already spent, note; plus its own game plan) and its
  validator, built the same way as the intent (D8).
- With open decklists, the archetype and key cards come from the lists, and
  the read records what the lists cannot say: what has been played and spent,
  who is attacking whom, pool trends and the plan. A key card not in the
  seat's list (rule on), or never seen in public (rule off), is dropped.
- **One request, two outputs.** The planning answer schema is
  `{ intent, tableRead }`, so the memory costs no extra LLM call.
- The previous table read is part of every planning and consultation input.
  The public-event summary (D11) carries what is new since then.
- The table read is per game and not stored in saves. A reset (D1b) discards
  it, and the next plan starts fresh from the public state, which a person
  reloading the game could also see. It is logged as a comment line, like the
  intent.

*Alternative:* a separate "table read" LLM call on every reveal. Rejected:
more calls for information that matters only at the next plan.

### D14. Open decklists are a table rule in the information projection

- `GameSetup.openDecklists?: boolean`, opt-in like `randomSeating` in
  `src/ui/decks.ts`, so every existing save and snapshot replays unchanged.
  `buildGame` copies it into the game state.
- `redactFor` keeps every seat's `deckList` when the rule is on. Hands,
  library order and the face-down crypt are masked exactly as before. Because
  bots, the human UI, network peers, detectors and puzzles all read
  `redactFor`, the rule has one implementation and the same answer for
  humans and bots.
- The lobby has a switch, remembered in settings. The table shows a decklist
  panel per seat when the rule is on.
- The owner decision "the AI sees only `redactFor(state, seat)`" stays true.
  `CLAUDE.md` records the table rule beside it (owner, 2026-12-07).
- **This replaces precon recognition** in this change. A matcher over public
  cards was designed earlier, and is left for a later change about games with
  hidden lists. Tournament decks, New Blood half-decks and the match
  threshold are then that change's questions.

*Alternative:* hand the lists to the strategist through a side channel.
Rejected: it would give bots information the human lacks, and it would
bypass the one boundary every reader shares.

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
  automatically, once per strategist seat. Two seats on the same deck give
  two reviews, and their amendments are accepted or rejected one by one
  against the one playbook.

*Alternative:* apply amendments automatically. Rejected: one game is a tiny
sample, and an unattended learner can drift. The owner's approval is the
regulariser.

### D17. The table outlook is computed, not guessed

`src/ai/outlook.ts` is pure TS over the masked state. It turns the question
"do I act, or keep a vampire back to block?" into numbers the model weighs:

- **Card roles** come from the effect summary tags (stealth, intercept, wake,
  bleed, combat, damage, prevent) per card name. A card with no summary is
  listed by name as "unclassified", so the model can read its text.
- **Chances in an opponent's hand.** Let N be the seat's hand size plus
  library size (both public). Let K be the copies of a role in its list
  minus the copies already seen (played, in play, ash heap, removed). Let h
  be the hand size. The chance of at least one is
  `1 − C(N−K, h) / C(N, h)`. With lists hidden (rule off), it is "unknown".
- **Own side**, exact: intercept and wake cards in hand, and the counts left
  in the library.
- **Reach.** For each opponent's ready minion, which of our ready minions
  could block it, from visible intercept against visible stealth, with the
  hand chances beside it.
- **Punish.** For each such pairing, whether a block likely ends with the
  actor in torpor or burned: our strength, damage and combat cards in hand
  against the actor's blood, capacity and its expected combat cards
  (yes/maybe/no).
- **Deterrence line.** For the predator: "minion X unlocked can block and
  likely punish K of your predator's N ready minions".

Fixture tests pin each figure. The outlook is part of the boundary test.

### D18. The tactician consults the strategist on hard decisions

- **When.** The tactician consults when the decision is consequential and it
  is unsure:
  - consequential means: a `takeAction` decision of the minion phase (act,
    which minion, or end and keep minions back), a block, a vote, or a play
    costing pool or a minion;
  - unsure means: the intent does not settle it (no actor, reserve or policy
    covers it), or its two best candidates are within a margin.
  
  The D10 gate runs first, and a passed decision is never consulted. It
  works in and out of the bot's own turn.
- **Request.** The same seat-safe input as a plan (D11, D17), the decision,
  at most five candidates after safety (option id, the tactician's score, a
  one-line summary from the label and effect tags), and the tactician's own
  pick.
- **Answer.** `{ choice: <candidate id> | "tactician", intentUpdate?, reason }`.
  An id outside the candidates is ignored, and the tactician's pick is
  played. `intentUpdate` is validated like an intent and replaces the
  matching fields for the rest of the round. The reason goes to the log.
- **Limits.** A per-round consultation cap, separate from the planning cap.
  On failure the tactician's pick is played, with a notice.

*Alternative:* consult on every turn-start decision. Rejected: the
turn-start plan already decides actors and reserve, so a consultation is for
what the plan did not settle or what changed since.

### D19. The game panel shows the engine's state and offers another one

Today the panel says only "<seat> is deciding…" (`src/ui/render.ts`), and a
failed request plays Balanced for that decision with a notice. Measured on
2026-12-14 with a model on every seat: half the answers came within 16 s, one
in ten took over 68 s, the longest good one 227 s. A player must be able to
tell waiting from failure.

- **Status.** The client reports state changes (slot wait, sent, busy
  provider, failed try with its code and number) through a callback. The
  bridge already writes a space every few seconds while a model thinks, which
  JSON ignores, so it can send those changes as lines before the answer. The
  text of each state is ours; no provider text, option, card or reasoning
  goes into it, because the kind of choice alone can betray a hand.
- **Who counts the tries.** The client still repeats a request on its own,
  and tells the table when the third try has failed. The offer then replaces
  the fallback. A busy provider is waited for; a minute of refusals counts as
  one try, so three quick refusals do not raise the offer.
- **The offer** belongs to `LocalTransport`, which holds the pending
  decision. The same decision is asked again of the engine chosen. The choice
  applies to one seat or to every bot seat on the same engine, so that four
  bots on a dead endpoint mean one question, not four.
- **Two layers.** A seat keeps `{ strategist, tactician }`, each an engine
  name or `balanced`. A model as tactician is the direct bot of task 4.6 with
  the intent added to its request. It costs far more: about 155 requests a
  seat per game, measured over ten games, against a few per round for a
  strategist.
- **Saves and logs.** The engine names go into the save and each change into
  the log as a comment line. Keys and addresses go into neither.
- **Unattended games** have no table to ask, so they keep the fallback or set
  the game aside (D7b).

*Alternative:* change the engine without asking. Rejected: the owner wants
the choice, and a paid engine must never start by itself.

## Risks / Trade-offs

- **[A model on every seat is slow]** → the panel shows progress, Balanced is
  the default tactician, and the strategist asks a few times per round.

- **[LLM quality unknown]** → Stage 1 is a gate: if the model trial
  eliminates every candidate, stop before stage 3 and report to the owner. Stages 0a, 0b and 2 still stand on
  their own.
- **[A trial is long and still noisy]** → unreliable models stop after 10
  games, games run in parallel and resume, every result carries its margin,
  and deals can be added (D7b).
- **[The stage-1 trial measures per-decision play, not planning]** → it is a
  cheap filter on general VTES competence. The strategist itself is measured
  in the exam (9.1–9.3).
- **[Free-tier terms and limits]** NVIDIA's trial terms allow testing and
  evaluation only, not production use, and users report refusals and hangs
  beyond the ~40 RPM limit → fine for the trial, while regular play may need
  a paid endpoint. It is configurable per provider, any OpenAI-compatible
  endpoint works, the buckets stay under the limits, and backup models cover
  refusals.
- **[Privacy]** A cloud provider receives the bot seat's view including its
  hand, and the deck lists when open decklists are on → opt-in only,
  documented in `docs/ollama-bots.md`, never other seats' hidden cards
  (boundary test with a positive control). Player names are sent as they are:
  they are nicknames at a local table with one human (owner, 2026-12-13).
- **[Prompt size]** All lists plus texts cost about 7,500 tokens per plan →
  texts are sent once each, and a per-deck brief cached by content hash is
  the fallback if latency or cost bites.
- **[Consultations slow the game]** → own cap per round, the gate first, and
  only consequential, unsure decisions. The owner accepts thinking time.
- **[The outlook misclassifies a card]** → unclassified cards are listed by
  name with their text, and fixture tests pin every figure.
- **[Slow, noisy LLM measurement]** → detector hits give many signals per
  game where VP gives one, trials and benches with LLM kinds run overnight, and logged intents allow
  re-analysis.
- **[Detector false positives]** → every detector has positive and negative
  controls, `suspicious` is separate from `blunder`, and the owner reviews
  samples before a detector counts towards the exam.
- **[Puzzles rot as card verification changes the engine]** → stale status,
  never red. The baseline ratchet is updated deliberately.
- **[Overfitting to the puzzles]** → the exam set is held out, and the exam
  also needs a bench margin from whole games.
- **[Inert cards make bots look dumb]** → separate "possible card defect"
  list for `weryfikacja-zasad-i-kart`.
- **[The safety filter changes heuristic behaviour]** → D1 bench control at
  0.000.
- **[The changes-nothing gate misjudges delayed value]** → permanents always
  count as a change, zone sizes and lasting effects are in the fingerprint,
  cycling is allowed via the playbook, and the gate is benched on its own.
- **[The owner is new to terminals]** → `.env.local` setup is documented
  step by step, and the settings screen shows "provider configured: yes/no"
  and runs the connection test.
- **[The table read drifts or hallucinates]** → it is rebuilt from public
  facts at every plan, invalid fields are dropped, key cards are checked
  against the lists, and references are checked against the view (D8).
- **[Auto-draft delays the game start]** → it happens once per deck, the
  timeout falls back to no playbook, and precons are drafted in advance
  (task 6.9).
- **[Post-game amendments overfit one game]** → each amendment carries a
  reason and needs the owner's approval, and nothing applies automatically.

## Migration Plan

- No save or log format break: `openDecklists` and `botPlaybooks` are
  optional and absent in old saves, and the new header line is read as
  `unknown` when absent.
- Tuned profiles with an inverted safety sign are clamped on load.
- The Ollama bot keeps its bridge and settings, gaining the safety wrapper,
  the shared guard, a per-seat memory and a reset.
- New bot kinds and the open-decklists rule are opt-in. The only
  default-behaviour changes are the safety layer, which removes self-harm and
  nothing else, and bots being reset on rewinds.
- The table read is not stored in saves, so it changes no existing save.
- `docs/ollama-bots.md` "no cloud request" sentence → opt-in rule (owner
  decision on record in this change).
- Rollback: unselect the strategist, switch open decklists off. Removing
  `.env.local` disables every cloud path.

## Open Questions

- Default re-plan thresholds (the pool level), the per-round planning cap,
  the consultation cap and the "unsure" margin. Tune after stage 3's first
  runs.
- Default token-bucket RPM per model and per key. It depends on the limits
  the owner's account actually shows.
- Which cloud model wins each role. Candidates: Kimi K3.1 Pro for the
  playbook role; Nemotron 3 Ultra, Nemotron 3.5 Super VL, Kimi K3.1 Pro,
  GLM-5.3 Flash and Inkling 2 Small for the strategist role. All five have
  answered test questions on the owner's key (D7), but none has played a
  game. The model trial decides the strategist, the drafts decide the
  playbook model, and the owner confirms both.
- The trial's failure-rate limit. Set it after the first pilot games.
- Whether to enable planning prefetch during the predator's turn (built
  later, if at all).
