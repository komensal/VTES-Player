# The strategist and the seat's two engines

OpenSpec change `boty-2-liga`, step C of the first playable version (tasks
7.4, 7.5, 7.10, 7.11, 7.12, and the seat part of 7.12c; design D7, D11; specs
`llm-strategist`, `bot-engine-panel`). What exists now. Outlook, table read,
playbook and consultations (7.6 to 7.9) are NOT built; the planning input has
no place for them yet and carries no stub.

## 1. Two layers per bot seat

```
SeatEngines { strategist: "none" | <engine>, tactician: "heuristic" | <engine> }
```

`none` and `heuristic` are reserved words, never engine names
(`src/ai/seat-engines.ts`). The pair lives in one place per seat, `SeatBot`
(`src/ai/seat-bot.ts`), with `engines` (what the seat uses now),
`setStrategist(name)` and `setTactician(name)`. A setter touches only its
layer: swapping the tactician keeps the strategist's plan, swapping the
strategist keeps the tactician's memory. Turning the strategist off cancels a
plan in flight and clears the intent.

`botAgentFor(seat, { engines })` (`src/ui/botagent.ts`) always returns a
`SafeAgent`:

| strategist | tactician | agent |
|---|---|---|
| none | heuristic | today's bot, a bare `HeuristicAgent` (or the neural / Ollama style) behind `SafeAgent`; no `SeatBot`, sync path |
| none | engine | `SeatBot` with a `DirectLlmAgent` (role `tactician`, `engine` set) |
| engine | heuristic | `SeatBot` with a `StrategistAgent` over an `IntentTactician` |
| engine | engine | `SeatBot`: a `StrategistAgent` over a `DirectLlmAgent` |

The neural and Ollama styles play themselves; under a strategist the
heuristic layer is Balanced (the new-game screen hides them in the tactician
select once a strategist is chosen).

## 2. The strategist (`src/ai/strategist-agent.ts`)

`asyncAlways`. At the first decision of the seat's own turn, also when it has
one option, `decideAsync` asks the strategist engine for a plan (one request:
role `strategist`, schema `INTENT_SCHEMA`), checks `signal.aborted` and its
own epoch, adopts the intent into its tactician, and delegates. Its sync
`decide` uses the intent in force, so batch runs work without a request.

Re-plan triggers (`src/ai/plan-events.ts`, read from `masked.eventLog` since
the last plan's event index, so an event that came and went between two
decisions still counts): own minion burned or sent to torpor, a seat ousted, a
referendum called by another seat, an opponent's blood hunt on a non-owned
diablerist, and the pool falling below `poolThreshold` (8). At most
`maxPlansPerRound` (3) plans per own turn. The first plan of a turn is not a
re-plan. A failed plan is not retried in the same round.

A reason that names a card in the bot's hand or a face-down vampire is replaced
at the table by "has made a plan for the round." (`namesHiddenCard`).
The reason line goes to the log as `<seat> (strategist): <reason>`; the intent
JSON goes as a comment line (`        ; plan <seat> round N ...`) that
`parseGameLog` skips, so a log replays with zero requests. The header gets an
`engines   Seat=strategist/tactician, ...` line when any seat uses a model.

## 3. The planning input (`src/ai/planning-input.ts`)

One JSON document: the seat's view, its own deck as a SORTED composition
(`{name, count}`; the raw `deckList.crypt` is in dealt order, whose first four
are the hidden uncontrolled region, and never reaches a prompt), every seat's
list as sorted counts only when `masked.openDecklists` is on, card texts once
each, and the public-event summary (lines naming a hidden instance id are
dropped). Another seat's hand is a count. The system prompt is plain English
(prey and predator, 1 VP and 6 pool for an oust, keep blockers for the
predator, do not spend pool below a safe level).

`tests/ai/planning-input.test.ts` plays whole games with the rule on and off
and checks every request built, with positive controls (a leaked opponent
hand card, the own crypt in dealt order). Measured size with the rule on and
a 260-character text per card name, five precons: 40,648 to 43,397
characters. `DirectLlmAgent`'s prompt never read a deck list, so it had no
crypt-order leak; the same walk covers it.

## 4. The tactician as a model

`DirectLlmAgent` with `engine`: role `tactician`, the engine named in the
request, and the intent in the prompt when one is in force. It still asks at
every choice with more than one option. With neither `engine` nor an intent,
its request and prompt are today's, byte for byte (the trials rely on it).
A failed decision is played by Balanced and a notice reaches the log.

## 5. Failure and rewinds

A failed plan (timeout, provider error, invalid or non-intent answer, a
throwing transport) leaves the tactician playing with no intent; the log says
why. `reset()` on the strategist cancels outstanding requests, drops late
answers (they throw `AbortError`), clears the intent, counters, event cursor
and outbox. Undo, restart and load call `reset()` through `resetAgents`.
Step D adds the offer to pick another engine.

Notices and log lines travel from a bot to the transport through
`BotLogEntry` (`src/ai/bot-log.ts`: `say`, `notice`, `comment`), drained after
each decision like the safety notices (`LocalTransport.drainBotLog`).

## 6. The new-game screen, saves, the table

- `src/ui/engines.ts` reads `llmBridgeStatus()` once, without blocking the
  lobby (`refreshEngines`); the Start button waits for it. The `default`
  engine whose label is just "default" shows the model's short name; paid
  engines are marked. With no bridge (static build), no provider, or no
  answer, model entries are absent and one sentence under the seats says why.
