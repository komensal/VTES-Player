# Tasks

Every group ends green: `npm run typecheck`, `npm test`, `npx vite build` and
`npm run simulate` pass, and `PLATFORM_VERSION` plus `package.json` are bumped
+0.0.1 (CLAUDE.md "Version numbering"). Source is edited with file-editing
tools only.

## First playable version (owner, 2026-12-14)

The owner wants to play against these bots before the 100-deal trial (4.11)
and before groups 6 and 8-9. Muse Ember's 10 wins in 10 trial games are
enough to start; 4.11 stays open as the later measurement. Four steps, each
committed green on its own:

- **A.** 4.10b and 4.10c: no fixed temperature, named engines. The running
  five-Muse games hold the old client in memory, so they do not block 4.10b.
- **B.** 7.1 and 7.2: open decklists.
- **C.** 7.4, 7.5, 7.7, 7.10, 7.11, 7.12 and the seat part of 7.12c: the
  strategist, and for every bot seat at the table a strategist (None or an
  engine) and a tactician (a heuristic playstyle or an engine), in any
  combination. None with a playstyle is today's bot and stays the default.
  None with an engine is the direct bot.
- **D.** 7.12a, 7.12b and the rest of 7.12c: the status, the offer after three
  failed tries, and changing engines during a game.

Left out of the planning input until their tasks are done: the outlook
(7.3), the table read (7.6, 7.8) and the playbook (group 6). Also later:
consultations (7.9) and Claude through the owner's login (4.10d).

## 1. Stage 0a — One safety layer for every bot

- [x] 1.1 Add the shared guard predicate in `src/ai/safety.ts`. It covers:
  - own-vampire diablerie;
  - votes FOR a referendum that burns an own minion, including a blood hunt on the own diablerist;
  - self-oust through `poolCostOf(option)`, which reads every pool-cost shape `LegalOption` carries in `src/engine/options.ts` (card cost, entry-action cost, ability `poolBurn` and `infernalUnlock`, influence transfer and burn, crypt draw, payment to cancel, burning pool for intercept, and any other shape found there);
  - a FOR vote on a referendum whose declared per-seat effect takes the own pool to 0.

  Verify with `tests/ai/safety.test.ts`: a positive and a negative control per rule and per pool-cost shape, another seat's torpid vampire, and a directed grant offering only "for".
- [x] 1.2 Extend the agent seam in `src/engine/agent.ts`:
  - an optional fifth `masked` parameter on `decideAsync`;
  - an `asyncAlways` flag;
  - an optional `reset()`.

  In `src/ui/transport.ts`, pass `redactFor` on the async path, replace the `"requests" in agent` test with `asyncAlways`, and call `reset()` on `undo`, `undoToActionStart`, `restart` and `load`. In `src/ui/bot-comparison.ts`, pass the masked state on both paths. Verify with tests that an async decision receives the masked state, that a single-option decision goes async for an `asyncAlways` agent, and that each of the four paths resets every agent. `tests/ai/information-boundary.test.ts` stays green.
- [x] 1.3 Add the transparent `SafeAgent` wrapper. It:
  - filters guarded options when an unguarded one exists, checks the returned id, replaces a guarded answer with the best unguarded one by heuristic score, and still resolves when every option is guarded;
  - queues notices that the transport drains into `GameLog.note()`;
  - forwards `playstyle`, `requests`, `fallbacks`, `lastError`, `maxPromptTokens`, `asyncAlways` and `reset`, and defines `decideAsync` only when the inner agent has one.

  Replace `instanceof OllamaAgent` in `bot-comparison.ts` with a telemetry read. Verify with stub-agent tests for: a replaced answer, the notice in the log, a forced choice, an async single-option passthrough, and a wrapped Bruiser keeping its playstyle through save and load.
