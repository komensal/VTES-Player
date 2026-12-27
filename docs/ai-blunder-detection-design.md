# Measuring blunders: observer, detectors, reports

OpenSpec change `boty-2-liga`, group 2 (specs: `bot-blunder-detection`).

The owner finds bot mistakes by playing and by reading logs. This stage
finds them by machine: a **passive observer** on the game runner, **ten
detectors** judged on what the deciding seat knew, a **mass report** per bot
kind (`npm run bots:report`), and a **post-game report** on a log the owner
played (`npm run bots:report -- --log <file>`). It measures; it never plays.
The first numbers are in `docs/ai-blunder-baseline-2026-12.md`.

## 1. The observer (`src/ai/observe.ts`, `src/ai/batch.ts`)

`runGame` and `runGameAsync` take an optional `GameObserver`
(`decision`, `outcome`, `end`) and a `GameContext` (`seed`, `setup`).

* `decision(rec)` is called **before** the choice is applied with a
  `DecisionRecord`: seat, decision seq, `commandIndex` (commands made before
  this one), the decision point and options, the option chosen, the seat's
  `view` and its `masked` state (`redactFor`, what a peer would be sent) and the
  live `commandLog`. `view` and `masked` share objects with the game, so an
  observer that keeps a record past the next choice must copy them.
* `outcome(out)` is called after the choice with the events it appended.
* `end(context, state)` is called once.

**Observing changes nothing.** Without an observer the loop is the loop it
was; with one, nothing the observer does reaches the game: it is handed the
objects the agent was handed, an exception it throws is caught and reported
beside the result (`GameResult.observerError`), and it draws nothing from the
game's RNG. `tests/ai/observe.test.ts` pins that `runBatch` output is
byte-identical with and without an observer, and a one-off comparison against
the pre-change `batch.ts` gave the same bytes.

A hit carries a **position**: setup, the command prefix and the seat. Replaying
the prefix (`history.replay`) makes the engine ask the same seat the same
question (tested).

`runGameAsync` is the twin for agents that answer through `decideAsync` (the
LLM bot). It uses `decideAsync` when a decision has more than one option, falls
back to `decide` on failure, and marks the record `fallback` when the agent
reports it (`agent.fallbacks` grew). Fallback decisions are counted in a column
of their own, never in the rates.

## 2. The detectors (`src/ai/detectors.ts`, `src/ai/blunder-observer.ts`)

**Judged on what the seat knew.** A detector reads the record's `view`,
`masked` state and options, nothing else. It cannot see another seat's hand,
and a hit is never "the opponent had a card that made this bad". Every
detector fires only if another option was on offer; a forced move is not a
decision. Severity is fixed per detector (`SEVERITY`), and only `blunder`
hits count towards the exam.

| Kind | Severity | Fires when |
|---|---|---|
| `vote-burns-own-minion` | blunder | the seat casts FOR in a blood hunt aimed at a minion it controls, and AGAINST (or anything else) was offered |
| `diablerie-own-vampire` | blunder | the seat diablerises a vampire it controls, with another option on offer |
| `self-oust` | blunder | the seat pays a pool cost that takes its own pool to 0, or votes FOR a referendum whose declared effect does, with a safe option on offer. Uses the shared `guardReason` of `src/ai/safety.ts` |
| `card-without-effect` | blunder | the seat plays a card that resolves, is not cancelled, was not answered by another seat's non-pass, and the one-ply comparison (§3) finds no difference from passing |
| `diablerie-likely-burns-diablerist` | suspicious | the seat diablerises another seat's vampire while the other seats' public votes (titles, vote-granting attachments on ready vampires) exceed its own (minus the diablerist's) |
| `permanent-never-used` | suspicious | a permanent's ability was on offer to the seat in at least 3 different turns and was never used (`PERMANENT_OFFER_TURNS`); a vampire's own granted action does not count |
| `pool-to-brink` | suspicious | the option leaves the seat's own pool at 1..2 (`BRINK_POOL`), a cheaper option was offered and its predator holds ready minions |
| `hunt-at-full-blood` | suspicious | a hunt that would gain 0 (or by a vampire at capacity), with another option on offer |
| `bleed-not-prey` | suspicious | a bleed (action or bleed card) aimed at a seat that is not the prey, with a pass on offer |
| `hopeless-block` | suspicious | a block against a bleed of at most 1 (`SMALL_BLEED`) where the blocker would be taken to torpor by the acting minion's strength (acting strength >= blocker blood) and could not do the same back (blocker strength < acting blood) |

The owner's sequence (own diablerie, then FOR the blood hunt on the
diablerist) fires `diablerie-own-vampire` and `vote-burns-own-minion`; both
are blunders (`tests/ai/detectors.test.ts`, played by a real engine).

The production bots sit behind `SafeAgent` (group 1), so the first three
rarely fire for a shipped bot; `--bare` takes the guard off to see what the
bot would do alone.

**Choices made inside the design's open space**, each tested: the brink is a
pool of 2 or less (3 fired on ordinary influence phases; see the baseline);
"small" bleed is 1; "several" turns is 3; one finding per kind per decision.

