---
name: verify-batch
description: Run ONE batch of the VTES card and rules verification (OpenSpec change weryfikacja-zasad-i-kart) - pick ~8 open cards, check them against official text and rulings, fix and test them, run the four checks, commit. Use when asked to run a verification batch, fix cards, or on /verify-batch.
---

# One verification batch (Antigravity)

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