- [x] 1.4 Route the heuristic's own-diablerie, own-burn-vote and own-oust special cases, and `MlAgent`'s `allowed[]` filter, through the shared predicate. This also covers the direct `HeuristicAgent` constructions in `scripts/simulate.mts`, `src/ai/trainer.ts` and `scripts/aibench.mts`. Verify that the existing `tests/ai/heuristic.test.ts`, `ml-agent.test.ts` and `vote-scoring.test.ts` stay green unchanged.
- [x] 1.5 Wrap every bot built by `botAgentFor`, and by the bench, batch, AI Lab and bot-comparison factories, in `SafeAgent`. Make `botAgentFor` pass the seat to `OllamaAgent`, and key its memory per seat and per game, cleared by `reset()`. Verify with tests that:
  - one guarded position put to every bot kind (all playstyles, trained, neural, and Ollama with a stub transport) is never answered with the guarded option;
  - two Ollama seats do not share memory;
  - an undo clears the memory of choices after the restored point.
- [x] 1.6 Add `SAFETY_SIGNS` to the tuner: enforce it in `randomWeights` and `mutate`, and clamp a loaded tuned profile in settings parsing. Verify with tests that 10,000 seeded mutations keep `voteBurnMyMinion < 0`, and that a saved profile with `+5` loads as a penalty.
- [x] 1.7 Run the safety control `npm run bench` with `SafeAgent(Heuristic)` against `Heuristic`, 80 deals on 5 seats. Verify the gap is 0.000, and record the run in `docs/ai-safety-guards-design.md`, which also documents the rules, the decorator, the agent seam and the reset.
- [x] 1.8 Note in `docs/ollama-bots.md` that the shared safety layer now applies to the Ollama bot and that its memory is per seat. Then bump the version and run the four green checks.

## 2. Stage 0b — Blunder detectors and reports

- [x] 2.1 Add the `DecisionRecord` / `OutcomeRecord` types (with the command index) and an optional `observer` to `runGame`, whose context carries the game setup (`runBatch` passes it), plus an async twin `runGameAsync` for `decideAsync` agents. Verify with tests that the observer sees every decision with the seat's masked state, that a record's setup and command prefix replay to the same decision, and that `runBatch` output is byte-identical with no observer.
- [x] 2.2 Add the event classification over a card's whole life: from the play to `CardResolved` and, for a card that starts an action, on to that action's `ActionResolved`. Cost, the move to the ash heap and the replacement draw are bookkeeping; a draw inside the card's resolution is an effect; an unknown type is an effect. Verify with a test over every `GameEvent` type, plus an action card and a draw card that are not flagged as inert.
- [x] 2.3 Implement these detectors with the severities and firing conditions of design D3: `vote-burns-own-minion`, `diablerie-own-vampire` and `self-oust` (blunder); `diablerie-likely-burns-diablerist`, `pool-to-brink`, `hunt-at-full-blood`, `bleed-not-prey` and `hopeless-block` (suspicious). Verify with `tests/ai/detectors.test.ts`: a positive and a negative control per detector, and the owner's sequence (own diablerie then a FOR vote) triggers both.
- [x] 2.4 Add the shared one-ply comparison in `src/ai/one-ply.ts`:
  - clone the masked state, apply the option, and run to the end of the current action or combat with every seat passing;
  - take the material fingerprint of design D10, including zone sizes and lasting effects;
  - normalise the card's own move, its cost and its replacement draw.

  Use it to implement `card-without-effect` at decision time (blunder), excluding plays another seat responded to. Also implement `permanent-never-used` (suspicious), and list inert cards as possible card defects. Verify with controls: a modifier that changed nothing is flagged, a countered card is not, a draw card is not, and a card with zero effect events lands on the defect list.
- [x] 2.5 Add `npm run bots:report` for mass games: games, seed, decks and kinds options, seat rotation, and hits per 100 seat-games and per 1,000 decisions per kind and detector, with fallback decisions in their own column. Verify with a test on a small run that two runs with the same seed print identical reports, and that two seats of one kind count as two seat-games.
- [x] 2.6 Add "download profile JSON" for trained weights and the neural model in the AI Training Lab, and `--trained` / `--neural` file options in the report CLI. Verify by loading a downloaded profile in a CLI run.
- [x] 2.7 Make the game log hold exactly one game, with bot kinds in its header:
  - `GameLog` writes its header at the first `observe`, with a `bots` line naming each seat as human or bot kind (with the model for LLM kinds) handed over by the transport once bots are seated;
  - `history.load` with a different setup starts a new `GameLog`;
  - the parser reads an absent `bots` line as `unknown` and cuts the command list at each `~~ rewound to decision N ~~` marker.

  Verify with tests on a new header, the existing `logs/` format, game B loaded after game A, an undo after `GAME OVER`, and a new branch after a rewind.
