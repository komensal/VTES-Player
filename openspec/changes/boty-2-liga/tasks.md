# Tasks

Every group ends green: `npm run typecheck`, `npm test`, `npx vite build` and
`npm run simulate` pass, and `PLATFORM_VERSION` plus `package.json` are bumped
+0.0.1 (CLAUDE.md "Version numbering"). Source is edited with file-editing
tools only.

## 1. Stage 0a — One safety layer for every bot

- [ ] 1.1 Add the shared guard predicate in `src/ai/safety.ts`. It covers own-vampire diablerie, votes FOR a referendum that burns an own minion (including a blood hunt on the own diablerist), and an option whose cost reduces own pool to 0. Verify with `tests/ai/safety.test.ts`: one positive and one negative control per rule, including another seat's torpid vampire and a directed grant offering only "for".
- [ ] 1.2 Add the `SafeAgent` wrapper. It filters guarded options when an unguarded one exists, checks the returned id, replaces a guarded answer with the best unguarded one by heuristic score, emits a log notice, and still resolves when every option is guarded. Verify with stub-agent tests for: replaced answer, notice emitted, forced choice resolves, and `decideAsync` passthrough.
- [ ] 1.3 Route the heuristic's own-diablerie and own-burn-vote special cases, and `MlAgent`'s `allowed[]` filter, through the shared predicate. Verify that the existing `tests/ai/heuristic.test.ts`, `ml-agent.test.ts` and `vote-scoring.test.ts` stay green unchanged.
- [ ] 1.4 Wrap every bot built by `botAgentFor`, and by the bench, batch, AI Lab and bot-comparison factories, in `SafeAgent`. Verify with a test that puts one guarded position to every bot kind (all playstyles, trained, neural, and Ollama with a stub transport) and asserts none chooses the guarded option.
- [ ] 1.5 Add `SAFETY_SIGNS` to the tuner: enforce it in `randomWeights` and `mutate`, and clamp a loaded tuned profile in settings parsing. Verify with tests that 10,000 seeded mutations keep `voteBurnMyMinion < 0`, and that a saved profile with `+5` loads as a penalty.
- [ ] 1.6 Run the safety control `npm run bench` with `SafeAgent(Heuristic)` against `Heuristic`, 80 deals on 5 seats. Verify the gap is 0.000, and record the run in `docs/ai-safety-guards-design.md`, which also documents the rules and the decorator.
- [ ] 1.7 Note in `docs/ollama-bots.md` that the shared safety layer now applies to the Ollama bot, then bump the version and run the four green checks.

## 2. Stage 0b — Blunder detectors and reports

- [ ] 2.1 Add the `DecisionRecord` / `OutcomeRecord` types and an optional `observer` to `runGame`, plus an async twin `runGameAsync` for `decideAsync` agents. Verify with tests that the observer sees every decision with the seat's masked state, and that `runBatch` output is byte-identical with no observer.
- [ ] 2.2 Add the event classification (bookkeeping vs effect, unknown counts as effect). Verify with a test over every `GameEvent` type that each is classified, and that an unknown type reads as an effect.
- [ ] 2.3 Implement these detectors, each with a stable kind and severity: `vote-burns-own-minion`, `diablerie-own-vampire`, `diablerie-likely-burns-diablerist`, `pool-to-brink`, `hunt-at-full-blood`, `bleed-not-prey`, `hopeless-block`. Verify with `tests/ai/detectors.test.ts`: a positive and a negative control per detector, and the owner's sequence (own diablerie then a FOR vote) triggers both.
- [ ] 2.4 Implement `card-without-effect` (excluding plays another seat responded to) and `permanent-never-used`, and list inert cards as possible card defects. Verify with controls: a modifier that changed nothing is flagged, a countered card is not, and a card with zero effect events lands on the defect list.
- [ ] 2.5 Add `npm run bots:report` for mass games: games, seed, decks and kinds options, seat rotation, and hits per 100 games and per 1,000 decisions per kind and detector. Verify that two runs with the same seed print identical reports, using a test on a small run.
- [ ] 2.6 Add "download profile JSON" for trained weights and the neural model in the AI Training Lab, and `--trained` / `--neural` file options in the report CLI. Verify by loading a downloaded profile in a CLI run.
- [ ] 2.7 Add a `bots` line to the game log header in `src/ui/gamelog.ts`, naming each seat as human or bot kind (with the model for LLM kinds). Make the parser read an absent line as `unknown`. Verify with tests on a new header and on the existing `logs/` file format.
- [ ] 2.8 Add the post-game report `npm run bots:report -- --log <file>`. It replays the log, lists bot-seat hits in turn order with narration and bot kind, and excludes human seats unless `--include-human` is given. Verify with a fixture-log test, then run it on one of the owner's logs in `logs/`.
- [ ] 2.9 Run the baseline over the existing kinds: Balanced, Bruiser, Turtle, Politician, plus trained, neural and a small Ollama sample when available. Record it in `docs/ai-blunder-baseline-2026-12.md`, and list possible card defects for `weryfikacja-zasad-i-kart`.
- [ ] 2.10 Write `docs/ai-blunder-detection-design.md`: detectors, severities, the "judged on what the seat knew" rule, and exact commands for the owner. Then bump the version and run the four green checks.

