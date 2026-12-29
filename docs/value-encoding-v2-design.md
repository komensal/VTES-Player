# Value network: encoding v2, card-content vectors and the tournament deck mix

Owner requests 2026-12-29: "dostrzykiwać informacje o treści kart … embedowanie", "dodaj ten embedowany wektor
przed 14h treningiem", "zwiększyć pulę decków", "dobrać więcej turniejowych … różnych klanów". Status: design,
written before code (CLAUDE.md, owner decisions); build follows without waiting for review.

## 0. What already exists (checked in the tree, 2026-12-29)

- `ENCODING_VERSION = 1` (`src/ai/value/encode.ts`): five seat-relative slots × eight zones, one entity per
  card (vocabulary index + 6 attached + 6 small integers), 12 scalars per slot, 3 global scalars.
- **Card traits already exist** (`src/ai/value/card-traits.ts`, `TRAITS_VERSION = 1`, since generation 3,
  `docs/value-network-design.md` §11 V4): a fixed vector per card read from the printed card (types, clans,
  disciplines, costs, capacity, group, votes, title, regex keywords such as +bleed/+stealth/+intercept/+strength).
  Training uses `emb[c] + T(traits[c])`; the export folds it into `emb`, so inference is unchanged.
- Self-play decks (`scripts/value/tables.ts` `DeckPool`, `config/value-mix.json`): 92% the 32 playable precons,
  8% snapshot positions. The owner's builds and tournament lists are absent.

So "content" is not new; what is missing is (a) content the regexes cannot read, (b) the table state around the
cards, (c) decks like the ones people actually play.

## 1. Card-content vectors (traits v2)

`emb[c] + T(traits_v2[c])`, the same folding as v1, so the model file format and the TypeScript model stay
unchanged and nothing new runs at inference (the browser stays model-only, milliseconds).

`traits_v2 = [traits_v1 | engine | text]`:

1. **engine** — what the card DOES in our engine, read from its `CardSpec` (`src/cards/effects/cards.ts`):
   multi-hot over effect kinds per mode (bleed/stealth/intercept bonus, strike kinds and damage, maneuver,
   press, additional strike, dodge, prevent, votes, pool/blood gain, burn, unlock, untap, combat ends, …),
   with discipline level (basic/superior) as two blocks. Bespoke handlers with no spec get the zero block plus
   a `bespoke` flag (traits v1 and the text block still describe them). Derived by a script, written to the
   run folder like `card-traits.json`; deterministic, registry + specs only.
2. **text** — a sentence embedding of the printed card text from a small open model run **locally** once
   (GPU if present, CPU otherwise), reduced by PCA to 32 dimensions fitted on the whole registry. Stored as
   `data/value/card-text-embed-v1.json` with the model name, its SHA, the PCA matrix and one row per registry
   card. No network call at training or play time; no paid service. If the local model cannot be installed,
   the block is omitted and recorded (traits v2 = v1 + engine), never silently.

Bump `TRAITS_VERSION` to 2. A model trained with v1 traits keeps loading (the folded `emb` is what it ships).

## 2. Encoding v2 (more of the table)

`ENCODING_VERSION = 2`; version 1 stays readable and its tests stay (binding owner rule). Added, all from
`redactFor(state, seat)` only (the information boundary is the whole point; `information-boundary.test.ts`
extended for every new field, negative space first):