- [x] 2.8 Add the post-game report `npm run bots:report -- --log <file>`. It replays the log (honouring rewind markers), lists bot-seat hits in turn order with narration and bot kind, and excludes human seats unless `--include-human` is given. Verify with a fixture-log test, then run it on one of the owner's logs in `logs/`.
- [x] 2.9 Run the baseline over the existing kinds: Balanced, Bruiser, Turtle, Politician, plus trained, neural and a small Ollama sample when available. Record it per 100 seat-games in `docs/ai-blunder-baseline-2026-12.md`, and list possible card defects for `weryfikacja-zasad-i-kart`.
- [x] 2.10 Write `docs/ai-blunder-detection-design.md`: each detector's firing condition and severity, the "judged on what the seat knew" rule, and exact commands for the owner. Then bump the version and run the four green checks.

## 3. Stage 0b — Position puzzles

This group is extra evidence. No other group waits for it: models are chosen
by the trial in group 4.

- [ ] 3.1 Add the puzzle format, loader and runner in `src/ai/puzzles/`. The runner:
  - uses the normal decision path and the masked view;
  - checks forbidden prefixes first, then accepted ones;
  - reports stale puzzles for every cause: diverged replay, other seat, no accepted prefix offered, and a forbidden-only puzzle with no forbidden prefix offered;
  - reads the folders `tests/ai/puzzles/` (reviewed), `candidates/` and `exam/`;
  - counts fallback answers separately from the model's.

  Verify with tests for every matching rule and every stale cause.
- [ ] 3.2 Add puzzle extraction from `blunder` hits (`--extract-puzzles`), writing to `tests/ai/puzzles/candidates/`, and a promotion step that moves a reviewed candidate into the reviewed set. Verify with tests that an extracted candidate replays to the same seat and decision with the chosen option forbidden, and is not counted until promoted.
- [ ] 3.3 Write the first fixture puzzles: at least 5 each in defence, pool, tempo, cards and table, each with a plain-language description, plus a held-out exam set of at least 3 per category in `exam/`. Verify with a test that every fixture builds and offers its accepted options.
- [ ] 3.4 Present the fixture and exam puzzle descriptions to the owner (a list in `docs/ai-puzzles.md`), apply the corrections, and record the owner's confirmation.
- [ ] 3.5 Add the baseline ratchet `tests/ai/puzzles.test.ts` plus `tests/ai/puzzles/baseline.json` over the reviewed set (not the exam set). It runs the local kinds, fails only on a previously passing puzzle, and never fails on a stale one. Verify that `npm test` passes offline with no LLM configured.
- [ ] 3.6 Add `npm run bots:puzzles -- --kind <kind> --set reviewed|exam|candidates --repeat <k>`, reporting pass, fail, stale and fallback counts per category and severity, with a failure list. Document it in `docs/ai-puzzles.md`, including that the exam set is never used for tuning. Then bump the version and run the four green checks.

## 4. Stage 1 — LLM provider bridge and model trial

- [x] 4.1 Add the provider client `scripts/llm/client.ts`, covering:
  - OpenAI chat completions, with JSON-schema `response_format` and a remembered downgrade after HTTP 400;
  - reasoning-text stripping, bounded retry of malformed answers, and an answer size cap;
  - an http/https base-URL check and `redirect: "error"`;
  - ordered backup models under one overall deadline, with a cooldown for a failed model, no backup on a rejected key, the answering model's name in every result, and a switch that turns backups off for measurements;
  - a timeout, a token bucket per `(baseURL, model)`, an optional bucket per base URL, and 429 `Retry-After`.

  Verify with stubbed-fetch unit tests (no network) for each path, including two models keeping independent budgets under a shared per-key cap, and a redirect that fails without a second request.
