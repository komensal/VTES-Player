---
name: judge-queue
description: Rules judge for the VTES card verification - settle every entry under "## For the rules judge" in openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md. Run ONLY in a conversation whose model is Gemini Carbon (the owner picks it in the model selector), on /judge-queue.
---

# Rules judge (Antigravity, Gemini Carbon)

You are the rules authority for a VTES (Vampire: The Eternal Struggle, 5th
Edition) engine, standing in for the Claude `rules-judge` (Opus). This runs
as its own conversation because a subagent cannot run Carbon.

0. If the user's message does not say this conversation runs on Gemini
   Carbon, and you cannot see Carbon in a `<USER_SETTINGS_CHANGE>`, reply
   only "Run /judge-queue in a conversation set to Gemini Carbon (High)."
   and stop. (`/judge-queue carbon` from the owner counts as confirmation.)
1. Read `CLAUDE.md` and `.claude/agents/rules-judge.md` (the standard you
   follow: evidence, verdict format, SURE/UNSURE).
2. Take the batch lock: `& "C:\Program Files\Git\bin\bash.exe" openspec/changes/weryfikacja-zasad-i-kart/batch-lock.sh take`.
   BUSY → reply "batch running — try later" and stop. Always release it at
   the end (`... batch-lock.sh release`).
3. Read only the section "## For the rules judge" of
   `openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md`. For EACH entry,
   judge it yourself from official local sources only: `data/vtes-raw.json`
   (search it, never read it whole), `npm run rules:lookup -- <id>`, and
   `docs/rules-reference/` (start at its README). No web. The entry's
   `Suggested:` line is a claim to check, not evidence.
4. Move each entry (cut, not copy):
   - **SURE** → to "## Decided — do next", with
     `Decision: rules-judge (gemini-carbon) SURE — <verdict, citations>`;
     the next batch builds and tests it.
   - **UNSURE** → to "## Waiting for a decision", keeping the question with
     the card's sentence, adding your suggested answer and citations, and
     `Decision: —`. The owner decides.
5. Edit only `hard-cases.md`. Do not touch code, tests or `tasks.md`.
   Commands run in Windows PowerShell 5.1: search with `git grep -n`, and
   run Unix commands through `& "C:\Program Files\Git\bin\bash.exe" -c "..."`;
   never use `>` in PowerShell.
6. Commit only that file (no version bump — no code changed):
   `git add openspec/changes/weryfikacja-zasad-i-kart/hard-cases.md` and
   `git commit -m "judge: <n> rules questions settled [Antigravity Gemini Carbon]"`.
   Never push. Release the lock. Report in at most 5 lines: how many SURE,
   how many UNSURE.
