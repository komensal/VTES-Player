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
  1. **Step 0b — Engine-work Carbon routing (skip engine entries when not on Carbon):**
     entries under `## Decided — do next` in
     `openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md` that ask to
     BUILD something in the engine — their `Decision:` line or text says
     build, new mechanic, kernel, engine change, names a
     `docs/<mechanic>-design.md` to write, or says `Build after` another
     engine entry — are reserved for **Gemini Carbon** (or Claude). Because
     Antigravity does not expose the active model name unless switched
     mid-chat (`<USER_SETTINGS_CHANGE>`), treat Carbon as confirmed ONLY when:
     - `<USER_SETTINGS_CHANGE>` in this session explicitly shows
       `Gemini Carbon` or `Orchestrator (Carbon)`, OR
     - the user's message explicitly contains `/verify-batch carbon` or
       `/verify-batch force`.
     - **If Carbon IS confirmed:** take `## Decided — do next` entries
       oldest-first as normal, engine-work entries included.
     - **If Carbon is NOT confirmed** (e.g. scheduled `Orchestrator (Neon)`
       runs): **do NOT stop.** Proceed to take the lock, **skip** any
       engine-work (or `Build after`) entries in `## Decided — do next` —
       leaving them untouched in `hard-cases.md` for a Carbon/Claude session —
       and build your batch from any remaining non-engine `## Decided — do
       next` entries plus ordinary open items from `priority/next.cjs` /
       section order, **also skipping candidate cards that depend on a skipped
       engine entry** (e.g. library cards with a printed `path` while Path
       rules are still queued). Only release the lock and stop without changes
       if zero non-dependent open items remain anywhere.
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