- [x] 4.2 Load the configuration from `.env.local`: `VTES_LLM_BASE_URL`, `VTES_LLM_MODEL` as the default, optional `VTES_LLM_MODEL_STRATEGIST` and `VTES_LLM_MODEL_PLAYBOOK`, optional `VTES_LLM_FALLBACK_MODELS` (comma-separated, in order), `VTES_LLM_API_KEY`, `VTES_LLM_RPM`, optional `VTES_LLM_RPM_TOTAL`, `VTES_LLM_TIMEOUT_MS`, no `VITE_` prefix. `vite.config.ts` reads it with `loadEnv(mode, cwd, "")` and passes it to the plugin; the CLIs read it with `scripts/llm/env.ts`. Resolve each request's model from its role, and add `.env.local` to `.gitignore`. Verify with tests that:
  - a role without its own model uses the default;
  - the dev server and a CLI read the same values;
  - the key never appears in any response, error or log line;
  - `git check-ignore .env.local` succeeds.
- [x] 4.3 Extract the Ollama bridge's checks into one shared local-only guard (loopback address, `Origin` a localhost page matching `Host`, method, JSON, body limit). Use it for the Ollama bridge and the new Vite middleware `/__vtes_llm/*` (`apply: "serve"`) for chat and connection test. Verify with tests that refuse a non-loopback address, a foreign origin, a wrong method, a non-JSON body and an oversized body; that the Ollama bridge tests stay green; and that the `npx vite build` output contains no bridge route.
- [x] 4.4 Add settings for provider status (configured yes/no), a model-name override per role (strategist, playbook) and a connection-test button that reports each role's model. LLM kinds show as unavailable in the static build. Verify in the running app that a wrong playbook model is reported unavailable while the strategist model is reported available.
- [x] 4.5 Add usage counters per role and model (requests, failures, retries, fallbacks, mean latency, tokens when reported), shown in trial, puzzle and probe reports and in bot comparison. Verify they appear in a stubbed puzzle run report. (Built as the reusable `src/ai/llm-usage.ts` and `src/ui/llm-usage-view.ts`; shown in bot comparison now. The trial, puzzle and probe reports must call `llmUsageTable` when they exist: 4.7 and 4.8/4.9.)
- [x] 4.6 Add a per-decision LLM agent for trials and puzzles only. It uses the same card-text and rules context as the Ollama agent, wrapped in `SafeAgent`. It asks the model at every decision with more than one legal option, with the ordinary-influence shortcut switched off. Verify with stub-transport tests over a whole game: influence, an action modifier, a reaction, a strike, a vote and a discard each send a request, and a forced choice sends none.
- [ ] 4.7 Add `npm run bots:probe -- --role strategist --models a,b --repeat 3`, printing one row per model (pass rate per category, failure rate, latency) and the recommended model for the role. It runs on the reviewed puzzles of group 3 and says so when there are none. Verify with a stub-transport test of the output shape, the recommendation and the empty set.
- [x] 4.8 Add the model-trial core by extending `src/ui/bot-comparison.ts` (design D7b):
  - a deal builder that draws five distinct published precons, the seating and the shuffles from the seed, with full decks from turn one;
  - a Balanced reference in all five seats, then each model on the same deals and the same rotating seat;
  - the detectors of group 2 as an observer, the count of choices replaced by the safety layer, and the paired VP difference with its 95% margin;
  - the kept or eliminated verdict with its reason;
  - a reliability check after 10 deals that stops a failing model;
  - several games running at once within the request limits;
  - a game with a failed request set aside, and finished games stored for resuming and extending.

  Verify with stub-transport tests: identical starting states for every model on a deal, each seat tested twice in every 10 deals, the same results whether games run one by one or in parallel, the early stop, a stub that always answers as Balanced would scoring a difference of exactly 0, each elimination reason, a close result not called better, resume after a failure, and an extension that replays nothing. Add the information-boundary test with a positive control.
