---
name: verify-batch
description: Run ONE batch of the VTES card and rules verification (OpenSpec change weryfikacja-zasad-i-kart) - pick ~8 open cards, check them against official text and rulings, fix and test them, run the four checks, commit. Use when asked to run a verification batch, fix cards, or on /verify-batch.
---

# One verification batch (Claude Code & Antigravity)

## 0. Detect your runtime first (Anthropic vs Google)

Check your system identity and available tools before doing anything else:

- **Mode A — Claude Code (Anthropic):** your system prompt identifies you as
  *Claude Code* and your tools are `Bash`, `Read`, `Edit`, `Grep`, `Glob`,
  `Agent` (or `Task`).
  1. Skip Step 0b below (it is for Antigravity only).
  2. Read `CLAUDE.md` and `AGENTS.md`.
  3. Re-read `openspec/changes/weryfikacja-zasad-i-kart/batch-instructions.md`
     from disk — never from memory — and follow Steps 0–6 directly using
     Claude's subagents in `.claude/agents/` (`card-checker` = Haiku,
     `rules-judge` = Opus) and native Git Bash. Ignore the "Running in
     Antigravity" section at the bottom of that file.

- **Mode B — Antigravity (Google):** your system prompt identifies you as
  *Antigravity* and your tools are `run_command` (Windows PowerShell),
  `read_file`, `edit_file`, `write_file`, `invoke_subagent`.
  1. **Step 0b — Engine-work Carbon check (before the lock):** search
     `openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md` for
     `## Decided — do next` and read only up to the next `## `. If its OLDEST
     entry asks to BUILD something in the engine — its `Decision:` line or
     text says build, new mechanic, kernel, engine change, or names a
     `docs/<mechanic>-design.md` to write — this batch needs **Gemini Carbon**
     as the planner. Because Antigravity does not expose the active model name
     unless switched mid-chat (`<USER_SETTINGS_CHANGE>`), treat Carbon as
     confirmed ONLY when:
     - `<USER_SETTINGS_CHANGE>` in this session explicitly shows
       `Gemini Carbon` or `Orchestrator (Carbon)`, OR
     - the user's message explicitly contains `/verify-batch carbon` or
       `/verify-batch force`.
     Otherwise, change nothing, take no lock, and reply only:
     `"This batch builds engine work (<entry title>). Switch to Orchestrator with planner Gemini Carbon (High) and run: /verify-batch carbon (or /verify-batch force to run anyway)."` — then stop.
  2. Read `CLAUDE.md` (binding project rules; Antigravity loads `AGENTS.md`,
     not `CLAUDE.md`) and `AGENTS.md`.
  3. Re-read `openspec/changes/weryfikacja-zasad-i-kart/batch-instructions.md`
     from disk — never from memory — and follow it together with its section
     **"Running in Antigravity (Google)"** at the end of the file.

## Shared rules (both runtimes)

- Do **exactly one batch**, then stop. Never `git push`. Never ask the owner
  anything during the batch — record and move on.
- Never read `openspec/changes/weryfikacja-zasad-i-kart/tasks.md`,
  `src/cards/registry.json`, `src/cards/catalog.json` or `data/vtes-raw.json`
  whole — search them and read only the lines you need.
- All batch card lookups go to the `card-checker` subagent in **ONE call** for
  the whole batch (in Antigravity: always pass `Model: "flash"` explicitly to
  `invoke_subagent`; in Claude: `.claude/agents/card-checker.md` runs Haiku).
- A genuinely unsettled rules question: in Claude ask
  `.claude/agents/rules-judge.md` (Opus); in Antigravity there is NO judge
  subagent — queue it under "## For the rules judge" in `hard-cases.md`
  with your suggestion (see "Running in Antigravity"); the owner settles
  the queue with `/judge-queue` in a Gemini Carbon conversation.
- While working, run single test files
  (`npx vitest run tests/cards/<file>.test.ts`); the full `npm test` runs
  once, at the close of the batch.
- Do not search the web: official card text, rulings and the rulebook are in
  the repository (`docs/rules-reference/README.md`).
