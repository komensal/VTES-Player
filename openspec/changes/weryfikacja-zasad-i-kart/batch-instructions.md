# One batch of weryfikacja-zasad-i-kart

> **RE-READ THIS FILE AT THE START OF EVERY BATCH** — do not work from a
> copy you read in an earlier batch. The owner changes it between batches.

You are running ONE batch of the OpenSpec change `weryfikacja-zasad-i-kart`,
possibly unattended (a /loop iteration or a scheduled task). Do exactly
one batch, then stop. Do not ask the owner anything — record and move on.

Working folder: `C:\Users\piotr\VTES-Player`. All paths below are
relative to it. `CH` = `openspec/changes/weryfikacja-zasad-i-kart`.

This file is read by Claude Code AND by Antigravity. Claude's subagents
are `.claude/agents/card-checker.md` (Haiku) and `rules-judge.md` (Opus).
Antigravity has only `card-checker` (`.agents/agents/card-checker/agent.md`,
tier `flash` = Gemini Hydrogen) and NO rules-judge. **In Antigravity, read
"Running in Antigravity" at the end of this file first** — it changes how a
rules question is handled.

## 0. Lock — never two batches at once

Runs start every 10 minutes, so this step is what keeps exactly one batch
going. Do it FIRST, before reading anything else.

Use ONLY the script below — never create, touch, stat or delete lock
files by hand (a hand-made check kept the old lock fresh forever and
blocked every batch for six hours).

1. Take the lock (Bash, from the working folder):
   `bash openspec/changes/weryfikacja-zasad-i-kart/batch-lock.sh take`
   It prints `TOOK`, `TOOK (stale lock N min removed)` or `BUSY N min`.
   It removes a lock older than 30 minutes by itself.
2. **BUSY** → another batch is running: **stop immediately**, change
   nothing, reply only "batch already running — skipped (N min)".
3. **While you work, refresh the heartbeat** after each major step (facts
   gathered, each card fixed, before and after the checks):
   `bash CH/batch-lock.sh beat`. A live batch must never look dead.
4. **Always release the lock at the end** (step 6), also when the batch
   fails: `bash CH/batch-lock.sh release`.
5. **Disk space:** right after TOOK run `df -h /c | tail -1`. If less than
   5 GB is free, release the lock and reply only "disk almost full (<free>)
   — skipped": `npm test` fails with ENOSPC on a full disk.

## 1. Clean start

- **Branch check:** `git branch --show-current` must print
  `fix/buggy-cards`. If it prints anything else (or nothing — a detached
  HEAD, or a worktree on another branch), delete the lock, change nothing,
  reply only "wrong branch: <name> — skipped", and stop. Never switch
  branches yourself.

- Run `git status --short`. **Changes under any other
  `openspec/changes/<name>/` folder belong to the owner's own sessions:
  never touch, finish, stage or commit them** — ignore them here and in
  step 5. If there are OTHER uncommitted changes (other than the lock),
  the previous batch did not finish: **finish THAT work first**
  — read the diff, complete the tests, run step 5's checks, commit — and
  count that as this batch. Do not start new cards on a dirty tree.
- Read the last 10 lines of `CH/batch-log.md` to see what was done.

## 2. Pick the batch (aim for 8 items or more)

Every batch pays the same fixed cost (start-up, reading, the full test
suite, build, simulate, commit), so a batch that ticks one card is the
most expensive way to tick it. Fill the batch.

- **Claude batches only — the rules-judge queue first.** If
  `CH/hard-cases.md` has entries under "## For the rules judge" (left by
  Antigravity batches), send each to `rules-judge` (Opus) with its question,
  checks and suggested verdict. SURE → move the entry to "Decided — do
  next" with `Decision: rules-judge (Opus) SURE — <verdict>` and log it in
  `CH/rules-judge-verdicts.md` (`judge: opus, confirming <suggesting
  model>`); UNSURE → move it to "Waiting for a decision" with both answers.
  This counts toward the batch (about 2 entries = 1 item).
