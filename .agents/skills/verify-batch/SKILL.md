---
name: verify-batch
description: Run ONE batch of the VTES card and rules verification (OpenSpec change weryfikacja-zasad-i-kart) - pick ~8 open cards, check them against official text and rulings, fix and test them, run the four checks, commit. Use when asked to run a verification batch, fix cards, or on /verify-batch.
---

# One verification batch (Antigravity)

0. **Model check — before anything else, before the lock.** Open
   `openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md` and read only
   the section "## Decided — do next" (search for the heading; read up to
   the next `## `). If its OLDEST entry asks to BUILD something in the
   engine — its `Decision:` line or text says build, new mechanic, kernel,
   engine change, or names a `docs/<mechanic>-design.md` to write — this
   batch needs Gemini Carbon as the planner. Find which model this
   conversation runs as (the runtime model setting). If it is not Carbon
   (alone, or as the Orchestrator planner), change nothing, take no lock,
   and reply only:
   "This batch builds engine work (<entry title>). Start a new conversation
   with Orchestrator, planner Gemini Carbon (High), and run /verify-batch
   again." — then stop.
   Run anyway (skip this check) only when the owner's message says
   `/verify-batch force`, or when you cannot tell which model you run as
   (then say so in the final report). Otherwise continue.
1. Read `CLAUDE.md` (the binding project rules; Antigravity does not load
   it by itself) and `AGENTS.md`.
2. Re-read `openspec/changes/weryfikacja-zasad-i-kart/batch-instructions.md`
   from disk - never from memory, the owner edits it between batches - and
   follow it exactly, including its section "Running in Antigravity", which
   says what replaces the Claude-only parts.
3. Do exactly one batch, then stop. Never push. Never ask the owner
   anything during the batch - record and move on.

Token rules (each costs nothing to follow):
- Never read `openspec/changes/weryfikacja-zasad-i-kart/tasks.md`,
  `src/cards/registry.json`, `src/cards/catalog.json` or `data/vtes-raw.json`
  whole - search them and read only the lines you need.
- All card lookups go to the `card-checker` subagent in ONE call for the
  whole batch.
- While working, run single test files (`npx vitest run tests/cards/<file>.test.ts`);
  the full `npm test` runs once, at the close of the batch.
- Do not search the web: official card text, rulings and the rulebook are
  in the repository (`docs/rules-reference/README.md`).
