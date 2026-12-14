# The turn intent, the tactician and the "changes nothing" gate

OpenSpec change `boty-2-liga`, group 5 (spec: `bot-turn-intent`; design D8,
D9, D10). No language model is involved here: intents are written by hand. A
strategist (group 6) will produce them later, through the same validator.

Files: `src/ai/intent.ts` (shape, schema, validator, reference checks),
`src/ai/intent-tactician.ts` (the overlay, the agent, the gate),
`src/ai/one-ply.ts` (the comparison the gate and the judge share),
`scripts/aibench.mts` (`--tactician`, `--gate`, `--intent`,
`--against-tactician`). Tests: `tests/ai/intent.test.ts`,
`tests/ai/intent-tactician.test.ts`, `tests/ai/tactician-gate.test.ts`.

## 1. The intent (`src/ai/intent.ts`)

One table of fields produces two outputs: the JSON schema a model is asked to
fill in (`INTENT_SCHEMA`, the subset `validateJson` reads) and the validator
(`validateIntent`). No schema library.

| Field | Value | Meaning |
|---|---|---|
| `posture` | `build` / `pressure` / `defend` / `race` | the shape of the round |
| `pressureTarget` | seat id | favoured when an option names a target seat |
| `actors` | `[{minion, action}]`, action is an `ActionKind` | minions to act, with a preferred action kind |
| `reserve` | minion ids | stay unlocked to block |
| `blockPolicy` | `{from: any / predator / prey / neighbours / none, minBleed?}` | whose actions to block, and the smallest bleed worth it |
| `influenceTarget` | id of an uncontrolled vampire | where to move pool first |
| `poolFloor` | integer 0..30 | do not influence below this pool |
| `hold`, `avoid` | card names | keep for later / do not play |
| `politics` | `[{seat, stance: support / oppose}]` | how to vote |
| `reason` | one line | why |

The schema asks the model for `posture` and `reason`; the validator needs
neither. It is forgiving in one direction only:

- a field that fails (unknown enum value, wrong type, number out of range) is
  dropped and the rest is kept; in an array the bad items go and the good
  ones stay; an object with one bad member (a block policy with an unknown
  `from`) is dropped whole, because half a policy is not a policy;
- unknown fields are ignored;
- an actor that is also in reserve is reserve only; a card both held and
  avoided is avoided only (names compared without case or spacing);
- the first entry per minion and per seat wins.

`validateIntent` returns the intent and a list of what it dropped, for the log.

### References, at the moment of use

`resolveIntent(intent, view)` is called per decision, because minions burn
mid-round. A minion must be one the deciding seat controls; a card must be one
it can see or know (own hand, own deck list, ash heaps, cards in play, cards
it was shown); a seat must be at the table and not ousted; an influence target
must be a vampire in the seat's own uncontrolled region. What fails is dropped
(with a sentence in `dropped`) and the rest still applies.

## 2. The overlay (`src/ai/intent-tactician.ts`)

`IntentTactician` **is** a `HeuristicAgent` whose `score` adds the intent's
terms; it always sits under `SafeAgent`. It chooses only among the options it is
offered. The terms and their precedence are D9's; the magnitudes are in
`INTENT_TERMS` (section 6 has the tuning record).

| Precedence | Field | Term | Ignored when |
|---|---|---|---|
| 1 | (safety) | guarded options removed by `SafeAgent`; a guarded option gets no overlay | never |
| 2 | `reserve` | -50 on an action by that minion (`takeAction`, `useEntryAction`, and in the minion phase a `playCard` by it, which is an action card) | it is the only option left (the argmax cannot pick another) |
| 2 | `avoid` | -50 on `playCard` of that name | `imminentOwnLoss`: a bleed at the seat that takes its pool to zero, a diablerie at it, a referendum or blood hunt that ousts or burns it (`src/ai/safety.ts`) |
| 3 | `poolFloor` | -30 on `transferToVampire` / `cryptDraw` / `mergeVampire` that leaves pool below the floor | it is the only option (argmax) |
| 4 | `hold` | -8 on `playCard` of that name | the play takes the prey's pool to zero, an own loss is imminent, or another seat is acting (the card was saved for that) |
| 4 | `actors` | +6 when the minion takes its preferred kind, +2 for any other action by it (not additive) | the minion is in reserve |
| 4 | `pressureTarget` | +4 on an option aimed at that seat: a bleed (the prey), a diablerie (the victim's controller), a card whose params name the seat, a vote that costs it pool | no option names a target seat; a referendum with no declared `perSeat` is unknown, not "no effect" |
| 4 | `influenceTarget` | +5 on `transferToVampire` for that vampire | the pool floor blocks the transfer |
| 4 | `blockPolicy` | +5 on blocks of an allowed seat, -5 on blocks of an excluded seat, no bonus for a bleed under `minBleed` | the block stops the seat's own oust |
| 4 | `politics` | +3 on a vote that helps a supported seat, -3 on a vote that helps an opposed seat | the vote is guarded; `perSeat` unknown |
| - | `posture` | swaps the weight table: build / defend: Turtle; pressure: Bruiser; race: Bruiser with `bleedPrey` and `bleedPerPoint` x1.5 | - |

Reading a vote: with the declared `perSeat` delta for a seat, a vote FOR helps
the seat when the delta is positive and hurts it when negative; a vote AGAINST
does the reverse. "Costs the pressure target" and "helps a supported seat" are
both read this way.

Deliberately not built: acting-minion terms for an action card played by an
actor outside the minion phase (it is a modifier or reaction there, not an
action), and any term for a card's printed text. The tactician reads only what
the engine reports on the option.

### Lifetime

An intent is in force from `adopt(intent, masked)` until the first decision of
the seat's own NEXT turn (the turn frame's seat is the deciding seat and its
number is higher than the number at adoption), or until `adopt` replaces it.
An expired intent is cleared on that first decision and changes nothing. With
no masked state (a caller that passes none) the turn cannot be known and the
intent stays until replaced.