- **Decided hard cases come FIRST.** Open `CH/hard-cases.md` (it holds
  only open entries; resolved ones live in `CH/hard-cases-resolved.md`,
  which you never need to read). If "## Decided — do next" has entries,
  take them OLDEST first, and **keep taking entries until the batch has
  about 8 items** — do not stop after one small entry. One entry that is
  large on its own (a basic rule plus the cards it unblocks, a new
  mechanic) may be the whole batch. If the Decided entries give fewer
  than ~5 items, top the batch up with fresh items (rules below).
  Each `Decision:` line is the owner's approval for that work, kernel
  code included: write a short design note in `docs/<mechanic>-design.md`
  first when kernel code changes, then build at once — never wait for the
  owner to review the note (owner 2026-12-07) — test, and tick the related items in `tasks.md`. When an
  entry is done, MOVE it (cut, not copy) to the END of
  `CH/hard-cases-resolved.md`, with the commit's version.
  Entries under "## Waiting for a decision" are never touched.
- **Then the PRIORITY LIST — the cards the owner plays** (owner
  2026-12-07). Run `node CH/priority/next.cjs`: it prints the open cards of
  the owner's Brujah deck (T1) and of the built-in preconstructed decks
  (T2), first T1 then T2, each with its tasks.md item and its open ruling
  items (section 7, ids like `7037.100052`). Fill the batch from the TOP
  of that list: take the first card, add other listed cards that share
  its mechanic (stay in T1 while T1 has any), up to the batch size. A
  card counts as ONE unit with its open rulings: verify and tick the card
  item AND each listed ruling item (`- [ ] 7037.100052|…`) together.
  Only when the script prints `open priority cards: 0` do you move on to
  the section order below.
- **`CH/tasks.md` is ~800 KB. Never read it whole.** Use grep, e.g.
  `grep -n "^- \[ \] 3\." CH/tasks.md | head -40`.
- Order of sections (after the priority list is empty): **3** (library) → **4** (crypt) → **7** (rulings) →
  **6** (cards outside the pool) → **1** → **5**.
- Group by MECHANIC, not by list order: take the first unticked item, find
  others in the same section that share its mechanic (same card type and
  primitive — weapons, retainers, bleed modifiers, a political action
  family…), and take 8–12 of them (8 is the target; up to 12 when they
  are simple — trifles, plain modifiers, ruling tests only).