- [x] 4.9 Add the "Model trial" panel to the AI Training Lab beside "Bot comparison": model list, deals (default 100), seed, the estimate from one pilot game, progress per model, cancel, resume, extend, and the report table. Add `npm run bots:trial -- --models a,b,c --deals 100 --seed 7` on the same core. Verify that the lab and the command play the same tables for one seed, and check the panel in the running app, including with no provider configured.
- [x] 4.10 Write `docs/llm-provider-setup.md`, step by step for the owner: get a key, create `.env.local` with the default, per-role and backup models, run the connection test, run the model trial, read its report. In `docs/ollama-bots.md`, replace the "no cloud request" sentence with the opt-in rule and what a provider receives (the bot's own view with the table's nicknames, and the deck lists when open decklists are on). Then bump the version and run the four green checks.
- [x] 4.10a Ask a cut-off answer again (token limit, or `VTES_LLM_TRY_TIMEOUT_MS` for one try), at most three times inside the deadline and from the next company of `VTES_LLM_PROVIDER_ORDER` on the second repeat. Count the cut answers in the usage and the trial report, and keep them in `VTES_LLM_CUT_DIR` when set. Verify with stubbed-fetch tests for each, including that the key is in no kept file and that a whole answer is neither counted nor kept.
- [x] 4.10b Send no temperature in any request, the first try included, and never lower the reasoning effort after a failure. Verify with stubbed-fetch tests for a first request, a repeat after a cut and a corrective repeat.
- [x] 4.10c Add named engines (design D7): `VTES_LLM_ENGINES` and, per engine, base URL, model, key and paid mark, with today's variables as the engine `default`. Add the `tactician` role. A request names its engine; the server side looks up the address and key. List the engines in the status and the connection test. Verify with tests that each key goes only to its own host, that no key or address reaches the browser, that one faulty engine is left out with a message naming it, and that today's `.env.local` works unchanged. Describe it in `docs/llm-provider-setup.md`.
- [ ] 4.10d Add Claude engines through the owner's Claude Code login (design D7): `VTES_LLM_CLAUDE`, off by default, `claude -p` with no tools and an empty working folder, the question on its input, and the child process ended on a cancel or a timeout. Verify with a fake `claude` program for an answer, a malformed answer, nobody signed in, a used-up limit, a cancel and a timeout; with a test that the engine is absent by default and in a game with players on other machines; and with one real question on the owner's machine. Describe it in `docs/llm-provider-setup.md`, with what one game costs of the plan's limit.
- [ ] 4.11 Gate: check that each candidate still exists at the provider, then play one pilot game per model, then run the model trial with 100 deals on Nemotron 3 Ultra, Nemotron 3.5 Super VL, Kimi K3.1 Pro, GLM-5.3 Flash and Inkling 2 Small, in that order. Extend it with more deals for the finalists if the owner wants. Record the reports, the chosen strategist model and the backup order in `docs/llm-provider-setup.md`. The owner decides go or no-go for groups 6–9. Verify that the decision and the chosen model are recorded.

## 5. Stage 2 — Turn intent, tactician and the "changes nothing" gate

- [x] 5.1 Add the intent definition in `src/ai/intent.ts`, generating both the LLM JSON schema and a hand-written validator. The validator drops invalid fields, counts an actor that is also in reserve as reserve only, and counts a card both held and avoided as avoided only. Verify with tests for a valid intent, a partly invalid one, an unknown value and both conflicts.
- [x] 5.2 Resolve intent references against the seat's view at use time. Verify with tests that a burned minion and an unseen card are dropped, and the rest still applies.
- [x] 5.3 Add the `IntentTactician` overlay following the design D9 table (terms, precedence and "ignored when" rules), always under `SafeAgent`. Verify with one scenario test per requirement in `bot-turn-intent`, including:
  - reserve stays unlocked and can block;
  - pool floor beats influence target;
  - hold versus avoid;
  - pressure target, block policy and politics stance.
- [x] 5.4 Add intent lifetime: in force until the seat's next turn start or a replacement. Verify with a test that an expired intent changes no decision.
- [x] 5.5 Add the empty-intent control with the gate switched off. Verify with a trace test that the tactician matches the heuristic's decisions, and with a bench run showing 0.000.
- [x] 5.6 Add the "changes nothing" gate as its own switch, built on `src/ai/one-ply.ts` (task 2.4). Permanents count as a change. Verify with tests that:
  - an irrelevant out-of-turn reaction passes with zero LLM requests;
  - a no-effect modifier is not played;
  - a card that only draws counts as a change.

  Bench the gate on against off (no intent) and record the numbers before switching it on by default.
