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
  has **no guard** for own-vampire diablerie or for voting FOR a blood hunt on
  its own vampire. The heuristic tuner can mutate `voteBurnMyMinion` from −20
  to **+10**, so a "trained" profile can vote to burn its own vampire. The
  same safety rule lives in two copies and is missing from the third.
- **Weight-tweaking is exhausted** (`docs/richer-options-design.md` §8): a
  per-option argmax cannot express a plan, such as keeping a vampire unlocked to
  block next turn.
- **One-ply search loses 1.08 VP** because of its hand-written value function
  (`docs/ai-v2-design.md` §5–§6).
- **The neural policy cannot learn the game as built.** Its 96 features carry
  no card identity. Its PPO advantage is the raw end-of-game reward with the
  critic unused, contrary to its own docstring. The sampling temperature is
  annealed inside the update, so the ratio is skewed against the stored log
  probabilities.
- **The local LLM bot is a small model, with thinking off, and stateless per
  decision**, so it has no plan that carries from one decision to the next.
- Compute is not the bottleneck: a full 5-seat game runs at **1.9 games/s on
  one thread** (`npm run bench -- --deals 10 --seats 5 --precon Hecata`).

The owner cannot judge bot strategy while playing, because bot hands are
hidden. Only occasional obvious blunders are visible. Quality therefore has to
be measured **synthetically**, and from the full replay that the dev server
already writes to `logs/`.

## What Changes

The work is staged. Each stage is measurable on its own, and the first two
need no LLM at all.

- **Stage 0a — one shared safety layer for every bot.** One filter for hard
  self-harm rules: own-vampire diablerie, voting FOR burning your own minion,
  self-oust. It is applied by the heuristic, the neural agent, the Ollama/LLM
  agents and the future strategist. The heuristic tuner can no longer flip
  the sign of safety-carrying weights.
- **Stage 0b — a synthetic bot school.**
  - *Blunder detectors*: "never" rules judged only on what the bot knew at
    the time, run over mass bot-vs-bot games. The output is a blunder rate
    per 100 games **per bot kind**, which is the baseline before any new bot
    exists.
  - *Post-game report*: the detectors run over a game log the owner already
    has in `logs/`. The log header gains each bot seat's kind.
  - *Position puzzles*: hand-built fixture positions plus positions extracted
    automatically from detector hits, run against any agent.
- **Stage 1 — an LLM provider bridge.** One local dev-server bridge to any
  OpenAI-compatible endpoint (NVIDIA NIM, OpenRouter, Groq, Ollama `/v1`,
  LM Studio), with a separately configurable model per LLM role
  (strategist, playbook) falling back to one default model. The API key is
  read server-side from `.env.local` and never reaches the browser, a save,
  a log or git. A CLI compares candidate models for each role (the
  strategist on the puzzles) before anything else is built on them.
  **BREAKING (owner decision):** `docs/ollama-bots.md` currently promises that
  the application sends no request to a cloud LLM. This change makes cloud
  providers an explicit, opt-in choice.
- **Stage 2 — turn intent and a tactician that reads it.**
  - A small, schema-checked **intent** JSON for one round: posture, pressure
    target, which minions act, which stay unlocked as reserve, block policy,
    influence target, cards to hold or avoid, politics stance, and a one-line
    reason.
  - The heuristic tactician applies the intent as weight modifiers and soft
    prohibitions. The safety layer always wins over the intent.
  - A **"does this change anything" gate** compares each option with
    passing one ply ahead, so the bot can pass cheaply and avoid playing cards
    that achieve nothing.