- Skip any item already listed in `CH/hard-cases.md`.
- Section 6: verify and implement, but **never edit
  `config/crypt-groups.json` or `config/v5-sets.json`** (widening is the
  owner's decision). Implementing a library card and flipping it in
  `config/supported.json` follows the normal card workflow in CLAUDE.md.

## 3. Gather facts cheaply

Send the whole batch to the **`card-checker`** subagent (Haiku) in ONE
call: card names/ids, and ask for text, rulings, handler location, tests.
Do not re-run those lookups yourself unless its report is unclear.

## 4. For each item

Compare the official text + rulings with the handler. Evidence is only
official text, errata, rulings and rulebooks — comments, `archiwum/` and
passing tests are not evidence.

- **Wrong or missing behaviour** → fix it (CLAUDE.md "Adding a card";
  build a missing mechanic rather than defer it).
- **Test gaps** → **add the missing assertions BEFORE ticking**: every
  printed clause and every ruling that can be exercised needs a positive
  AND a negative assertion. A gap you only "note" is not done.
- **Not sure what the rules say? Ask Opus first.** Do NOT guess and do
  NOT send it to the owner yet: ask the **`rules-judge`** subagent (Opus)
  once, with the card's exact sentence, the question and what you
  checked. Its answer ends with `Confidence: SURE` or `Confidence: UNSURE`.
  - **SURE** → that verdict IS the decision: build it, test it (the test
    names the ruling ids it cites), tick the item, and append one entry to
    `CH/rules-judge-verdicts.md` (format at the top of that file) so the
    owner can review it and overrule it later.
  - **UNSURE** → put the item in `CH/hard-cases.md` under "## Waiting for
    a decision": the exact question with the card's sentence, what you
    checked, **the rules-judge's suggested answer with its citations**,
    and `Decision: —`. Do not tick it; carry on with the rest.
- **"Hard to build" is NEVER a question for the owner** (owner
  2026-12-07): a card or rule that needs a new mechanic, a kernel
  rebuild, a new prompt type or a design is BUILT — however large the
  engine change. Write `docs/<mechanic>-design.md`, then implement and
  test it without waiting for review. If it is too big for this batch,
  file it under "Decided — do next" with `Decision: do it — build
  (<why it is big>)`, never under "Waiting", and never propose removing
  a card from the pool because it is hard.
- **NOT owner questions — never put these under "Waiting":** what the
  printed text or the raw data already answers (e.g. a mode the card does
  not print → remove it), a vampire or card already in the pool whose
  printed text is missing (building it is not widening — build it), and
  work that is only big (→ "Decided — do next").
- **Imbued / conviction items** are in scope (owner 2026-12-07) but are
  built under their own change: list them under "## Imbued expansion —
  parked for its own change" in `CH/hard-cases.md` and move on. Batches
  never take entries from that section.
- **Fix it NOW, do not queue it.** A missing assertion, a wrong
  window, a missing clause or a small engine fix in a card of THIS batch
  is finished in THIS batch. Queuing it costs a whole extra batch.
- **Only work that is genuinely BIG goes to the queue**: a mechanic the
  engine lacks, a multi-card fixture, or a change touching many cards.
  Put it under "## Decided — do next" with
  `Decision: do it — no owner decision needed (<why it is big>)`.
  Several queued cards that share a mechanic go in ONE entry. Only a
  question the owner must answer, or data you lack, goes under
  "Waiting for a decision".
- **Two attempts per item, then the owner.** An item that comes back from
  "Decided — do next" and still cannot be closed is NOT re-queued: ask
  `rules-judge` once if it is a rules question (SURE → apply and log as
  above), otherwise move it to "Waiting for a decision" with the exact
  open question. Never queue the same
  item a third time.
- Tick `- [x]` in `CH/tasks.md` only when fixed + tested + green. Edit
  only the lines of your batch.
- **Every ruling gets a named test.** For each ruling line that
  `rules:lookup` prints for the card, the test file must contain a test
  whose name starts with that ruling's id (e.g.
  `it("LSJ 20011210-1: ends combat after resolution, still deals damage")`),
  or a comment `// <ruling id>: not applicable — <why>` naming it. Before
  ticking, grep the test file for every id. Write each assertion from the
  RULING's sentence, never from what the code currently does — a test
  copied from current behaviour hides the bug (Anesthetic Touch, Blissful
  Agony and Backstab were ticked that way and were wrong).
- **Break it once before you tick it.** A negative test ("not offered",
  "does nothing") can pass for the wrong reason: Instinctive Reaction's
  "your predator must be acting" test looked at a player who was not
  blocking, so the card was absent whatever its condition said. For each
  card of the batch, temporarily break EACH condition, limit and amount it
  prints (delete the `usable` entry, change the number), run its test file
  and see a test FAIL, then restore the line with the file-edit tool and
  see green. Still green while broken → the test is wrong: fix the test
  before ticking (or the value has no reader: say so). Check that the
  failure is an assertion, not a syntax error from the edit. Next to every
  negative assertion keep a positive control: the same fixture with only
  the tested condition changed, where the option IS offered. Before
  committing, `git diff src` must show no leftover breakage.
- **No tick with a known gap.** If you would have to write "not
  asserted", "untested", "approximated" or "left for later" about any
  clause or ruling of an item, that item is NOT done: do not tick it.
  Either finish it in this batch, or file it (next rule).