## 3. Stage 0b — Position puzzles

- [ ] 3.1 Add the puzzle format, loader and runner in `src/ai/puzzles/`. The runner uses the normal decision path and the masked view, matches accepted and forbidden option-id prefixes, and reports stale puzzles. Verify with tests for every matching rule and every stale cause: diverged replay, other seat, no prefix offered.
- [ ] 3.2 Add puzzle extraction from `blunder` hits (`--extract-puzzles`), writing JSON to `tests/ai/puzzles/`. Verify with a test that an extracted puzzle replays to the same seat and decision, with the chosen option forbidden.
- [ ] 3.3 Write the first fixture puzzles: at least 5 each in defence, pool, tempo, cards and table, each with a plain-language description. Verify with a test that every fixture builds and offers its accepted options.
- [ ] 3.4 Present the fixture puzzle descriptions to the owner (a list in `docs/ai-puzzles.md`), apply the corrections, and record the owner's confirmation.
- [ ] 3.5 Add the baseline ratchet `tests/ai/puzzles.test.ts` plus `tests/ai/puzzles/baseline.json`. It runs the local kinds, fails only on a previously passing puzzle, and never fails on a stale one. Verify that `npm test` passes offline with no LLM configured.
- [ ] 3.6 Add `npm run bots:puzzles -- --kind <kind> --repeat <k>`, reporting pass, fail and stale per category and severity, with a failure list. Document it in `docs/ai-puzzles.md`, then bump the version and run the four green checks.

## 4. Stage 1 — LLM provider bridge and model probe

- [ ] 4.1 Add the provider client `scripts/llm/client.ts`, covering:
  - OpenAI chat completions, with JSON-schema `response_format` and a remembered downgrade after HTTP 400;
  - reasoning-text stripping and bounded retry of malformed answers;
  - a timeout, a token bucket per `(baseURL, model)`, and 429 `Retry-After`.

  Verify with stubbed-fetch unit tests (no network) for each path, including two models keeping independent budgets.
- [ ] 4.2 Load the configuration from `.env.local` (`VTES_LLM_BASE_URL`, `VTES_LLM_MODEL` as the default, optional `VTES_LLM_MODEL_STRATEGIST` and `VTES_LLM_MODEL_PLAYBOOK`, `VTES_LLM_API_KEY`, `VTES_LLM_RPM`, `VTES_LLM_TIMEOUT_MS`, no `VITE_` prefix). Resolve each request's model from its role, and add `.env.local` to `.gitignore`. Verify with tests that a role without its own model uses the default, that the key never appears in any response, error or log line, and that `git check-ignore .env.local` succeeds.
- [ ] 4.3 Add the Vite middleware `/__vtes_llm/*` (`apply: "serve"`, loopback-only) for chat and connection test. Verify with a test that refuses a non-loopback request, and confirm the `npx vite build` output contains no bridge route.
- [ ] 4.4 Add settings for provider status (configured yes/no), a model-name override per role (strategist, playbook) and a connection-test button that reports each role's model. LLM kinds show as unavailable in the static build. Verify in the running app that a wrong playbook model is reported unavailable while the strategist model is reported available.
- [ ] 4.5 Add usage counters per role and model (requests, failures, retries, mean latency, tokens when reported), shown in puzzle and probe reports and in bot comparison. Verify they appear in a stubbed puzzle run report.
- [ ] 4.6 Add a per-decision LLM puzzle agent for probing only. It uses the same card-text and rules context as the Ollama agent, wrapped in `SafeAgent`. Verify with a stub-transport test.
- [ ] 4.7 Add `npm run bots:probe -- --role strategist --models a,b --repeat 3`, printing one row per model (pass rate per category, failure rate, latency) and the recommended model for the role. Verify with a stub-transport test of the output shape and the recommendation.
- [ ] 4.8 Write `docs/llm-provider-setup.md` (step by step for the owner: get a key, create `.env.local` with the default and per-role models, run the connection test, run the probe). In `docs/ollama-bots.md`, replace the "no cloud request" sentence with the opt-in rule and what a provider receives. Then bump the version and run the four green checks.
- [ ] 4.9 Gate: run the strategist-role probe on the owner's candidate models against the heuristic's puzzle baseline, and record the results and the chosen strategist model in `docs/llm-provider-setup.md`. The owner decides go or no-go for groups 6–9. Verify that the decision and the chosen model are recorded.

