# Proposal

## Why

None of the bot kinds in the game plays well enough. The owner wants bots that
play **like people, at a "second league" level**: not professional, but with a
deck plan, sound defence, sensible pool management, no self-harming blunders,
and votes cast in their own interest. Bots run **locally only** (the owner's
machine through `Play VTES.bat`), so a slower, thinking bot is acceptable.

What was measured on this tree before writing this proposal:

- **Blunders the owner saw have causes in the code.** Diablerising your own
  vampire is legal (Fifth Edition rulebook, "Diablerise a Vampire in Torpor":
  undirected when both share a controller), so this is a decision defect. The
  heuristic forbids it and the neural agent filters it, but `OllamaAgent`
  has **no guard** for own-vampire diablerie, for voting FOR a blood hunt on
  its own vampire, or for voting FOR a referendum that ousts its own seat.
  The heuristic tuner can mutate `voteBurnMyMinion` from −20 to **+10**, so a
  "trained" profile can vote to burn its own vampire. The same safety rule
  lives in two copies and is missing from the third.
- **Weight-tweaking is exhausted** (`docs/richer-options-design.md` §8): a
  per-option argmax cannot express a plan, such as keeping a vampire unlocked
  to block next turn.
- **One-ply search loses 1.08 VP** because of its hand-written value function
  (`docs/ai-v2-design.md` §5–§6).
- **The neural policy cannot learn the game as built.** Its 96 features carry
  no card identity. Its PPO advantage is the raw end-of-game reward with the
  critic unused, contrary to its own docstring. The sampling temperature is
  annealed inside the update, so the ratio is skewed against the stored log
  probabilities.
- **The local LLM bot is a small model, with thinking off, and has no plan.**
  It remembers its last ten choices, but nothing carries a plan from one
  decision to the next. Its memory is also shared by every seat, because the
  bot factory never passes the seat.
- Compute is not the bottleneck: a full 5-seat game runs at **1.9 games/s on
  one thread** (`npm run bench -- --deals 10 --seats 5 --precon Hecata`).

The owner cannot judge bot strategy while playing, because bot hands are
hidden. Only occasional obvious blunders are visible. Quality therefore has to
be measured **synthetically**, and from the full replay that the dev server
already writes to `logs/`.

## What Changes

The work is staged. Each stage is measurable on its own, and the first two
need no LLM at all.

- **Stage 0a — one shared safety layer for every bot.**
  - One filter for hard self-harm rules: own-vampire diablerie, voting FOR
    burning your own minion, and self-oust, whether by a cost of any shape or
    by voting FOR a referendum that ousts your own seat.
  - It is applied by the heuristic, the neural agent, the Ollama/LLM agents
    and the future strategist, as a decorator that keeps the wrapped bot's
    identity (playstyle, telemetry, async behaviour).
  - The heuristic tuner can no longer flip the sign of safety-carrying
    weights.
  - Bots are reset when the game is rewound, restarted or loaded, so no bot
    keeps memory of an abandoned future.
- **Stage 0b — a synthetic bot school.**
  - *Blunder detectors*: "never" rules judged only on what the bot knew at
    the time, run over mass bot-vs-bot games. The output is a blunder rate
    per 100 seat-games **per bot kind**, which is the baseline before any new
    bot exists.
  - *Post-game report*: the detectors run over a game log the owner already
    has in `logs/`. The log header gains each bot seat's kind, and a log never
    mixes two games.
  - *Position puzzles*: hand-built fixture positions plus candidate positions
    extracted from detector hits, run against any agent. A held-out exam set
    is never used for tuning.
- **Stage 1 — an LLM provider bridge.** One local dev-server bridge to any
  OpenAI-compatible endpoint (NVIDIA NIM, OpenRouter, Groq, Ollama `/v1`,
  LM Studio), with a separately configurable model per LLM role
  (strategist, playbook) falling back to one default model, and ordered
  backup models for when a model refuses or hangs. The API key is
  read server-side from `.env.local` and never reaches the browser, a save,
  a log, git or another host. **The strategist role targets a large cloud model**. The
  candidates, in trial order, are Nemotron 3 Ultra, Nemotron 3.5 Super VL,
  Kimi K3.1 Pro, GLM-5.3 Flash and Inkling 2 Small. The owner judges local Ollama models
  too small to be the strategist.