- **Never leave an item silently unticked.** Every item of your batch
  ends this batch in exactly one place: ticked, under "Decided — do
  next" (with the missing clauses/assertions listed), or under "Waiting
  for a decision". An approximation of a rule is a question for
  `rules-judge`, and if it stays unsettled, for the owner — never a tick.
  Items already listed in `hard-cases.md` are skipped by later batches,
  so this is what stops them being re-examined again and again.

Put new tests in a new file `tests/cards/library-verify-wave-<N>.test.ts`
(N = next free number) or the existing file for that card.

## 5. Close the batch (all of these, every batch)

1. If any card spec, handler or `supported.json` changed:
   `npm run cards:registry`, then
   `node scripts/card-status-by-set.cjs > docs/card-status-by-set.md`.
2. Bump the version +0.0.1 in `src/version.ts` AND `package.json`
   (two-digit patch, rolls 0.13.99 → 0.14.00).
3. `npm run typecheck`, `npm test`, `npx vite build`, `npm run simulate`.
   All four must be green. If something is red and you cannot fix it in
   this batch, revert only your batch's broken part (with the file-edit
   tools, not `git stash`/`git reset`), put those items in
   `hard-cases.md`, and re-run until green. Never commit a red tree.
4. Append ONE line to `CH/batch-log.md` — take the time from
   `date +"%Y-%m-%d %H:%M"`, never write it from memory:
   `YYYY-MM-DD HH:MM | vX.Y.ZZ | section | items ticked | fixes | hard-cases added`
5. Stage only your batch's files — `git add src tests docs config scripts
   data package.json openspec/changes/weryfikacja-zasad-i-kart` (never
   `git add -A`, never other `openspec/changes/` folders) — and commit:
   `verify: <mechanic> — <n> items (vX.Y.ZZ)`. **Never push.**

## 6. Finish

Run `bash CH/batch-lock.sh release`. Report in at most 6 lines: what was fixed,
how many ticked, what went to hard-cases, how many `- [ ]` remain
(`grep -c "^\s*- \[ \]" CH/tasks.md`), and ALWAYS the line
`Hard cases: <n> waiting for your decision, <m> decided and queued`.
Then stop.

If NO unticked items remain outside `hard-cases.md` and "Decided — do
next" is empty, say "ALL DONE except hard cases waiting for a decision"
— that is the signal to end the loop/schedule.

## Running in Antigravity

Everything above applies, with these differences:

- **Shell.** Commands run in Windows PowerShell. Run every Unix-style
  command of this file through bash: `bash CH/batch-lock.sh take`,
  `bash -c "df -h /c | tail -1"`, `bash -c "date +'%Y-%m-%d %H:%M'"`,
  `bash -c "grep -n '^- \[ \] 3\.' CH/tasks.md | head -40"`. `git`, `npm`,
  `npx` and `node` work directly.
- **Subagent.** Only `card-checker` (`.agents/agents/card-checker/`);
  invoke it with `invoke_subagent` by that name. A subagent can never run
  Neon or Carbon (its tier `pro` is Gemini Helium Extra High), so there is
  no rules-judge subagent: rules reasoning is done by the conversation's
  own model (the Orchestrator planner).
- **A rules verdict is NOT applied in Antigravity.** Where step 4 says to
  ask `rules-judge`, work the question out yourself from the official
  sources (same evidence rules and `Confidence: SURE | UNSURE` standard as
  `.claude/agents/rules-judge.md`), then — SURE or UNSURE — put the item in
  `CH/hard-cases.md` under "## For the rules judge" in the usual entry
  format plus a line `Suggested: <verdict, citations, Confidence, model>`,
  do not tick it, and carry on. A Claude batch confirms it with Opus
  (step 2). Never write to `CH/rules-judge-verdicts.md` from Antigravity.
- **No web.** Do not search the web or open pages; all evidence is local.
- **Commit tag.** End the commit subject with `[Antigravity <model>]`, the
  model shown in the model selector (e.g. `[Antigravity Gemini Helium High]`,
  `[Antigravity Orchestrator Neon+Helium]`); add the same as a seventh
  column in the `CH/batch-log.md` line.