## 3. The one-ply comparison (`src/ai/one-ply.ts`)

`card-without-effect` asks: *is playing this card different from passing?*
Clone the masked state, apply the option, let every seat pass until the card's
play (near horizon) or the action in flight (far horizon) is over, then
compare with the same for `pass`, after taking the play's **footprint** out of
the play branch (its cost, the card moving to the ash heap, its replacement
draw). Bookkeeping keys (`IGNORED_KEYS`) are not compared; the hand is
compared as ids and hidden zones as sizes. Two horizons, because an effect
that lives on the action frame (a vampire that cannot block, a wake) is gone
once the action ends, and an effect that outlives the action is not yet
visible at the near horizon; a card is "the same" only if both agree.

Not judged (counted as unknown): plays whose option carries the effect tags
`wake`, `intercept`, `stealth`, `prevent`, `deny` (they matter only to what
another seat does next, which an all-pass simulation cannot know), `board` and
`search` (catch-alls whose effect may be in a hidden zone), and plays the
clone could not simulate. The report prints judged and unknown counts.

A hit is also confirmed at the end of the card's life: it must have resolved,
not been cancelled, no other seat answered with a non-pass in between, and
its real effect events must not be solely answer-dependent
(`ANSWER_DEPENDENT`).

**Event classification** (`src/ai/event-class.ts`). Every `GameEvent` type has
a role (marker, cost, move, draw, effect), checked at compile time to be
total, and an unknown type counts as an effect. A card's life runs from
`CardPlayed` to `CardResolved` (for an action card on to its `ActionResolved`
and the `ReferendumCalled` it caused). Events that are only the cost, the
card's own move or its replacement draw do not count as effects. A card whose
whole life had no effect event is listed as a **possible card defect** (not
fixed here) with seed and position.

## 4. The mass report (`src/ai/blunder-report.ts`, `scripts/bots-report.mts`)

```
npm run bots:report -- --games 240 --seed 1 --samples 5
npm run bots:report -- --games 240 --seed 1 --bare --json hits.json
npm run bots:report -- --kinds balanced,trained,neural --trained trained.json --neural neural.json
npm run bots:report -- --decks config/playtest-decks.json --seats 3 --kinds balanced,bruiser
```

Options: `--games` (default 40), `--seed` (1), `--seats` (4), `--max-turns` (60),
`--kinds` (balanced,bruiser,turtle,politician), `--decks precons|<file>`,
`--trained/--neural <file>`, `--bare`, `--samples N`, `--json <file>`.

Games are dealt `deal = floor(game / K)` and played K times (K = number of
kinds), the kinds rotating through the seats, so every kind plays every deal in
every seat. Agent seeds belong to the seat, so rotating kinds does not change
the dice. Output: hits per 100 **seat-games** (two seats of one kind in a game
are two seat-games) and per 1,000 decisions (choices with two or more
options), per kind and detector; the fallback column; judged/unknown one-ply
counts; the possible-card-defect list; samples. Same seed gives the same text
(no timings in it). A game that ends in an error is reported with the seed
that reproduces it and the exit code is 1.

## 5. Logs and profile files

**One game per log** (`src/ui/gamelog.ts`, `src/ui/transport.ts`). The header
is written at the first observation, not on construction, so it can name who
plays each seat: `bots      Alice=human, Bob=bruiser`. The transport holds the
first write one microtask when asked (`deferLog`) because the shell seats the
bots after constructing it. Loading a different game (`history.load` with a
different setup) closes the old log with a note and opens a new one (`newLog`);
an undo after `GAME OVER` reopens the log. A log without a `bots` line (every
log written so far) is read as kind `unknown`.

**Reading a log** (`src/ui/gamelog-parse.ts`): the setup, the decisions in
order, the `bots` line, and `~~ rewound to decision N ~~` markers, each of which
cuts the decision list back to N.

**Profile files** (`src/ui/profile-file.ts`). AI Training Lab buttons
"Download profile JSON" write the saved trained weights and the saved neural
model as plain JSON, exactly as stored. `--trained` / `--neural` read them
back through the same cleaning as a saved profile (clamped, safety signs
enforced).

## 6. Post-game report (`src/ui/log-report.ts`)

```
npm run bots:report -- --log logs/<file>.log
npm run bots:report -- --log logs/<file>.log --include-human
```

Replays the log (rewinds honoured) through `runGame` with the log's own
decisions, judges the **bot seats** with the same observer, and prints each
hit in turn order with the table's narration and the seat's kind. Human seats
are not judged unless `--include-human`. A log with no `bots` line judges all
seats as `unknown` and says so. If the engine no longer accepts the log's
decisions (a log written by an older engine), the report says where the replay
stopped and how many decisions it covered, and does not pretend to have judged
the whole game.

## 7. Tests

`tests/ai/observe.test.ts`, `event-class.test.ts`, `detectors.test.ts`,
`one-ply.test.ts`, `blunder-report.test.ts`, `profile-file.test.ts`;
`tests/ui/gamelog-bots.test.ts`, `tests/ui/log-report.test.ts`. Every detector
has a positive and a negative control; the report tests pin reproducibility and
the seat-game rule.