### The control

With no intent and the gate off `score` returns `HeuristicAgent.score` untouched
and `decide` is the heuristic's loop, so the same seed draws the same random
numbers. `tests/ai/tactician-gate.test.ts` plays three whole games with
`SafeAgent(IntentTactician)` and with `HeuristicAgent` and requires identical
option sequences (hundreds of decisions each); an empty intent adopted every
turn gives the same sequence; a real intent differs (negative control). The
bench control is section 4.

## 3. The gate (`judgePlay` in `src/ai/one-ply.ts`)

One definition of "nothing changed", shared by the bot and the judge: the
one-ply comparison of `comparePlayWithPass` (clone the masked state, apply the
play and pass, settle with every seat passing, compare what is left with the
play's own footprint taken out). The exclusions that group 2 found are now
exported from `one-ply.ts` and used by both:

- `UNJUDGED_TAGS` (wake, intercept, stealth, prevent, deny, board, search): a
  play carrying one is not weighed; the verdict is "unknown";
- `ANSWER_DEPENDENT` (stealth, intercept, block-cost and damage-prevention
  events): a play whose only effects are those compares equal to passing in an
  all-pass settle, and `comparePlayWithPass` reports `answerDependent`; the
  verdict is "unknown".

`judgePlay` returns `nothing`, `changed` or `unknown`. Only `nothing` lets the
bot pass a card by: a doubt, a failed simulation or a missing pass keeps the
card. A card that enters play (equipment, retainer, location) differs in the
cards in play and counts as a change; so does anything that moves a hand,
library size, ash heap, crypt, uncontrolled region or a lasting effect, because
nothing outside a small bookkeeping list is ignored.

What the tactician does with it (its own switch, `gate`, off by default):

- **Out of turn, only pass and cards offered, every card `nothing`:** the bot
  passes. `cheapPass(...)` is that path on its own: a strategist (group 6)
  calls it before any request, so such a decision costs no model call. The
  answer is kept for the decision, so `decide` after `cheapPass` simulates once.
- **Any decision with a pass:** a card judged `nothing` is scored at most
  `pass - 0.2`, below `pass` and below ending the phase. A card the playbook
  marks for cycling is not judged.
- A decision that offers a block, a vote or a strike with the cards is never
  passed by the gate (the out-of-turn pass needs only pass and cards).

It touches nothing of the real game: `simulateOption` clones the masked state
and the engine under the clone has its own random stream. A test compares the
serialized real state before and after.

## 4. Measurements

Mirror bench (`npm run bench`), Hecata precon (the first playable one), five
seats, 80 deals x 5 rotations = 400 games, seed 1, 60 turn cap.

Gap = challenger minus baseline, mean VP per seat, with its 95% margin. "A" is
seed 1 (deals 1 to 80); "B" is seed 1001, a different set of deals (a seed
only 1 or 2 away shares 79 of 80 deals, which is no second check).

| Run (challenger vs baseline) | Seed A | Seed B |
|---|---|---|
| CONTROL: tactician, no intent, gate off, vs the bare heuristic | **-0.000** (+-0.147) | not run |
| GATE: tactician with gate vs tactician without | +0.010 (+-0.147) | +0.010 (+-0.147) |
| intent `build` vs tactician without intent | **+0.192 (+-0.153)** | +0.146 (+-0.157) |
| intent `defend` vs tactician without intent | **+0.161 (+-0.154)** | +0.098 (+-0.159) |
| intent `pressure` vs tactician without intent | +0.042 (+-0.146) | +0.046 (+-0.149) |
| intent `race` vs tactician without intent | +0.042 (+-0.146) | not run |

Reading it:

- The control is exactly 0.000 over 400 games: the tactician with no intent
  and the gate off is the heuristic, with the same draws.
- `build` and `defend` are ahead on seed A (outside the margin) and ahead but
  inside the margin on seed B. Both lean the same way, so it is a lead worth a
  longer run, not a finding on its own. What they share is the Turtle weight
  table and a pool floor of 6 / 4: a standing posture that is simply more
  careful than the default. It is a standing one-size posture, not a plan.
- `pressure` and `race` are indistinguishable from no intent. `race` equals
  `pressure` to the last digit on seed A: Bruiser's bleed weights x1.5 never
  changed an argmax (the bleed weights are among the "dead terms" of
  `richer-options-design.md` section 8: the prey's pool is the same for every
  bleed in a decision).

### The gate

- Gap +0.010 (+-0.147) on both seeds: no difference proven, not worse.
- It almost never fires. Over 400 games (seed A): 303,597 decisions asked,
  10,369 with a playable card looked at, 16,424 plays judged; 0 out-of-turn
  passes; 51 plays scored below pass; 12,128 plays "unknown" (74%). Seed B:
  294,780 / 10,191 / 16,272, 0 passes, 42 below pass, 12,271 unknown.
- Why "unknown" is most of it: a play is only judged "nothing" when it carries
  none of the tags `wake`, `intercept`, `stealth`, `prevent`, `deny`, `board`,
  `search` and not only answer-dependent effects (stealth, intercept, block
  cost, damage prevention). Those tags cover the cards that dominate a deck's
  plays (stealth and intercept modifiers, prevention, permanents and
  everything the engine files under "board"), because their worth lies in what
  another seat does next, which an all-pass simulation cannot weigh. The gate
  keeps all of them, on purpose. The cases it can judge are rarer still: the
  out-of-turn reaction played with nothing to react to (Forced Vigilance on an
  unlocked vampire) did not occur in the Hecata mirror at all; it does occur
  in the playtest decks, which is where the real-position tests come from.
- Cost (seed A, five-seat games, per seat that has the gate on): 40.0 s in all
  over 1200 seat-games = 0.13 ms per decision asked, 3.9 ms per decision with a
  playable card, 33 ms per seat per game, about 12.6% of the run. Seed B:
  0.13 ms, 3.8 ms, 32 ms, 12.1%. It never touches the real state or random stream (test).

## 5. Smoke tests of hand-written intents

Fixture positions (`tests/ai/intent-tactician.test.ts`), each putting the same
position to the tactician with and without the intent:

- reserve: with `reserve: [V1]` the bot ends its minion phase instead of
  bleeding with V1; a real three-seat game then shows V1 unlocked and offered
  the block when its predator bleeds, and without the intent V1 is locked and
  has none;
- a designated bleeder wins a tie that the seeds otherwise split both ways;
- the pool floor overrides an influence target;
- `avoid` stops a play unless the seat's own oust is imminent; `hold` yields to
  an oust of the prey;
- a pressure target flips a vote the heuristic casts against; opposing the
  predator flips a vote the heuristic casts for the predator's referendum;
- block policy: predator-only favours the predator's action, disfavours the
  prey's, honours `minBleed`, and never vetoes the block that saves the seat.

The bench with standing presets is in section 4. Presets can name no minion or
card (they differ in every deal), so they test only posture, pool floor and block
policy; the fixtures above test the reference-bearing fields. In short: the
overlay changes outcomes (`build` and `defend` lean ahead of the plain heuristic
on two sets of deals, neither clears its margin on both), and a posture that
only reweights bleeds (`pressure`, `race`) changes nothing measurable.

## 6. Tuning

No magnitude was changed from D9's starting values. The rule for changing one
was: a fixture shows a term failing to do its job or overpowering a higher
precedence. None did: every scenario test passes with the starting values, and
the test "precedence" pins the order of magnitudes (reserve -50 and avoid -50
beat the pool floor -30, which beats hold -8, which beats an actor's +6). Tuning
to the bench would be tuning to a seed: the presets' differences are inside
their margins on at least one of two sets of deals.

### "Ignored when", as built

- reserve, "only unguarded option left": the argmax cannot pick what is not
  offered, and `SafeAgent` removes the guarded options first, so a reserve
  action that is the only unguarded option is taken (tests: one option; the
  other option guarded).
- poolFloor, "the only way forward": a -30 on the only option still leaves it
  the best of one; tested. The floor term replaces the influence-target bonus.
- avoid and hold, "own oust or burn imminent": `imminentOwnLoss` in
  `src/ai/safety.ts` reads what the view shows: a bleed at the seat that takes
  its pool to zero, a referendum that ousts it, a diablerie action at it, a
  blood hunt on one of its minions. **Limits of the view:** the "would burn"
  window is asked of every seat in turn and does not say whose minion it is,
  and a burn in combat (an ally at the end of its life, no torpor for allies)
  is not visible before it happens, so neither counts; a held or avoided card
  that would save a minion in those two cases is still held back. hold is
  also lifted when the play takes the prey's pool to zero (bleed or
  pool-drain effects at least the prey's pool).
- Lifetime without a masked state: an intent adopted with none is stamped by
  the first decision that has one, then expires normally (tested).

## 7. Recommendation

- Gate: leave it OFF by default. Its bench is not worse (+0.010, twice) and
  it costs about 12% of run time, but it changes 51 plays in 400 games and has
  nothing to gain until the unjudged families can be weighed. The decision is
  the owner's.
- Standing postures: `build` and `defend` merit a longer run (several hundred
  deals, a third set) before any strategist is trusted to pick them; do not
  make one a default.