- [x] 5.7 Smoke-test hand-written intents on fixture positions and a short bench, showing the overlay changes outcomes (for example, a reserve blocker survives a predator's bleed). Tune the D9 starting magnitudes without changing the precedence. Record this in `docs/ai-turn-intent-design.md`.
- [x] 5.8 Finish `docs/ai-turn-intent-design.md` (schema, overlay table, precedence, gate), then bump the version and run the four green checks.

## 6. Stage 3 — Deck playbooks

- [ ] 6.1 Add the playbook shape and validator in `src/ai/playbook.ts`, dropping names that are not in the deck and surfacing a warning. Verify with tests for a valid playbook, a misspelled card and an invalid archetype.
- [ ] 6.2 Add playbook identity (precon set + name, or saved-deck library name) and `madeFor`, the deck content hash. Verify with tests that the hash is stable under list order, and that an edited deck still finds its playbook, marked outdated.
- [ ] 6.3 Add playbook drafting through the provider client with the playbook role's model, sending only the deck list and its card texts. Verify with a stub-transport test that the request goes to the playbook role's model and holds no other seat's data.
- [ ] 6.4 Extend `npm run bots:probe` with `--role playbook`: draft playbooks for three reference precons per candidate model, report the schema-valid rate, dropped card names and drafting time, save every draft for the owner to read, and name the recommended model. The owner confirms the playbook model after reading the drafts, recorded in `docs/llm-provider-setup.md`. Verify with a stub-transport test of the report, then a real run.
- [ ] 6.5 Add playbook storage:
  - precons go to `config/playbooks/<slug>-<hash8>.json` through a save endpoint behind the shared local-only guard, accepting only a precon in the server's precon list, writing only inside that folder, and writing atomically;
  - saved decks go to local storage under their library name;
  - overwriting an edited playbook needs confirmation.

  Verify with tests for a deck name holding `/`, `:` and emoji, a refused path outside the folder, an interrupted write that leaves the old file whole, and the confirmation.
- [ ] 6.6 Pass playbooks into bots as data: `botAgentFor` options, `ComparisonConfig`, background workers and the CLIs. `src/ai/` reads no storage. Saves gain `botPlaybooks`, and the load paths in `src/ui/shell.ts` and `src/ui/loop.ts` give each strategist seat its playbook back, falling back to a lookup by the seat's content hash. Verify with tests that a worker comparison uses a deck's playbook, that a loaded save restores each seat's playbook, and that a save without `botPlaybooks` finds it by hash.
- [ ] 6.7 Add the playbook view and editor in the UI. Verify in the running app that an edit survives a restart.
- [ ] 6.8 Make the tactician use the crypt priority for influence and the hold list without any LLM, with the playbook's default posture taking over from `deckPlaystyle`. Wire the playbook's cycling exception into the gate and into `card-without-effect`. Verify with tests, and confirm that a deck without a playbook matches today's decisions.
- [ ] 6.9 Draft playbooks for three precons of different archetypes with the confirmed playbook model. The owner reviews and corrects them, and the reviewed files are committed under `config/playbooks/`.
- [ ] 6.10 Document playbooks in `docs/ai-strategist-design.md` (playbook section), then bump the version and run the four green checks.

## 7. Stage 3 — Open decklists and the LLM strategist

- [x] 7.1 Add the open-decklists table rule: `GameSetup.openDecklists` (opt-in), copied into the state by `buildGame`, and `redactFor` keeping every seat's `deckList` when it is on. Verify with:
  - the information-boundary test both ways, with positive controls (a hand card leaked with the rule on, a deck list leaked with it off);
  - a test that existing saves replay unchanged.
- [x] 7.2 Add the lobby switch (remembered in settings) and a decklist panel per seat at the table when the rule is on. Verify in the running app, with a settings test, and with a test that a network peer sees other lists only when the rule is on.
- [ ] 7.3 Add the table outlook in `src/ai/outlook.ts` (design D17):
  - card roles from the effect summary, with unclassified cards listed by name;
  - hand chances, "unknown" when lists are hidden;
  - own intercept and wake counts;
  - reach, punish and the deterrence line.

  Verify with fixture tests pinning each figure, including the spec scenario (8 stealth cards among 37, hand of 7) and the rule-off case.
- [x] 7.4 Add `StrategistAgent` with `asyncAlways`: plan in `decideAsync` at the first own-turn decision (also when it has one option), check `signal.aborted` before adopting, and delegate to `IntentTactician`, with a sync `decide` using the current intent. Verify with stub-transport tests that:
  - there is one request per turn and zero between plans;
  - every planning request goes to the strategist role's model;
  - a single-option first decision still plans.
- [x] 7.5 Add re-plan triggers and the public-event summary from `masked.eventLog` since the last plan's event index (own minion burned or torpid, an oust, a referendum by another seat), plus the pool threshold and the per-round cap. Verify with one test per trigger, including a referendum called and settled between two decisions, and a cap test.
- [ ] 7.6 Add the table read in `src/ai/table-read.ts`: shape, JSON schema and validator, per-opponent notes plus the own game plan, and the key-card check against the lists (rule on) or public cards (rule off). The planning answer schema becomes `{ intent, tableRead }`. Verify with tests for a valid read, a partly invalid one, an unknown archetype and a hallucinated key card being dropped.
- [ ] 7.7 Add the planning-input builder: view, own `deckList`, every `deckList` when the rule is on, playbook, card texts sent once each, the public-event summary, the previous table read and the outlook. The tactician receives none of it. Verify with a boundary test over whole games checking every planning and consultation request, with the rule on and off and positive controls, and record the measured prompt size for five precons.
  - Step C (2026-12-14): the builder `src/ai/planning-input.ts` holds the view, the own deck as a SORTED composition, every list as counts when the rule is on, card texts once each and the public-event summary; the boundary test over whole games with the rule on and off and positive controls is `tests/ai/planning-input.test.ts`; measured size, rule on, 260-character texts, five precons: 40,648 to 43,397 characters. Still missing: the playbook, the previous table read and the outlook (7.6, 7.8, 7.9), and the consultation requests.
- [ ] 7.8 Keep the table read for the game: it passes into every plan and consultation, is logged as a comment line, and is discarded by `reset()`. Verify with tests that plan N+1's input holds plan N's table read, that a loaded save starts a fresh one, and that an undo past a reveal leaves no trace of it.
- [ ] 7.9 Add consultations (design D18):
  - the trigger rule (consequential decision classes, the unsure margin, the intent not settling it), with the gate first;
  - at most five candidates after safety, each with score and summary, plus the tactician's pick;
  - the answer schema with `intentUpdate`, ignoring answers outside the candidates;
  - a per-round cap, and the tactician's pick on failure.

  Verify with stub-transport tests for "act or stay back", a settled decision with no consultation, a gated decision, the cap, an answer outside the candidates, and an `intentUpdate`.
- [x] 7.10 Log each plan's and consultation's reason line and JSON as log comments, with the replay parser ignoring comments. Verify with a test that a strategist game replays from its log with zero LLM requests.
- [x] 7.11 Add failure fallback (timeout, invalid answer, provider error) to the tactician alone with a notice, and the strategist's `reset()`: cancel outstanding requests, discard late answers, and clear the intent, table read, counters and event cursor. Verify with tests for each failure path, an undo during planning, and an undo after planning that leaves no knowledge of the abandoned future.
- [x] 7.12 Add the strategist to the seat picker and settings, refused without a provider, with saved-game fallback to the tactician. Verify in the running app and with a settings test.
- [x] 7.12a Show the engine's state in the game panel (design D19): seat, engine, time, and thinking, waiting for a slot, busy provider or try N with the reason. Carry the states from the client through the bridge. Verify with a fake provider for each state, with a test that the words are the same for a reaction and a bleed and hold no provider text or key, and in the running app.
- [x] 7.12b Offer another engine after three failed tries on one decision, at once for a rejected key: try again, an engine from the list, or Balanced, for this seat or every bot seat on that engine. The game waits for the answer. Verify with stub-transport tests for each answer, the one-minute rule for a busy provider, four seats on one failing engine giving one offer, an undo while the offer is open, and no offer in a comparison or a trial.
- [x] 7.12c Give each bot seat its own strategist and tactician engine, chosen before the game and changeable from the game panel at any time. A model as tactician is the direct bot with the intent in its request. Keep the engines in saves and log every change. Verify with tests that a change in one layer leaves the other alone, that a save restores both, that a missing engine brings the offer before that bot's first decision, and that a game with changes replays with zero requests.
  - Step C (2026-12-14): done: a strategist and a tactician engine per bot seat before the game (`SeatEngines`, `SeatBot`), a model as tactician as the direct bot with the intent in its request, engines in saves and settings, one layer replaceable through `SeatBot.setStrategist` / `setTactician`. Still missing: changing from the game panel at any time, logging each change, the offer for a missing engine before that bot's first decision, and the replay-with-changes test (step D).
- [ ] 7.13 Auto-draft a playbook at game start for each strategist seat whose deck has none. The draft is stored as unreviewed with a notice. A failure or timeout starts the game without a playbook and says why. An outdated playbook is used as is with a notice and never redrafted. Verify with stub-transport tests for each path.
- [ ] 7.14 Finish `docs/ai-strategist-design.md`: triggers, input, outlook, consultations, table read, open decklists, fallback, the engine panel, and how to play against it. Add the open-decklists table rule beside the "AI sees only `redactFor`" line in `CLAUDE.md` "Owner decisions on record" (owner, 2026-12-07). Then bump the version and run the four green checks.

## 8. Playbook review after a game

- [ ] 8.1 Build a seat-perspective transcript of a finished game from its dev-server log: that seat's view-derived facts at each of its decisions, its own cards, public events and the outcome. Verify with a boundary test, with a positive control, that no card hidden from that seat appears.
- [ ] 8.2 Add the review request through the provider client with the playbook role's model. It returns amendments `{ field, change, reason }`, validated against the playbook shape, with off-deck card names dropped. Verify with stub-transport tests for a valid answer, an invalid field and an off-deck name.
- [ ] 8.3 Add the review screen. After a game with strategist seats it offers "review playbook" per seat and lists amendments with accept and reject per item. Accepted amendments update the playbook and count as owner edits; rejected ones change nothing. Two seats on one deck give two reviews against the one playbook. Verify with tests and in the running app.
- [ ] 8.4 Document the review in `docs/ai-strategist-design.md` (playbook section), then bump the version and run the four green checks.

## 9. The "second league" exam (integration)

- [ ] 9.1 If the owner has confirmed an exam set (task 3.4), score the strategist on the held-out exam puzzles with `--set exam --repeat 3`, compare it with the heuristic per category (fallback answers excluded), and record the result in `docs/ai-strategist-design.md`. Without a confirmed set, record the criterion as not applied. Then run the model trial with the full strategist on the chosen model and its first backup, and record that report too.
- [ ] 9.2 Run the blunder mass report with the strategist. Target: zero `blunder` hits per 100 seat-games. Record the result with its 95% upper bound.
- [ ] 9.3 Run paired, rotated 5-seat benches overnight on at least three precon archetypes, in four arms: strategist against Balanced with open decklists on; the same with them off; tactician plus playbook without any LLM against Balanced, to show what the LLM adds; and the direct bot of task 4.6, where the same model makes every choice, against Balanced. If the direct bot beats the strategist, report it to the owner, who decides which one becomes the playable bot. Record each margin with its 95% margin, per archetype.
- [ ] 9.4 The owner sets the threshold for exam criterion 3, and for 2 when it applies, from the baseline, plays games against the strategist, and the verdict is recorded.
- [ ] 9.5 Update the `CLAUDE.md` status and AI queue entry in place (file kept under 15 KB) and the pointer in `docs/ai-improvements-roadmap-2026-09-18.md`. Run the final `typecheck`, `test`, `vite build` and `simulate`.

## Workflow follow-up

- Archive the change after the owner has reviewed the exam results.
- Stage 4 (a planner with a learned value network as an offline strategist) is
  a separate change, proposed after this one is archived.
- Inferring opponents' decks when lists are hidden (precon recognition,
  designed earlier in this change) is a separate later change.