## 5. Stage 2 — Turn intent, tactician and the "changes nothing" gate

- [ ] 5.1 Add the intent definition in `src/ai/intent.ts`, generating both the LLM JSON schema and a hand-written validator that drops invalid fields. Verify with tests for a valid intent, a partly invalid one and an unknown value.
- [ ] 5.2 Resolve intent references against the seat's view at use time. Verify with tests that a burned minion and an unseen card are dropped, and the rest still applies.
- [ ] 5.3 Add the `IntentTactician` overlay (posture via playstyle overlay, reserve, actors, avoid/hold, block policy, influence target, politics), always under `SafeAgent`. Verify with one scenario test per spec requirement in `bot-turn-intent`, including "reserve stays unlocked and can block".
- [ ] 5.4 Add intent lifetime: in force until the seat's next turn start or a replacement. Verify with a test that an expired intent changes no decision.
- [ ] 5.5 Add the empty-intent control. Verify with a trace test that the tactician with no intent matches the heuristic's decisions, and with a bench run showing 0.000.
- [ ] 5.6 Add the "changes nothing" gate: material fingerprint against the pass branch on the masked state, permanents count as a change, and the playbook cycling exception. Verify with tests that an irrelevant out-of-turn reaction passes with zero LLM requests and a no-effect modifier is not played. Bench it against the control before enabling by default, and record the numbers.
- [ ] 5.7 Smoke-test hand-written intents on puzzles and a short bench, showing the overlay changes outcomes (for example, a reserve blocker survives a predator's bleed). Record this in `docs/ai-turn-intent-design.md`.
- [ ] 5.8 Finish `docs/ai-turn-intent-design.md` (schema, overlay table, gate), then bump the version and run the four green checks.

## 6. Stage 3 — Deck playbooks

- [ ] 6.1 Add the playbook shape and validator in `src/ai/playbook.ts`, dropping names that are not in the deck and surfacing a warning. Verify with tests for a valid playbook, a misspelled card and an invalid archetype.
- [ ] 6.2 Add the deck content hash and the outdated mark when contents change. Verify with tests that the hash is stable under list order and changes when a card is added.
- [ ] 6.3 Add playbook drafting through the provider client with the playbook role's model, sending only the deck list and its card texts. Verify with a stub-transport test that the request goes to the playbook role's model and holds no other seat's data.
- [ ] 6.4 Extend `npm run bots:probe` with `--role playbook`: draft playbooks for three reference precons per candidate model, report the schema-valid rate, dropped card names and drafting time, and name the recommended model. The owner confirms the playbook model, recorded in `docs/llm-provider-setup.md`. Verify with a stub-transport test of the report, then a real run.
- [ ] 6.5 Add playbook storage: precons under `config/playbooks/` via a dev endpoint on the owner's save, saved decks in local storage, and confirmation before overwriting an edited playbook. Verify with storage tests and a confirmation test.
- [ ] 6.6 Add the playbook view and editor in the UI. Verify in the running app that an edit survives a restart.
- [ ] 6.7 Make the tactician use the crypt priority for influence and the hold list without any LLM, with the playbook's default posture taking over from `deckPlaystyle`. Verify with tests, and confirm that a deck without a playbook matches today's decisions.
- [ ] 6.8 Draft playbooks for three precons of different archetypes with the confirmed playbook model. The owner reviews and corrects them, and the reviewed files are committed under `config/playbooks/`.
- [ ] 6.9 Document playbooks in `docs/ai-strategist-design.md` (playbook section), then bump the version and run the four green checks.

## 7. Stage 3 — LLM strategist

- [ ] 7.1 Add `StrategistAgent`: plan in `decideAsync` at the first own-turn decision, and delegate to `IntentTactician`, with a sync `decide` using the current intent. Verify with stub-transport tests that there is one request per turn, zero requests between plans, and that every planning request goes to the strategist role's model.
- [ ] 7.2 Add re-plan triggers from view diffs (own minion burned or torpid, oust, pool threshold, a referendum by another seat) and the per-round cap. Verify with one test per trigger and a cap test.
- [ ] 7.3 Add the table read in `src/ai/table-read.ts`: shape, JSON schema and validator, per-opponent notes plus the own game plan. The planning answer schema becomes `{ intent, tableRead }`. Verify with tests for a valid read, a partly invalid one, and an unknown archetype being dropped.
- [ ] 7.4 Add the planning-input builder: view, own `deckList`, playbook, visible card texts, a public-event summary built from view diffs, and the previous table read. Verify with a boundary test over whole games checking every planning request, with a positive control that a leaked card is caught.
- [ ] 7.5 Keep the table read for the game. It passes into every plan, is logged as a comment line, and is rebuilt from the public state at the first plan after a save is loaded. Verify with a test that plan N+1's input holds plan N's table read, and that a loaded save starts a fresh one.
- [ ] 7.6 Add precon recognition behind the `botsRecognisePrecons` setting (off by default). It covers:
  - a pure precon-list source the AI can import, shared with `preconDeck()`;
  - a matcher over each seat's public cards that respects copy counts and requires exactly one fit plus a minimum number of revealed cards;
  - dropping a suspicion on the first contradicting card;
  - labelling the list as a guess in the planning input.

  Verify with tests for a unique match, an ambiguous match, a contradiction, the setting off, and a boundary positive control that leaks a real deck list.
- [ ] 7.7 Log the intent's reason line and its JSON as a log comment, with the replay parser ignoring comments. Verify with a test that a strategist game replays from its log with zero LLM requests.
- [ ] 7.8 Add failure fallback (timeout, invalid answer, provider error) to the tactician alone with a notice, and cancellation of outstanding plans on rewind or undo. Verify with tests for each path, including discarding a late answer.
- [ ] 7.9 Add the strategist to the seat picker and settings, refused without a provider, with saved-game fallback to the tactician, and the precon-recognition switch. Verify in the running app and with a settings test.
- [ ] 7.10 Auto-draft a playbook at game start for each strategist seat whose deck has none. The draft is stored as unreviewed with a notice. A failure or timeout starts the game without a playbook and says why. An outdated playbook is used as is with a notice and never redrafted. Verify with stub-transport tests for each path.
- [ ] 7.11 Finish `docs/ai-strategist-design.md`: triggers, input, table read, precon recognition (including the owner's extension of the 2026-09-06 ruling), fallback, and how to play against it. Then bump the version and run the four green checks.

## 8. Playbook review after a game

- [ ] 8.1 Build a seat-perspective transcript of a finished game from its dev-server log: that seat's view-derived facts at each of its decisions, its own cards, public events and the outcome. Verify with a boundary test, with a positive control, that no card hidden from that seat appears.
- [ ] 8.2 Add the review request through the provider client with the playbook role's model. It returns amendments `{ field, change, reason }`, validated against the playbook shape, with off-deck card names dropped. Verify with stub-transport tests for a valid answer, an invalid field and an off-deck name.
- [ ] 8.3 Add the review screen. After a game with a strategist seat it offers "review playbook" and lists amendments with accept and reject per item. Accepted amendments update the playbook and count as owner edits; rejected ones change nothing. Verify with tests and in the running app.
- [ ] 8.4 Document the review in `docs/ai-strategist-design.md` (playbook section), then bump the version and run the four green checks.

## 9. The "second league" exam (integration)

- [ ] 9.1 Score the strategist on the puzzles with `--repeat 3`, compare it with the heuristic baseline per category, and record the result in `docs/ai-strategist-design.md`.
- [ ] 9.2 Run the blunder mass report with the strategist on a small sample. Target: zero `blunder` hits. Record the result.
- [ ] 9.3 Run a paired 5-seat bench overnight, strategist against Balanced, on at least three precon archetypes, with precon recognition off and then on, and record the margins of both.
- [ ] 9.4 The owner sets the thresholds for exam criteria 2 and 3 from the baseline, plays games against the strategist, and the verdict is recorded.
- [ ] 9.5 Update the `CLAUDE.md` status and AI queue entry in place (file kept under 15 KB) and the pointer in `docs/ai-improvements-roadmap-2026-09-18.md`. Run the final `typecheck`, `test`, `vite build` and `simulate`.

## Workflow follow-up

- Archive the change after the owner has reviewed the exam results.
- Stage 4 (a planner with a learned value network as an offline strategist) is
  a separate change, proposed after this one is archived.