- **live frame** scalars: is there an action (kind, acting slot, target slot, stealth − intercept, step),
  a combat (round, range, strike round, presses each side, each side's chosen strike kind once public), a
  referendum (votes for/against so far, our votes available);
- **edge** holder slot; **turn** position (whose turn, phase index, our place in the order);
- per-entity: corruption, stun/torpor counters, and the "locked" flag for permanents (cards in play);
- per-slot: votes available, titled count, cards played this turn (public count).

The entity table and the slot layout are unchanged otherwise, so the network shape changes only in the scalar
width and two entity features.

### 2.1 The replay buffer, and two encodings at once (decided 2026-12-30)

Shards store ENCODED positions (`s` scalars, `e` entities), not game states, so no v1 shard can be re-encoded as
v2. Consequences, and the plan:

- `encodePosition(state, seat, version = ENCODING_VERSION)` encodes either version; v1 output stays byte for byte
  what it is today (a parity test pins it on recorded positions).
- Gen-12 self-play is still DRIVEN by the v1 champion/generator (the planner reads the model's own `encoding`),
  while the recorder writes BOTH encodings per position (`s`/`e` for v1, `s2`/`e2` for v2). The v1 replay buffer
  keeps growing, so a v1 generation stays possible, and gen-12 trains on v2 from its own games only.
- A v2 model therefore starts with ~20k games of data instead of ~200k. If its validation error is worse than
  gen-11's, gen-13 doubles the v2 data (two runs of v2 shards) before any verdict on the encoding itself.
- The trainer reads `encoding` from the shard meta and picks `s`/`e` or `s2`/`e2`; mixing versions in one run is
  refused.

## 3. The deck mix (self-play)

New `generation0.decks` sources with shares (config, not code):

| Source | Share | Notes |
|---|--:|---|
| `twda` | 0.40 | `data/decks/twda.json` (KRCG, VEKN TWDA, downloaded with the owner's yes 2026-12-29). Only decks whose every card is supported (4,620 of 4,736). |
| `owner` | 0.10 | `data/decks/owner-decks-*.json` (the "Export all decks" file). |
| `logs` | 0.10 | distinct decks from `logs/*.log` SETUP lines. |
| `random` | 0.20 | generated: one crypt group of a clan (or a discipline), library drawn from cards whose requirements that crypt meets, construction rules kept. |
| `precons` | 0.20 | as today. |

**Balancing TWDA.** Key = (main crypt disciplines, dominant library profile: bleed / stealth / rush /
politics / wall / masters / allies). A key draws at most its fair share, so 2022–26 Gangrel (13.8% of recent
wins) cannot crowd out the rest. Year weight favours 2020–2026; tournament size is a mild weight. A fixed 10%
of TWDA decks (by hash) is **held out** from self-play and used only by the bench, to measure play against
lists never seen in training.

Private data (owner decks, logs, TWDA copy) stays in `data/` and is never committed (`.gitignore`); the run
folder records the file SHAs so a run is reproducible on this machine.

## 4. Order and gates

1. engine traits + text embedding (script, tests: deterministic, PAD row zero, unseen cards non-zero);
2. encoding v2 + boundary tests; v1 tests untouched;
3. deck pool sources + balancing + hold-out (tests: every dealt deck is legal and fully supported; the
   hold-out never reaches self-play);
4. short pilot run (a few hundred games): speed, sample sanity, no engine errors;
5. full generation (~20k games, league mix) and training;
6. promotion bench against gen-9 value search, mixed decks **including the held-out TWDA decks**; live only
   if it wins beyond the margin (24h-window rule), backup kept.

**Split into two generations (decided 2026-12-29).** Traits v2 and the deck mix need no encoding change (the
traits fold into `emb` at export; the model file and the TypeScript model are unchanged), so generation 11 runs
them on encoding v1: `npx tsx scripts/generation.mts --generation 11 --games 20000 --league --traits-v2 --mix
config/value-mix-v2.json`. Encoding v2 (§2: corruption and stun counters, votes and titles per slot, the live
frame) follows as generation 12. Measuring the two apart also tells which one paid. Note that the minion
entity already carries blood, capacity, locked, bleed, strength and attached count, and the slot scalars
already carry the edge and whose turn it is, so §2's list is what is still missing.

## 5. Risks

- Old TWDA lists were built for cards that later changed (errata, e.g. Ashur Tablets). The engine plays the
  current text, so such a deck is just weaker; the year weight limits it.
- ~1,389 library cards are still empty or wrong (`docs/verification-report.md`); decks using them play
  "crooked". Acceptable for training; the network is retrained after card fixes anyway.
- A wider deck mix makes the value target noisier per sample; more games or epochs may be needed. The pilot
  measures validation error against gen-10's 1.205 on the same mix before committing 14 hours.
