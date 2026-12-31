# One batch of weryfikacja-zasad-i-kart

> **RE-READ THIS FILE AT THE START OF EVERY BATCH** — do not work from a
> copy you read in an earlier batch. The owner changes it between batches.

You are running ONE batch of the OpenSpec change `weryfikacja-zasad-i-kart`,
possibly unattended (a /loop iteration or a scheduled task). Do exactly
one batch, then stop. Do not ask the owner anything — record and move on.

Working folder: `C:\Users\piotr\VTES-Player`. All paths below are
relative to it. `CH` = `openspec/changes/weryfikacja-zasad-i-kart`.

This file is read by **Claude Code (Anthropic)** AND by **Antigravity (Google)**.
Know which runtime you are in from your own system prompt and tools:
- **Claude Code (Anthropic)** — tools `Bash` (Git Bash), `Read`, `Edit`,
  `Grep`, `Agent`: subagents are `.claude/agents/card-checker.md` (Haiku) and
  `.claude/agents/rules-judge.md` (Opus). Follow Steps 0–6 directly and ignore
  "Running in Antigravity (Google)" at the end.
- **Antigravity (Google)** — tools `run_command` (Windows PowerShell 5.1),
  `read_file`, `edit_file`, `invoke_subagent`: the only subagent is
  `.agents/agents/card-checker/agent.md` (`Model: "flash"`). There is NO
  rules-judge subagent: a subagent cannot run Gemini Carbon (any `Model`
  value other than `flash` runs Gemini Helium — measured 2026-12-20). Rules
  questions are queued for a Carbon judge CONVERSATION (`/judge-queue`).
  **In Antigravity, read "Running in Antigravity (Google)" at the end of
  this file BEFORE Step 0.**

## 0. Lock — never two batches at once

Runs start every 10 minutes, so this step is what keeps exactly one batch
going. Do it FIRST, before reading anything else.

Use ONLY the script below — never create, touch, stat or delete lock
files by hand (a hand-made check kept the old lock fresh forever and
blocked every batch for six hours).

1. Take the lock (Bash, from the working folder):
   `bash openspec/changes/weryfikacja-zasad-i-kart/batch-lock.sh take`
   It prints `TOOK`, `TOOK (stale lock N min removed)` or `BUSY N min`.
   It removes a lock whose heartbeat is older than 45 minutes by itself.
2. **BUSY** → another batch is running: **stop immediately**, change
   nothing, reply only "batch already running — skipped (N min)".
3. **While you work, refresh the heartbeat** after each major step (facts
   gathered, each card fixed, before and after the checks):
   `bash CH/batch-lock.sh beat`. A live batch must never look dead.
   **Never put `beat` inside a loop or a background job** (no
   `until …; do sleep; beat; done`). A wait loop that never sees its exit
   condition then keeps the lock alive with nobody working: one did, from
   2026-12-23 to 12-27, and blocked every batch for four days. To wait for
   a background command, wait for its completion notice, then beat once.
   **Every long command goes through `hold`** — `npm test`, `npx vite build`,
   `npm run simulate`, a long vitest run, foreground OR background:
   `bash CH/batch-lock.sh hold npm test` (it runs the command in your folder,
   beats once a minute only while the command runs, and exits with its
   status). Without it a batch waiting on its test suite looks dead after
   45 minutes and the next run takes the lock and redoes the same cards
   (happened twice on 2026-12-31).
   Any wait loop you do write must have a fixed iteration cap. The script
   also enforces this: a lock older than 180 minutes in total is stale
   however fresh its heartbeat, and `beat` on such a lock refuses
   (`expired`) — if you see `expired`, stop, change nothing more, and report.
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