- **Stage 1 — a model trial in the AI Training Lab** (owner's idea,
  2026-12-13). Before anything is built on a model, it plays: 100 random
  tables with Balanced bots in every seat, then the same tables again with
  each listed model in one of those seats, making every choice itself. The trial removes models that
  fail, stall, blunder or clearly lose. It does not depend on puzzles, which
  stay as extra evidence where the owner can confirm them.
  **BREAKING (owner decision):** `docs/ollama-bots.md` currently promises that
  the application sends no request to a cloud LLM. This change makes cloud
  providers an explicit, opt-in choice.
- **Stage 2 — turn intent and a tactician that reads it.**
  - A small, schema-checked **intent** JSON for one round: posture, pressure
    target, which minions act, which stay unlocked as reserve, block policy,
    influence target and pool floor, cards to hold or avoid, politics stance,
    and a one-line reason. Every field has a defined effect, weight and
    precedence.
  - The heuristic tactician applies the intent as weight modifiers and soft
    prohibitions. The safety layer always wins over the intent.
  - A **"does this change anything" gate**, a separate switch, compares each
    option with passing one ply ahead, so the bot can pass cheaply and avoid
    playing cards that achieve nothing.
- **Stage 3 — an LLM strategist and deck playbooks.**
  - A new bot kind, *strategist*, uses `decideAsync`. It calls the LLM once
    per round plus on triggers (oust, losing a minion, a pool drop, a
    referendum by another seat), and hands the hundreds of micro-decisions to
    the tactician.
  - **The tactician can consult the strategist** at any decision whose
    outcome matters and where the tactician is unsure, such as committing a
    minion to an action versus keeping it back to block. The strategist picks
    among the tactician's best candidates. Consultations have their own cap
    per round.
  - **A computed table outlook** goes into every planning and consultation
    request: who can block whom, the chance that an opponent holds stealth or
    intercept, our own intercept and wake cards, and whether a block could
    burn or send the acting minion to torpor. The model weighs these numbers
    instead of guessing them, for example that one unlocked vampire can deter
    several of the predator's actions.
  - A **deck playbook** (archetype, crypt priority, key cards and combos,
    cards to hold, threats) is generated once per deck by the LLM, stored as
    JSON and editable by the owner. Both the strategist and the tactician read
    it, and the tactician needs nothing more than the playbook and the intent.
    When a strategist seat sits down with a deck that has no playbook, a draft
    is made before the first turn.
  - A **table read**, the strategist's memory of this game, is updated at
    every plan from information public at the table. It holds notes on each
    opponent (archetype, threat, key cards, what has been spent) and its own
    plan for the game.
  - **Open decklists, a table rule** (new, opt-in in the lobby and
    remembered): every seat, human and bot alike, sees every deck's list
    (composition only, never hand, library order or face-down crypt), as at
    a tournament with public decklists. With the rule on, the strategist gets
    all lists in full. **Owner decision (2026-12-07):** in this first phase
    open decklists replace precon recognition. Inferring an opponent's deck
    from public cards is left for a later change.
  - **Playbook review after a game:** on request, the model reads the game
    from its own seat's perspective and proposes playbook amendments, which
    the owner accepts or rejects one by one.
  - The reason line of every plan and consultation goes into the game log.
  - **The game panel shows what a bot is doing, and a failing engine can be
    replaced** (owner, 2026-12-14). The panel says that a bot is thinking,
    waiting for the provider, or asking again after a failed try. After three
    failed tries the player chooses: try again, another engine from a
    configured list (a model at its own endpoint), or Balanced. This works
    for the strategist and for the tactician, whose engine may also be a
    model. Sonnet and Haiku join the list through the owner's own Claude Code
    login, opt-in and on the owner's machine only.
  - **No request fixes the temperature at 0** (owner, 2026-12-14). At 0 Muse
    Ember repeated one endless answer in 5 of 5 tries. A little randomness is
    accepted, and the reasoning effort is not lowered.

Not in this change: a planner with a learned value network as an offline
strategist (stage 4), PPO repairs, LLM-as-judge, imitation or distillation,
and inferring opponents' decks when lists are hidden. The intent seam is
designed so that stage 4 plugs in later as another strategist.

## Capabilities

### New Capabilities