- **Stage 3 — an LLM strategist and deck playbooks.**
  - A new bot kind, *strategist*, uses `decideAsync`. It calls the LLM once
    per round plus on triggers (oust, losing a minion, a pool drop, a
    referendum by another seat), and hands the hundreds of micro-decisions to
    the tactician.
  - A **deck playbook** (archetype, crypt priority, key cards and combos,
    cards to hold, threats) is generated once per deck by the LLM, stored as
    JSON and editable by the owner. Both strategist and tactician read it.
    When a strategist seat sits down with a deck that has no playbook, a
    draft is made before the first turn.
  - A **table read**, the strategist's memory of this game, is updated at
    every plan from public information only. It holds notes on each opponent
    (inferred archetype, threat, revealed key cards) and its own plan for the
    game.
  - **Precon recognition** is an opt-in setting, off by default. When an
    opponent's public cards fit exactly one published precon, the strategist
    gets that list as a labelled guess, never the opponent's real list.
    **Owner decision:** this extends the 2026-09-06 information ruling with
    product knowledge.
  - **Playbook review after a game:** on request, the model reads the game
    from its own seat's perspective and proposes playbook amendments, which
    the owner accepts or rejects one by one.
  - The reason line goes into the game log.

Not in this change: a planner with a learned value network as an offline
strategist (stage 4), PPO repairs, LLM-as-judge, and imitation or distillation.
The intent seam is designed so that stage 4 plugs in later as another
strategist.

## Capabilities

### New Capabilities

- `bot-safety-guards`: hard self-harm rules shared by every bot agent, and
  sign constraints on tunable safety weights.
- `bot-blunder-detection`: blunder detectors judged on the deciding seat's
  knowledge, the mass bot-kind report, and the post-game report from a game
  log.
- `bot-position-puzzles`: the puzzle format, fixture-built and
  detector-extracted puzzles, a runner for any agent, and stale-puzzle
  handling.
- `llm-provider-bridge`: a local-only bridge to OpenAI-compatible endpoints,
  server-side key handling, provider and per-role model settings, timeouts
  and fallback.
- `bot-turn-intent`: the intent schema, its validation, how the tactician
  applies it under the safety layer, and the "does this change anything"
  gate.
- `llm-strategist`: when the strategist plans, what it may see, what it
  returns (intent and table read), logging of its reason, and fallback.
- `bot-table-read`: the strategist's per-game memory built from public
  information, and opt-in precon recognition.
- `deck-playbook`: the playbook format, its LLM generation (on request and
  before a game when missing), owner editing, storage, post-game review with
  owner-approved amendments, and how bots use it.

### Modified Capabilities

None. `openspec/specs/` holds no capability yet.

## Impact

- **AI code (`src/ai/`):**
  - `heuristic.ts`, `ml-agent.ts`, `ollama-agent.ts` and `trainer.ts` are
    modified to use the shared safety layer and to bound the tuner.
  - New modules: the safety layer, the detectors, puzzles, intent, the
    strategist, the table read (with the precon matcher) and the playbook.
- **Dev server:** `scripts/ollama-bridge.ts` grows into a general LLM bridge
  in `vite.config.ts`. `.env.local` is added to `.gitignore`.
- **UI (`src/ui/`):**
  - a new bot kind in `botagent.ts` and the settings, plus a "bots recognise
    precons" setting;
  - bot-kind lines in the game log header;
  - a playbook view and editor, with a post-game review screen that accepts
    or rejects amendments one by one.
- **Scripts and npm commands:** a blunder report (mass games or one log),
  a puzzle runner, and an LLM model probe.
- **Tests:** `tests/ai/` gains safety, detector, puzzle, intent and
  strategist tests. The LLM tests use a stubbed provider, so `npm test` never
  touches the network. `tests/ai/information-boundary.test.ts` stays
  unchanged and green.
- **Docs:**
  - `docs/ollama-bots.md` replaces its "no cloud request" promise with the
    opt-in rule.
  - `docs/ai-improvements-roadmap-2026-09-18.md` points at this change.
  - The `CLAUDE.md` status and AI queue entry are updated in place.
- **Dependencies:** none added. The bridge uses Node's `fetch`.
- **Interaction with `weryfikacja-zasad-i-kart`:** a bot cannot execute a plan
  with a card the engine leaves inert. Detector hits on "card did nothing" are
  reported separately as possible card defects for that change.
