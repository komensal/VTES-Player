# Bot blunder baseline, December 2026

First measurement with the blunder detectors of `docs/ai-blunder-detection-design.md`
(OpenSpec change `boty-2-liga`, task 2.9), at platform version 0.14.84.

## What was run

```
npm run bots:report -- --games 240 --seed 1 --samples 8 --json hits.json
npm run bots:report -- --games 240 --seed 1 --bare --samples 8 --json hits-bare.json
```

* 240 games, seed 1 (deals use seeds 1..60, each deal played 4 times, one
  rotation of the kinds per game), 4 seats, preconstructed decks cycled
  (28 playable decks), maximum 60 turns.
* Kinds: Balanced, Bruiser, Turtle, Politician, each in 240 seat-games
  (~17,000 decisions with two or more options each).
* Once behind the shared safety layer (the shipped configuration) and once
  `--bare`. The two runs are **identical**: the heuristic bots already avoid the
  moves the safety layer forbids, so the layer never had to act. (The layer is
  covered by its own tests, group 1.)
* **Not measured, not available here:** the trained heuristic profile, the
  neural model and Ollama. No profile file was available and no local model was
  running, and no number below is estimated for them. When a profile is
  downloaded from the AI Training Lab, run the same command with
  `--kinds balanced,trained,neural --trained <file> --neural <file>`.

## Hits per 100 seat-games

| Detector | Severity | Balanced | Bruiser | Turtle | Politician |
|---|---|---:|---:|---:|---:|
| vote-burns-own-minion | blunder | 0.00 | 0.00 | 0.00 | 0.00 |
| diablerie-own-vampire | blunder | 0.00 | 0.00 | 0.00 | 0.00 |
| self-oust | blunder | 0.00 | 0.00 | 0.00 | 0.00 |
| card-without-effect | blunder | 6.25 | 6.25 | 6.25 | 6.25 |
| diablerie-likely-burns-diablerist | suspicious | 0.00 | 0.00 | 0.00 | 0.00 |
| permanent-never-used | suspicious | 29.58 | 31.67 | 35.00 | 33.75 |
| pool-to-brink | suspicious | 22.92 | 29.58 | 16.25 | 8.75 |
| hunt-at-full-blood | suspicious | 0.00 | 0.00 | 0.00 | 0.00 |
| bleed-not-prey | suspicious | 0.00 | 0.00 | 0.00 | 0.00 |
| hopeless-block | suspicious | 12.50 | 10.00 | 11.67 | 8.33 |

Per 1,000 decisions: card-without-effect 0.84-0.92, permanent-never-used
4.1-4.7, pool-to-brink 1.2-4.3, hopeless-block 1.1-1.7. Blunders (the exam's
count): 6.25 per 100 seat-games for every kind. Fallback decisions: none (no
LLM kind). The one-ply comparison judged 2,300 plays and could not simulate 268
(10%).

The four kinds show the same `card-without-effect` rate because the same deals
are played in every seat by every kind and the hits come from the same deck
cards (below): the rate measures the decks and the engine as much as the kind.

## Reading the zeros

The three guard blunders are 0 for every kind with and without the guard: the
four heuristic kinds do not diablerise their own vampires, vote to burn their
own minion or empty their own pool. That is the expected result and the
reference point for the LLM and neural kinds, which have no such habit built
in. The three suspicious detectors that read 0 (`diablerie-likely-burns-diablerist`,
`hunt-at-full-blood`, `bleed-not-prey`) are not broken: each has a positive
control in `tests/ai/detectors.test.ts`; the bots simply never do these
things at this table. They are the ones to watch for in other kinds.

## Samples and judgement

Hits were replayed from their position and read (up to 8 per detector, a spread
of seeds). "True" means the move was what the detector says; "weak" means it was
true but a human might do it.

* **card-without-effect (blunder).** 56 of 60 hits are **Cats' Guidance**,
  played in the effects window of an action by a vampire that was *already
  unlocked* (7 of 7 samples read in detail: the card says it is for "a locked
  vampire who has blocked, after block resolution"). True: the play does
  nothing. It is also a **possible engine/card defect**: the option is offered
  to an unlocked vampire that has not blocked. The remaining 4 are **Freak Drive**
  played after an action resolution with no visible change (not verified; may
  be a hidden-zone or answer-dependent effect). Before the one-ply comparison was
  given its second horizon and the families it cannot weigh, this detector
  fired 100 per 100 seat-games, almost all false: Seduction, The Sleeping Mind
  (they act on the action in flight), Wake with Evening's Freshness, On the Qui
  Vive, Rat's Warning, Family Gathering. Those are now either seen by the
  comparison or not judged.
* **pool-to-brink (suspicious).** At the first threshold (pool left at 3 or
  less) this fired 82-88 per 100 seat-games and 5 of 6 samples were a routine
  one-pool influence transfer at pool 4: weak or false. The threshold is now 2
  (`BRINK_POOL`), giving the table above. All 6 samples at the new threshold
  are the same move: "move the top crypt card to the uncontrolled region" (the
  crypt draw, paid in pool) taken at pool 3 or 2, leaving 1-2 while the
  predator held ready minions, with a cheaper option on offer. True to the
  detector's condition and worth a look; whether it is a blunder depends on the
  predator's actual threat, so it stays suspicious.
* **hopeless-block (suspicious).** 6 of 6 samples true: 0 or 1 blood
  blockers (some already at 0 blood) stopping a bleed of 1 from an acting vampire
  that takes them to torpor and cannot be hurt back. Weak in the sense that a
  bot with nothing else to lose may do it; true as a pattern.
* **permanent-never-used (suspicious).** Dominated by Powerbase: Montreal (107),
  Haven Uncovered (68), The Rack (34), Powerbase: Los Angeles (29), Anarch Revolt
  (28). 6 of 6 samples true to the letter (offered in 3 or more turns,
  never taken). Whether it is bad play depends on the ability (a burn or
  steal that costs the bot something): a list to read, not a score. A vampire's
  own granted action was counted at first (Lenelle, Mambo of Birmingham) and
  is now excluded as not a permanent.

## Possible card defects (for `weryfikacja-zasad-i-kart`; none fixed here)

Cards that resolved with no effect event at all, 42 cards in this run (the full
list with counts and first positions is printed by the report). The largest:
Hunger of Marduk (107 plays), Quickness (67), Carrion Crows (61), Immortal
Grapple (60), Consign to Oblivion (35), Seduction (34), Taste of Vitae (28),
Tribute to the Master (24), Daring the Dawn (23), Monstrous Form (22), The
Sleeping Mind (20), Unleashing the Bestial Soul (20), Night Terrors (19),
Stygian Shroud (18), Sudden Reversal (16). Many of these may legitimately act
only through a state the engine does not announce as an event (a modifier on a
combat or an action in flight, a card that only matters when answered); the list
is a place to start reading, not a verdict. Two are worth a look first:

* **Cats' Guidance** is offered to, and played by, an unlocked vampire that has
  not blocked (above).
* **Hunger of Marduk** and **Immortal Grapple** (combat cards whose text
  gives a strike or removes strikes) were played in 107 and 60 cases with no
  event, which is where a real defect would hide.

## What this baseline is for

It is a first reading, not a verdict. The kinds do not differ on
`card-without-effect` (it is the cards), and the zero columns say the guards
hold. Rerun the same two commands after any change to a bot, with the same
seed, to compare like with like: same seed gives the same text.