- `bot-safety-guards`: hard self-harm rules shared by every bot agent, the
  transparent safety decorator, bot reset on rewinds, and sign constraints on
  tunable safety weights.
- `bot-blunder-detection`: blunder detectors judged on the deciding seat's
  knowledge, their severities, the mass bot-kind report, log integrity, and
  the post-game report from a game log.
- `bot-position-puzzles`: the puzzle format and matching rules,
  fixture-built and candidate puzzles, the held-out exam set, a runner for
  any agent, and stale-puzzle handling.
- `bot-model-trial`: validating LLM models by played games, on the same
  tables as a Balanced reference, from the AI Training Lab or a command.
- `llm-provider-bridge`: a local-only bridge to OpenAI-compatible endpoints,
  server-side key handling, provider and per-role model settings, backup
  models, timeouts and fallback.
- `bot-turn-intent`: the intent schema, its validation, how the tactician
  applies each field under the safety layer, and the "does this change
  anything" gate.
- `llm-strategist`: when the strategist plans, when the tactician consults
  it, what it may see (including the computed table outlook), what it
  returns, logging of its reasons, and fallback.
- `bot-engine-panel`: what the game panel shows while a model decides, and
  how a player replaces a failing engine for a seat's strategist or tactician.
- `bot-table-read`: the strategist's per-game memory built from information
  public at the table.
- `open-decklists`: the opt-in table rule that makes every deck's list
  public to every seat.
- `deck-playbook`: the playbook format, its identity and storage, its LLM
  generation (on request and before a game when missing), owner editing,
  post-game review with owner-approved amendments, and how bots use it.

### Modified Capabilities

None. `openspec/specs/` holds no capability yet.

## Impact

- **AI code (`src/ai/`):**
  - `heuristic.ts`, `ml-agent.ts`, `ollama-agent.ts` and `trainer.ts` are
    modified to use the shared safety layer and to bound the tuner.
    `ollama-agent.ts` keys its memory by the real seat and clears it on reset.
  - New modules: the safety layer, the detectors, puzzles, intent, the
    strategist, the table outlook, the table read and the playbook.
- **Engine (`src/engine/`), information projection only:**
  - `redactFor` keeps every seat's deck list when the open-decklists rule is
    on. No game mechanic changes.
  - `Agent.decideAsync` gains an optional masked-state parameter, and agents
    gain an optional `reset()`.
- **Dev server:** `scripts/ollama-bridge.ts` grows into a general LLM bridge
  in `vite.config.ts`, which loads `.env.local` with `loadEnv`. A guarded
  endpoint saves precon playbooks. `.env.local` is added to `.gitignore`.
- **UI (`src/ui/`):**
  - `transport.ts`: the masked state goes to `decideAsync` too, an explicit
    async flag replaces the `"requests" in agent` check, and agents are reset
    on undo, restart and load;
  - a new bot kind in `botagent.ts` and the settings;
  - the open-decklists switch in the lobby and a decklist panel at the table;
  - the game log header lists bot kinds once bots are seated, and a loaded
    game starts a new log;
  - a model-trial panel in the AI Training Lab, built on the existing bot
    comparison;
  - a playbook view and editor, with a post-game review screen that accepts
    or rejects amendments one by one.
- **Scripts and npm commands:** a blunder report (mass games or one log),
  a puzzle runner, a model trial, and an LLM model probe.
- **Tests:** `tests/ai/` gains safety, detector, puzzle, intent, outlook and
  strategist tests. The LLM tests use a stubbed provider, so `npm test` never
  touches the network. `tests/ai/information-boundary.test.ts` gains the
  open-decklists case, both on and off, with positive controls.
- **Docs:**
  - `docs/ollama-bots.md` replaces its "no cloud request" promise with the
    opt-in rule.
  - `docs/ai-improvements-roadmap-2026-09-18.md` points at this change.
  - `CLAUDE.md`: the status and AI queue entry are updated in place, and the
    owner decision "the AI sees only `redactFor`" gains the open-decklists
    table rule.
- **Dependencies:** none added. The bridge uses Node's `fetch`.
- **Interaction with `weryfikacja-zasad-i-kart`:** a bot cannot execute a plan
  with a card the engine leaves inert. Detector hits on "card did nothing" are
  reported separately as possible card defects for that change.