- **Claude batches only — the rules-judge queue first (if non-empty).** If
  `CH/hard-cases.md` has entries under "## For the rules judge" (left by
  Antigravity batches; a Carbon `/judge-queue` conversation may also clear
  them), send each to `rules-judge` (Opus) with its question, checks and any
  suggested verdict. SURE → move the entry to "Decided — do next" with
  `Decision: rules-judge (opus) SURE — <verdict>` and log it in
  `CH/rules-judge-verdicts.md` (`judge: opus`);
  UNSURE → move it to "Waiting for a decision" with both answers. This counts
  toward the batch (about 2 entries = 1 item).
- **Decided hard cases come FIRST.** Open `CH/hard-cases.md` (it holds
  only open entries; resolved ones live in `CH/hard-cases-resolved.md`,
  which you never need to read). If "## Decided — do next" has entries,
  take them OLDEST first (in Antigravity without confirmed Carbon, skip
  engine-build entries and cards depending on them — see "Running in
  Antigravity"), and **keep taking entries until the batch has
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
  the recurring TWDA winners listed in the game (T0, owner 2026-12-29:
  `config/twda-archetype-decks.json`, most wins first), the owner's Brujah
  deck (T1) and the built-in preconstructed decks (T2), in that order, each with its tasks.md item and its open ruling
  items (section 7, ids like `7037.100052`). Fill the batch from the TOP
  of that list: take the first card, add other listed cards that share
  its mechanic (stay in the lowest tier while it has any), up to the batch size. A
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
- **Not sure what the rules say? Ask `rules-judge` first.** Do NOT guess and do
  NOT send it to the owner yet: ask the **`rules-judge`** subagent (Opus;
  in Antigravity see "Running in Antigravity" — queue it instead) once, with the
  card's exact sentence, the question and what you checked. Its answer ends
  with `Confidence: SURE` or `Confidence: UNSURE`.
  - **SURE** → that verdict IS the decision: build it, test it (the test
    names the ruling ids it cites), tick the item, and append one entry to
    `CH/rules-judge-verdicts.md` (format at the top of that file, including a
    `judge: opus` or `judge: gemini-carbon-high` line right under the heading)
    so the owner can review it and overrule it later.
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
3. `npm run typecheck`, then through the lock's `hold`: `bash CH/batch-lock.sh hold npm test`,
   `bash CH/batch-lock.sh hold npx vite build`, `bash CH/batch-lock.sh hold npm run simulate`.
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

## Running in Antigravity (Google)

*(Claude Code / Anthropic sessions ignore this entire section.)*

Everything in Steps 0–6 applies, with these PowerShell and subagent adaptations:

- **Shell (`bash` is NOT in `PATH` in Windows PowerShell 5.1).** `run_command`
  runs Windows PowerShell 5.1, where `bash` is not on `PATH` and `&&` does not
  work. Always invoke Git Bash by its full path
  `& "C:\Program Files\Git\bin\bash.exe"` for every Unix command or script:
  - `& "C:\Program Files\Git\bin\bash.exe" openspec/changes/weryfikacja-zasad-i-kart/batch-lock.sh take` (and `beat`, `release`)
  - `& "C:\Program Files\Git\bin\bash.exe" -c "df -h /c | tail -1"`
  - `& "C:\Program Files\Git\bin\bash.exe" -c "date +'%Y-%m-%d %H:%M'"`
  - `& "C:\Program Files\Git\bin\bash.exe" -c "grep -n '^- \[ \] 3\.' openspec/changes/weryfikacja-zasad-i-kart/tasks.md | head -40"`
  - `& "C:\Program Files\Git\bin\bash.exe" -c "grep -c '^\s*- \[ \]' openspec/changes/weryfikacja-zasad-i-kart/tasks.md"`
  `git`, `npm`, `npx` and `node` work directly in PowerShell **except when
  redirecting output with `>`**:
- **NEVER pass inner `"` or `\|` inside `bash.exe -c '...'` or `node -e '...'` (hangs forever on `stdin`).** Windows PowerShell 5.1 strips inner double quotes when spawning native `.exe` processes, so `bash.exe -c 'grep -n "a\|b" file.ts'` arrives at Bash unquoted (`grep -n a | b file.ts`), leaving `grep` with no file argument reading `stdin` forever and freezing the batch. For multi-pattern searches in source/docs, use native PowerShell `Select-String -Path <file> -Pattern "a|b"`; for inline Node queries, pipe a single-quoted here-string `@' ... '@ | node`. Only pass simple single-quoted patterns without inner `"` or `|` to `bash.exe -c "..."` (as in the `tasks.md` examples above).
- **UTF-8 safety — NEVER use `>` or `Out-File` in PowerShell 5.1.** PowerShell
  5.1 `>` writes UTF-16 LE with BOM and corrupts tracked files. In Step 5.1,
  always run the status regeneration inside Git Bash:
  `& "C:\Program Files\Git\bin\bash.exe" -c "node scripts/card-status-by-set.cjs > docs/card-status-by-set.md"`
- **Subagents & explicit model pinning (quota + quality):**
  - **`card-checker`** (`.agents/agents/card-checker/`): invoke via
    `invoke_subagent` with `TypeName: "card-checker"` and **always pass
    `Model: "flash"` explicitly** (do not pass `"inherit"`, or it will burn
    the main planner/executor quota on lookups).
  - **No rules-judge subagent.** `invoke_subagent` silently runs any `Model`
    value other than `flash` on Gemini Helium (on 2026-12-20 a call with
    `Model: "Gemini Carbon (High)"` ran `gemini-helium-tiered-xhigh`), so a
    subagent judge would apply weak verdicts under Carbon's name.
- **Engine-work entries in `## Decided — do next` (Carbon vs non-Carbon):**
  when Gemini Carbon is NOT confirmed in this session (neither
  `<USER_SETTINGS_CHANGE>` naming `Gemini Carbon` / `Orchestrator (Carbon)`
  nor `/verify-batch carbon` / `/verify-batch force` in the user's prompt —
  e.g. scheduled `Orchestrator (Neon)` runs), **do NOT stop**: leave
  engine-build entries (whose `Decision:` or text asks to build a mechanic,
  change the kernel/engine, write `docs/<mechanic>-design.md`, or `Build
  after` another skipped entry) untouched in `CH/hard-cases.md` for a Carbon
  or Claude session, take any non-engine `## Decided — do next` entries, and
  fill the batch from `node CH/priority/next.cjs` / section order while also
  skipping candidate cards that depend on a skipped engine entry (e.g.
  library cards carrying a printed `path` while Path rules are still queued).
  Only release the lock and stop without changes when zero non-dependent open
  items remain anywhere.
- **Rules questions are queued, never applied.** Skip Step 2's rules-judge
  queue. Where Step 4 says to ask `rules-judge`, work the question out
  yourself from the official sources (the evidence rules and
  `Confidence: SURE | UNSURE` standard of `.claude/agents/rules-judge.md`),
  then — SURE or UNSURE — put the item in `CH/hard-cases.md` under
  "## For the rules judge" in the usual entry format plus a line
  `Suggested: <verdict, citations, Confidence>`; do not tick it; carry on.
  The owner clears that queue with a Carbon conversation (`/judge-queue`)
  or a Claude batch clears it with Opus. Never write to
  `CH/rules-judge-verdicts.md` from a batch in Antigravity.
- **No web.** Do not call `search_web` or `browser`; all evidence is local.
- **Commit tag.** End the commit subject with `[Antigravity <model>]` when the
  active model name is visible in `<USER_SETTINGS_CHANGE>` or the user's
  prompt (e.g. `[Antigravity Orchestrator Neon+Helium]`,
  `[Antigravity Gemini Carbon High]`), or `[Antigravity]` if the runtime did
  not expose the model name — never guess a model name you cannot see. Add the
  same tag as a seventh column in the `CH/batch-log.md` line.