- Every bot seat has a Strategist select and a Tactician select; an "All
  bots" row sets both for every bot. The choice is remembered in
  `settings.botEngines` by the bot's place among the bots; default None +
  today's style.
- Saves carry `botEngines` per seat (omitted for a plain table). An old save,
  or a damaged entry, loads as None + heuristic. An engine this machine no
  longer has turns its layer off, with a line in the log (`seatBot`).
- The seat's label on the table ("Muse Ember + Balanced") comes from
  `LocalTransport.seatEngines()`, so only the host's own screen shows it.
- Hosted games: bots run only in the host's `LocalTransport`; a guest never
  builds an agent and never calls an engine.

## 7. Timeouts

No agent-side deadline: the strategist's and the tactician's requests set no
`timeoutMs`, the browser transport sets none on the fetch, and the bridge
sends a heartbeat every 20 seconds, so a four-minute silence and a 30-minute
client deadline are not cut by anything in the browser path. The pass clock
applies to human seats off turn only; there is no watchdog on a bot. While a
bot thinks, the table and cards can still be read and opened (only acting on
hand cards waits).

## 8. For step D

`SeatBot.engines`, `setStrategist`, `setTactician`, `seatBotOf(agent)`,
`enginesOf(agent)` and `LocalTransport.seatEngines()` say and change what a
seat uses now. Failures surface as `BotLogEntry` notices plus the counters
`fallbacks` and `lastError`. Asking a pending decision again is NOT built:
`stepAutomatic` is private on `LocalTransport` and step D needs a public
method. A none + heuristic seat is the bare plain bot, so promoting it to a
layered seat builds a fresh `IntentTactician` (its RNG restarts).

## 9. Step D: status, the offer, changing engines at any time

Tasks 7.12a-c; design D19; spec `bot-engine-panel`. Code: `src/ui/engine-desk.ts`
(`EngineDesk`, owned by `LocalTransport`, host only), `src/ai/bot-status.ts` (our
words), `src/ai/table-link.ts` (how a layer talks to the table),
`src/ui/engine-panel*.ts` (views and markup), `scripts/llm/client.ts` (tries).

- **One place counts tries.** `LlmChatRequest.maxTries` (3 at a table, set only by
  a layer that has a table link) makes the client give up after three failed
  tries across the whole request. Cut answers, timeouts, invalid answers, 5xx and
  dropped connections each count; refusals from a busy provider (429/503) count
  one try per minute (`BUSY_TRY_MS`). A rejected key, unknown engine, missing model
  (after the owner's backups), redirect or oversize answer ends the request at once.
  Without `maxTries` (trials, benches, comparisons) the client keeps its own limits
  exactly: a test pins 4 requests for a cut answer there, 3 at a table.
  An answer that is well formed but no move/plan is counted by the layer, which
  lowers `maxTries` on each repeat, so a decision never sees more than three tries.
- **Progress.** The client reports `slot` (waits of 1 s or more), `sent`, `busy`,
  `failed(code)` through `onProgress`. The bridge sends them as lines only when the
  request body says `"progress": true`: `{"progress":{...}}` per line, the result as
  the last line; otherwise the body is the old single JSON document. The browser
  transport reads the lines.
- **Status.** `EngineDesk.status()` is a state, an attempt, an error code, a seat, a
  layer and an engine name. The panel words are fixed (`stateWords`), the same for
  every decision. It never reads the decision, so it cannot name an option or a card.
  Whether it is planning or a single move is not shown. (A model request being made
  at all tells a table that the bot has more than one option; a plain bot's pause
  tells the same, and nothing here changes that.) The clock is one node ticked by
  `loop.ts` without a repaint.
- **The offer.** A layer's failed request calls `LayerLink.failed`, which opens the
  offer and never returns; the pending decision stays pending, so the game stops.
  An answer sets the layers (scope: this seat, or every bot seat whose same layer
  uses the same engine) and asks the same decision again (`LocalTransport.reask`:
  abort, then pump), so a late answer of the old request is dropped. While an offer
  is open `stepAutomatic` does nothing, so no other action restarts the request.
  Undo, restart and load close it (`closeOffer`/`newGame`); restart and load also
  forget which engines failed. A strategist plan cancelled this way is planned again
  (`redo`), not skipped as "already tried this round".
- **Change at any time.** The "Engines" button on a bot's mat opens the same choice
  for either layer. It applies from the next decision, or at once (cancel and re-ask)
  when that layer's request is in flight. A plain bot given a model is rebuilt as a
  layered bot with its playstyle. Each change is a note in the game log (a `-- ` line
  that `parseGameLog` ignores), so a game with changes replays with no request.
- **Missing engine.** `seatBot` no longer drops an engine this machine lacks: the seat
  keeps it and `holdForMissingEngine` raises the offer before that bot's first
  asked decision, with no request. `resolveEngines` stays as a pure helper, unused.
- **Host only.** Guests have a `PeerTransport`: no status, offer or control.
- Known limits: tries are shared across a request's backup models, so a backup is
  asked only when the primary's model is unavailable or its share of the deadline ran
  out; the "Balanced" button names the seat's playstyle when it is not Balanced.
