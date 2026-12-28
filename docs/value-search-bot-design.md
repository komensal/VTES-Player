# The learned bot: value search at the table

Status: stage 1 (a selectable style) built in v0.15.28; stage 2 (the default, with its own model) in v0.15.29.

## 0. Why

On 2026-12-23 the night benches answered the question the value-network work had been circling
(`docs/value-network-design.md` §12):

- Generations 1 to 5 of the planner tie with each other. Generation 5 against champion generation 1 came out
  +0.008 ±0.035 VP over 1,000 deals.
- The game's own luck is at least 80% of the value network's error. The noise floor is 1.086 VP; the network's
  error is 1.216 VP.
- **Value search** (`SearchAgent` with the value model in place of the weight sum, D8) beat the planner by
  **+0.352 ±0.045 VP** over 400 deals, on all three promotion precons.

So the network is good enough. How it is used is what matters. The planner rates a few round intents once per
turn. Value search rates every candidate move at every decision: it plays the move on a copy of what the seat
can see and reads the network.

## 1. What is built (stage 1)

- A playstyle **`learned`**, labelled "Learned (value search)" (`src/ai/playstyles.ts`). Its weight overlay is
  Balanced's survival trio at the default values. Every style must state those (ai-pool-preservation §4), so
  the bot plays exactly Balanced's weights. The search's own policy is built with no overlay, which is Balanced.
  That is what was benched.
- `botAgentFor` (`src/ui/botagent.ts`, the one place a bot is built) builds, for `learned`:
  `SafeAgent(SearchAgent({ registry, seed: seatSeed(seat), valueModel }))`. The `valueModel` is the champion
  file the planner engine already loads (`src/ui/planner-engine.ts`, `models/value/champion.json`, parsed by
  `parseValueModel`). There is one loader, not a second fetch.
- **No model, no stop.** While the champion file is missing or still loading, the seat plays the Balanced
  heuristic (the overlay above). It keeps the style, and a save remembers it, so the seat is a learned bot again once the model
  is there. This is the same rule as the planner (a planner never stops a game).
- With a strategist engine on the seat (the two-layer seat), `learned` is not offered. It is a whole bot, not a
  tactician weight set. This is the same filter as `neural` and `ollama` (`shell.ts`).
- The hidden-information boundary is unchanged. `SearchAgent` searches only `redactFor(state, seat)` and
  determinizes only its own library from its own deck list (ai-v2-design §6, owner ruling 2026-09-06).

## 2. Cost

Measured in node on two 5-seat value-search games, with all 16 hardware threads busy with benches (so this is
pessimistic): 4,228 decisions, mean 15 ms, median 0 ms (single-option decisions are free), p90 40 ms,
p99 300 ms, max 0.67 s. That is on the main thread. Bots already pause between moves, so this fits without a
worker. A worker host like the planner's is the fix if a slow browser shows freezes.

## 3. Stage 2: the default and its own model (built in v0.15.29)

Benches, 400 deals each on the promotion precons, 14 workers (`data/value/search-2026-12-23/`,
`search2-2026-12-23/`):

| value search, evaluator | against | gap (VP) | Malkavian | Brujah | Toreador |
|---|---|---|---|---|---|
| gen-5 | planner gen-5 | +0.352 ±0.045 | +0.59 | +0.39 | +0.08 |
| gen-5 | champion planner (gen-1) | +0.289 ±0.047 | +0.57 | +0.36 | −0.06 (ns) |
| gen-5 | Balanced | +0.451 ±0.049 | +0.57 | +0.57 | +0.21 |
| champion (gen-1) | champion planner | +0.158 ±0.050 | +0.50 | +0.17 | −0.20 |

The evaluator matters. Gen-5 ties gen-1 as a planner but is clearly the better evaluator for search. So:

- **Its own model file:** `models/value/search.json` (a copy of gen-5's model, SHA1 9d1308df…), loaded once
  beside the champion (`refreshSearchModel`, `src/ui/planner-engine.ts`). `learnedModelSource()` returns it,
  else the champion's model, else null.
- **The default (owner decision 2026-12-23, "Learned wszędzie"):** `defaultPlaystyle` makes a seat nobody chose
  a style for the learned bot whenever a model is present, also on a precon with its own deck style (every
  shipped precon has one, so "deck style first" would have left it default almost nowhere). A style chosen in
  the Profile or at the table still wins. With no model, the old rule stands: deck style, else Balanced. A
  game started before the model has loaded seats its bots on the old rule, and a save remembers what they were.
- **Known weak spot:** the politician precon (Toreador). There the planner plays better (−0.20 with the champion
  evaluator, a tie with gen-5's), though value search still beats Balanced (+0.21). A one-ply lookahead is
  likely to judge votes poorly. This is the next thing to look at.

## 4. The Toreador gap: what it is not (v0.15.30)

Value search trails the planner on the politician precon. Diagnostics, all against plain value search (gen-5
evaluator), 14 workers. The options are `value-search:<model>,defer=referendum|political|discard`
(`scripts/value/policies.ts`, backed by `SearchAgent`'s `policyWindow` / `keepPolicyChoice`). The trace is
`scripts/value/search-trace.mts`.

| variant | precons, deals | gap against plain search |
|---|---|---|
| referendum windows by the policy | Toreador, 200 | **−0.093 ±0.050**: the search votes better |
| political card the policy picks is played | Toreador, 200 | +0.042 ±0.049 (not proven) |
| discard phase by the policy | promotion, 300 | **−0.146 ±0.056**: worse on all three |

The trace (6 Toreador mirror games, search in every seat) shows two departures from the policy. The search
plays a political action card at 21 of the 336 decisions that offer one, where the policy would at 33. It also
discards at every discard phase (180 of 180), which the policy almost never does. The discard cycling is
**good**, not winner's-curse noise: leaving it to the policy costs 0.15 VP. That is worth a look for the
Balanced policy itself. Voting is not the gap either. Politics as a whole remains a candidate, through how
often the search CALLS a referendum (+0.04, not proven). Toreador mirror tables end without a single leader in
about 72% of games, so its VP differences are small and slow to measure. Still open: what the planner's round
intents do on Toreador that a one-ply search does not.

## 5. Planner + search (v0.15.31)

The remaining Toreador lead (§4) is the planner's round intent, which a one-ply search does not have. So the
two are combined: the **planner strategist** keeps choosing a round intent exactly as before (its candidates,
its simulated rounds, its value-network rating). The **tactician** that plays the decisions becomes value
search whose policy is the intent tactician.

- `SearchAgent` takes an optional `policy` (a `HeuristicAgent`; `IntentTactician` is one). The policy's choice
  is the fallback, and its score is the blended opinion and the candidate order. That score includes the
  intent's terms (reserve, avoid, pool floor, actor, pressure, influence target, blocks, votes), so the intent
  steers the search through the same channel it steers the heuristic. The lookahead adds the value-network
  difference on top. The policy is now asked with the masked state too, so an intent tactician tracks the
  round (`tick`).
- **The opponent model is NOT the intent policy.** A modelled opponent's vote (`settleChoice`) is scored by a
  plain Balanced policy. Our intent must not be read as theirs.
- `IntentSearchTactician` (`src/ai/value/intent-search.ts`) is the tactician the strategist sees: an agent
  that decides through the search and forwards `adopt` / `clearIntent` to its intent policy, so
  `isIntentAware` holds.
- `makePlannerBot({ …, tactician: "search", searchModel })` builds it. The planner's own model plans; the
  search evaluates with `searchModel` (default: the planner's model). Bench name:
  `planner:<model>,tactician=search[,eval=<file>]`.
- The planner's internal round simulations are unchanged: they still play the round with the heuristic
  tactician. Only the moves actually played go through the search.

Gate: the hybrid must beat plain value search overall on the promotion set, and must not lose to the planner
on Toreador.

## 6. The Muse exam (2026-12-23)

`scripts/value/muse-exam.mts` replays Muse Ember's games and asks our bots the same questions at each of its
decisions: the 10-game trial (`trial-tables-seed-7.json`, tables `tables-273b083`; deals 0–4 and 8 replay to the
end with the recorded VP, deals 5/6/7/9 up to a later engine change) and the unfinished five-Muse table
(`logs/muse5/game-1.jsonl`, 635 decisions, all replayed). 1,990 decisions in all.

Agreement with Muse: value search 41–44 %, Balanced 34–35 %. No single window explains the minion phase (63 % of
choices differ, mixed bleed/play/rescue). One pattern is large and clear:

- **Wake reactions.** On the Qui Vive, Eyes of Argus and Wake with Evening's Freshness were offered at 650 of Muse's
  decisions. Muse played one 18 times; value search 444; Balanced 597.
- In actions where the seat has no stake (not acting, not targeted, not able to block: `idleInAction`), Muse
  passed 404 of 406 times, value search 111, Balanced **never**. Balanced's whole idle output is wake cards.

The variant `value-search:<model>,defer=idle` (`forcePass`) passes in exactly those decisions; its bench against
plain value search is the test.

### 5.1 Result (2026-12-23): the gate is not met

- Planner + search vs plain value search, promotion set, 400 deals: +0.039 VP ±0.044, not proven (Malkavian
  +0.110 proven; Brujah +0.048, Toreador −0.041, neither proven).
- Planner + search vs the champion planner on Toreador, 200 deals: −0.049 VP ±0.051, not proven.

Plain value search stays the default ("Learned"). The hybrid stays available as `planner:<model>,tactician=search`
for benches; it is not offered in the UI.

### 6.1 Result: passing when idle changes nothing

`value-search:gen-5,defer=idle` vs plain value search, promotion set, 400 deals: −0.002 VP ±0.045 (every precon
within ±0.03). The wake cards thrown into idle actions are not what costs our bot games: On the Qui Vive and Eyes
of Argus replace themselves, so playing one is close to cycling a card. The disagreement with Muse here is style,
not strength. The variant stays as a diagnostic.

## 7. Soft rules from the owner (v0.15.32)

The owner reviewed eight candidate rules drawn from the Muse exam and their own logged games
(2026-12-23). They are SOFT: a penalty or bonus on the policy score, so the search's lookahead can still
override them when the position calls for it ("usually", never "never"). All sit behind one weight,
`softRules` (0 = off, the default until a bench says otherwise; `balanced,rules` and
`value-search:<model>,rules` turn them on).

| # | Rule (owner's words, condensed) | Where |
|---|---|---|
| 1 | Hold wake reactions for a block. Play one only when a block is possible now (the seat may block this action and the woken minion's intercept reaches the acting minion's stealth), or as a quick discard when two or more wake cards sit in hand. | `scorePlay`, tag `wake` |
| 2 | Stealth only when needed — already an ENGINE rule (p. 26; `blockAttempt` gates it). Where the Veil Thins at superior is legal before a block because of its blood toll. No AI change. | — |
| 3 | Bleed modifiers after blocks are declined (FAQ p. 46, `impulse-design.md` §8.1): while the action is still in its blocking step (A) and unblocked, the acting seat holds a pure `+bleed` card. | `scorePlay`, needs `view.action.step` |
| 4 | (rejected by the owner: "combat card only when it changes something" is too broad) | — |
| 5 | Votes for our side. A burn of a vampire: our own → against (spend edge or a card to save it, existing); prey's or predator's → for; a cross-table seat's → for only when that seat leads the table, against when it is the weakest (a lopsided table is lost to the leader). Pool deltas get a table-balance term: hurting the leader is worth more, hurting the weakest less. The predator is kept short but alive: ousting it hands our predator's seat to a stronger player. | `referendumValue` |
| 6 | Blood movers (Blood Doll, Vessel): to pool when the vampire is rich and can refill (a hunting ground, a blood-gain card), when the pool is threatened, or to pay for a vampire waiting in the uncontrolled region; not off a vampire with 2 blood or less; pool to a vampire only when it is nearly empty and the pool is comfortable. Otherwise leave it (no fiddling). | `useAbility`, `dir` param |
| 7 | Unlock-after-action cards (Freak Drive) only with a plan: an action card in hand or a prey close to ousting. | `scorePlay`, tag `unlock` |
| 8 | Blocking by deck type. A racing deck (stealth and bleed modifiers, little combat) lets a bleed of 1–2 through; a combat or wall deck blocks more readily. Against an actor whose deck shows combat (3+ combat cards in its ash heap) a vampire with 3 blood or less and no combat card in hand takes the small bleed rather than the fight. | `scoreBlock`, deck type from the registry's card types |

**Desperation turns rules 1, 3 and 7 off**: when this seat's pool is at or below what its predator's
unlocked minions can bleed in one turn (at least 2), holding resources has no future to pay off in —
the owner's example is throwing manoeuvres away in a pointless combat to dig for the one card that saves
the game.

Deck type is read from card TYPES in the registry (Combat, Reaction, Action Modifier), never from card
text. The view gains two public facts: `action.step` (A, B, C…) and `action.declinedBlocks`.

## 8. Deeper search (v0.15.32)

Two independent knobs, each benched against plain value search:

- `samples=K`: each candidate is valued over K determinizations of the own library, averaged; the policy
  seed rule is unchanged. Cost ×K.
- `replies=model`: inside `settle`, another seat's BLOCK decision is answered by its Balanced policy
  (blocks, like votes, are decided from face-up facts: its unlocked minions and their intercept), and a
  decision with no `pass` (a strike) is answered by the deciding seat's policy instead of stopping the
  simulation mid-combat. Hands stay blank, so no modelled seat plays a card it cannot be seen to hold.

## 9. Second batch of soft rules (v0.15.33)

Derived from the rulebook and the card definitions instead of logged games, listed for review in
`docs/strategy-rules-candidates.md`; the owner approved every NEW item ("Wszystkie NEW", 2026-12-23). Same
shape as §7: a nudge of `ruleNudge` (or half of one) on the policy score, behind its own weight
`softRules2` so the first batch can still be measured alone. Bench names: `balanced:rules2` (both batches),
`balanced:rules2only` (this batch alone), `value-search:<model>,rules2` (both, in the search's policy).

| ID | Rule | Where |
|---|---|---|
| A1 | Discard a dead card (no minion of ours, in play or in the uncontrolled region, can play any mode of it), or a third copy of a reaction or combat card. Balanced never discarded before (−1 against `pass` 0.5). | `discard`; engine sets `usable` on the option |
| B2 | Until two vampires are out, prefer transfers onto the uncontrolled vampire closest to coming out, the cheaper on ties. | `scoreInfluence` |
| C3 | No pure +bleed card once the bleed already takes the target to 0. No desperation exception. | `playRules2` |
| C5 | While the prey has unlocked blockers and two or more of ours can bleed, lead with the weakest bleed and keep the best for later (a blocker locks, p. 24). Never holds back a bleed that ousts; off for a racer with action modifiers in hand. | `actionRule` |
| C6 | A combat or wall deck does not send out its last unlocked minion (any action, built-in or from a card) when the predator's minions could bleed a third of the pool next turn. | `lastBlockerRule` |
| C7 | No political action when the other seats' visible votes (titles, attached votes, the Edge) exceed ours plus the calling card's vote by more than one. | `playRules2` |
| C9 | A rescue (2 blood, p. 22) for a vampire of capacity 5+ or with a title; not for capacity 1–3. | `actionRule` |
| D1+ | An unlock-to-block reaction (Second Tradition: Domain superior) only when the block can happen with the card's +2 intercept — rule 1's test. Forced Awakening is a wake card and rule 1 already has it. | `playRules2`, role `unlockToBlock` |
| D3 | A bleed redirect (Deflection, Telepathic Misdirection) goes to the prey; never into an oust that pays somebody else (p. 36: the oust pays the ousted seat's predator); to a cross-table leader only when our prey is the weakest seat. Before this every target scored the same and the tie-break chose. | `redirectRule` |
| H1 | A combat-ends or dodge card the blocker can play makes a block safe: the block stops the action (p. 27), the fight only risks the blocker. | `escapeBlockRule` |
| H2 | Before range: a strength card only where it changes the outcome (not when the hand strike already drops the foe, nor when losing and still short); a steal-blood card not against an empty foe, half a nudge when ours is full. | `combatCardRule` |
| H3 | A manoeuvre card only to reach the range that suits us (long with a ranged strike or when losing up close; close otherwise). | `combatCardRule` |
| H4 | Grapple (hand strikes only) for the stronger hand striker who is not losing. | `combatCardRule` |
| H5 | Strikes. The second chooser reads the first (p. 30): no strike card into the foe's combat ends; no damage, steal or dodge card into its dodge; built-in dodge or combat ends when its strike would drop us and ours would not drop it. Combat-ends and dodge cards to save, not to win. A damage card when it crosses the foe's blood, not when the plain hand strike already does; aggravated preferred against a vampire it will wound. | `combatCardRule`, `strikeRule` |
| H6 | An additional strike only when it reaches (close, or a ranged strike) and two hits would matter. | `combatCardRule` |
| H7 | Prevent only damage that matters: torpor, a dead ally, aggravated damage, or a vampire left with 1 blood or less. Otherwise mend and keep the card. | `combatCardRule` |
| H8 | A press card only to press a fight we win or to end one we lose. | `combatCardRule` |
| H9 | Taste of Vitae when the foe lost blood to damage this round and ours has room. | `combatCardRule` |

Not built: **E2** (cast votes late). Polling is an impulse window here (p. 8): a seat that passes and
sees everyone else pass loses its votes, so "wait for the other side to vote" can forfeit the vote it was
meant to protect, for a gain only against a Scalpel Tongue the AI cannot see coming. The PART items of the
candidate list (A2, B1, B3, C4, C8, D4, F1) are the next batch.

Rules that HOLD a card switch off when the seat is desperate (§7); C3 and D3 do not, since they only stop
a plain waste or pick a target.

**New public facts.** The combat view gains `strength` (the engine's own `combatStrength`, now one
function in `derived.ts` that strike resolution also calls), `strikes` (the strikes announced in the
current pair: the acting minion chooses first, p. 30), `pendingDamage` and `bloodLost` (this round).
A `playCard` option gains `combat`, the card mode's fight roles (`combatRolesOf` in `summary.ts`, read
from the spec's effect kinds, never card text; present only when non-empty). A `discard` option gains
`usable`.

**Probe** (`scripts/value/rules2-probe.mts`, 20 trial-table games, 39,887 decisions, all seats on
Balanced with both batches): every family moves options; the decisions it changes most are manoeuvre,
prevention and grapple cards turned into `pass` (64, 44, 39), built-in strikes turned into strike cards
(32), and passes turned into discards (22). D1+ had no chance in those decks and is covered by a test.

### 9.1 Result (2026-12-24)

Promotion benches, mirrored precons, seat rotation, 2000 deals for Balanced and 400 for the search
(`data/value/rules2-2026-12-24/`, `data/value/night-2026-12-23/`):

| Challenger | vs | Gap (VP) | Verdict |
|---|---|---|---|
| Balanced + first batch (§7) | Balanced | +0.053 ±0.030 | ahead (Malkavian +0.10) |
| Balanced + both batches | Balanced | **+0.075 ±0.030** | ahead (Malkavian +0.16) |
| Balanced + both batches | Balanced + first batch | +0.019 ±0.030 | no difference proven |
| Balanced + this batch alone | Balanced | +0.030 ±0.030 | at the edge of the margin |
| search gen-5 + first batch | search gen-5 | −0.020 ±0.047 | no difference proven |
| search gen-5 + both batches | search gen-5 | −0.018 ±0.045 | no difference proven |
| search gen-5 + opponent replies | search gen-5 | **+0.088 ±0.048** | ahead (Brujah +0.17, Toreador +0.20) |
| search gen-5, 3 hidden-card samples | search gen-5 | +0.026 ±0.046 | no difference proven |

The rules make the policy bot stronger and the two batches add up in the same direction, but the second
batch alone is not proven on top of the first. Inside the search they change nothing: the search ranks
moves by the value net, and a nudge on the policy score rarely moves its choice. The replies knob is the
one search change that is proven. Nothing is switched on by default yet: that is the owner's call.

### 9.2 Switched on (v0.15.34, owner 2026-12-24)

The owner chose both (“Tak, włącz oba”):

- **The Balanced playstyle** carries `{ softRules: 1, softRules2: 1 }`. `DEFAULT_WEIGHTS` keeps both at 0:
  the defaults are the baseline every other style and every test position stands on (switching them there
  moved twenty pinned test positions), and the other styles were not benched with the rules. Bench names:
  `balanced` is now the in-game Balanced (both batches), `balanced:norules` the old one.
- **The learned bot** (`learnedAgent` in `src/ui/botagent.ts`) searches with `replies: "model"`. The
  `SearchAgent` default stays `pass`, so `value-search:<model>` still benches the plain search;
  `value-search:<model>,replies=model` is the in-game learned bot. Its policy stays the defaults without
  rules, as benched.

### 9.3 Every heuristic style (v0.15.36, owner 2026-12-24)

Each style with both batches against the same style without them, 2000 deals: bruiser +0.084, turtle +0.052,
politician +0.076, stalker +0.070, builder +0.042 VP, every one ahead past its ±0.030 margin. The owner had
agreed to switch them on wherever they help (“Zgoda”), so all five carry `{ softRules: 1, softRules2: 1 }`
before generation 6's self-play. `trained`, `ollama`, `neural`, `learned` and the defaults are unchanged.

Learned bot (`value-search:gen-5,replies=model`, the in-game learned seat) against the new Balanced, 400
deals: **+0.461 ±0.048 VP**, ahead on every precon (Malkavian +0.36, Brujah +0.67, Toreador +0.36).

## 10. The slow teacher: a deeper horizon (v0.15.37)

The search valued a candidate as soon as the action in flight resolved (`settle`, §8). That sees one action's
consequences, never the reply. `SearchOptions.horizon` plays each candidate further out before valuing it:

- `action` (default, unchanged): until the action in flight resolves.
- `turn`: on to the end of the turn in progress.
- `round`: on until this seat's next turn begins.

Past `action` the playout runs on a WORLD from `belief.ts` (the other seats' face-down cards guessed from what
this seat may know, exactly as the reactive planner does), so no hidden card is read. This seat's decisions are
made by its own policy from its redacted view; every other seat's by a plain Balanced policy reading the world.
`rolloutLimit` (default 800 engine decisions) caps a playout; `rolloutsCut` counts the ones it stopped.

Bench names: `value-search:<model>,horizon=turn|round[,options=K]` (`options` caps the candidates searched, since
a round playout is hundreds of engine decisions per candidate).

Purpose: a TEACHER, not a player. If `horizon=round` clearly beats the normal search over 100+ deals, its
choices (or its values) label existing self-play positions overnight and the value net is distilled from them
(point 4 of the plan). If it does not beat the normal search, distillation is not worth the compute.

### 10.1 Result (2026-12-28): the teacher is worse

`value-search:gen-8,replies=model,horizon=round,options=4` (3 seats) vs `value-search:gen-8,replies=model`
(2 seats), promotion set (28 precons), 200 deals, 1,000 games, 0 errors, 4,852 s on 14 workers
(`reports/value/horizon/round-vs-gen8.log`): **the normal search is ahead by 0.118 VP ±0.085** (per-deal margin
±0.090); 0.856 VP per seat against 0.974, ousted in 76 % of its seats against 69 %. Ahead on 2 precons (Usurper
High Council, Six Demon Bag), behind on 6 (Brujah −1.01, Path of Power −0.76).

So distilling this horizon is not worth the compute. Not separated: whether the loss comes from `options=4`
(the 4 candidates the one-action search ranks highest, so a move it ranks badly is never played out) or from the
playout itself (the other seats played by Balanced on a guessed world). Cost: about 30 s of one worker per game.

## 11. The pass margin (v0.15.41, 2026-12-26)

Replaying Helium's 7 games against gen-7 (`reports/value/helium-vs-gen7-decisions.md`): gen-7 agrees with Helium
at 42 % of 1,628 decisions; where pass is offered Helium passes 60 %, gen-7 26 %; gen-7 would have played a wake
card 412 times where Helium passed (the §6 pattern again). `passMargin` (`value-search:<model>,pass=N`) passes
unless the best candidate beats pass by more than N score units (100 = one expected VP); default off.

### 11.1 Result: passing more loses badly

`pass=10` vs plain gen-7 search (`replies=model` both), promotion set (28 precons), 200 deals: **−0.325 VP
±0.043**; 0.167 VP per seat against 0.491, worse or level on every precon. A margin applied wherever pass is
offered also throws away stealth, combat cards, blocks and masters, whose values sit close to pass at the
one-action horizon (§1: the search sees costs before benefits). Together with §6.1 (`defer=idle`: −0.002) this
settles it: Helium's passing is not something a blunt rule can copy. The option stays as a diagnostic.

## 12. Where the bot loses: the loss review (2026-12-28)

`scripts/value/loss-review.mts` plays promotion-set deals with the live bot (`models/value/search.json` = gen-8,
`replies=model`) in every seat and records every decision, every event, the blunder detectors' hits, and at each
turn start the network's estimate of every standing seat's final VP from that seat's own masked view.
`scripts/value/loss-review-report.mts` reads them. Run: 120 deals, seed 20261228, all 28 promotion precons,
0 errors; report in `reports/value/loss-review/report.md` (not committed).

### 12.1 The network rates being ousted ABOVE being alive at low pool (a bug)

Probe on a dealt table (gen-8, seat A): pool 30 → 1.49 VP; pool 5 → −0.01; pool 1 → −0.03; pool 0 not yet ousted
→ −0.01; **ousted → +0.44 VP**. An ousted seat's value is exactly its VP — it can never change — but the network
was never trained on ousted positions, so it answers out of distribution, and `SearchAgent.evaluate` asks it.
At 1–2 pool every option that ousts the seat therefore looks better than staying in:

- "Pay 1 pool to keep contesting" at 1 pool: paid 37 times, yielded 4. 41 seats ousted themselves this way.
- Others of the same kind: Blood Doll moving the last pool onto a vampire, "Burn 1 pool to steal…", Dreams of
  the Sphinx, Smiling Jack's burn — about 14 more.
- So about 55 of the 408 ousts (13%) were the seat's own choice of a move that ousted it.

Fix (pending — not made while the gen-9 promotion bench runs, so its workers keep loading the same code): in
`SearchAgent.evaluate`, a seat that is ousted is worth `VALUE_SCALE × its VP`, without asking the network; then a
promotion bench of the fixed search against plain gen-8 search. Separately, worth checking: the self-play
collector writes no ousted samples, so any other reader of the model on an ousted seat has the same hole.

### 12.2 Other findings

- **Whose turn moves the estimate** (sum per seat over the game): own +0.10, predator's +0.46, prey's −0.60,
  others' −0.11. Losers fall most in their PREY's turn (−0.68) and their own (−0.47). A seat's estimate rises
  while its predator acts and falls while its prey acts — the pattern of a turn-order bias in the network (being
  next to act is worth about half a VP to it) more than of anything the seat does. Harmless for comparing moves
  inside one turn; a lead for the network's calibration, not a playing fault.
- **Ousts**: in the last two rounds before an oust the pool went 69% to the predator's bleeds, 20% to the seat's
  own costs and choices (12.1), 10% to other seats' bleeds.
- **Bleeds**: 4,024 announced, 81% landed, 1.6 pool per landed bleed. The target had a block on offer in only
  27%; when it had one it tried in 73% and 79% of those blocks held. 296 bleeds went through with a block on
  offer (7%) — not a large leak.
- **Own turns**: losing a minion to torpor/burn costs −0.36 on average, a blocked own action −0.12, combat as
  the acting minion −0.11; calling a referendum +0.25 (only 118 times in 5,779 turns). 42% of own turns take no
  action, but only 191 of those had an action on offer: the rest had no minion able to act.
- **Contests are a mirror-table artefact**: 1,481 contests in 120 games (12 a game), 733 pool paid to keep them —
  9% of all pool burned. Real tables rarely see this; mirror benches overweight contest play.
- **Time-outs**: 28 of 120 games (23%) reach the 60-turn cap with no winner, mostly wall and swarm precons
  (Malkavian 95, Weenie Animalism, Path of Caine, Gangrel Swarm, Banu Haqim).
- Blunder detectors: 10 `card-without-effect`, nothing else.

## 13. Common-sense probes (2026-12-28)

`scripts/value/sanity-probes.mts` snapshots positions from seeded heuristic games (decisions 250, 700, 1300,
2000), changes ONE thing whose direction is not in doubt, and asks the model about each standing seat before
and after, through `redactFor`. gen-8 (`models/value/search.json`), 40 games, 85 positions, margin 0.02 VP:

| probe | expected | cases | wrong way | mean change | worst wrong |
|---|---|---|---|---|---|
| own pool +4 | up | 400 | 3% | +0.41 | −0.12 |
| own pool −3 | down | 329 | 2% | −0.29 | +0.11 |
| own pool 1 instead of 6+ | down | 295 | 4% | −1.00 | +0.12 |
| own VP +1 | up | 400 | 1% | +0.64 | −0.24 |
| own biggest vampire removed | down | 293 | 2% | −0.59 | +0.06 |
| own vampire +2 blood | up | 97 | 0% | +0.12 | – |
| own vampire to torpor | down | 293 | 3% | −0.33 | +0.13 |
| own hand one card fewer | down | 400 | 18% | −0.05 | +0.17 |
| prey at 1 pool instead of 6+ | up | 295 | 1% | +1.62 | −0.28 |
| predator pool +6 | down | 400 | 38% | −0.01 | +1.85 |
| a rival +1 VP (own VP unaffected) | flat (±0.1) | 400 | 33% | 0.00 | ±0.89 |
| predator's biggest vampire removed | up | 293 | 10% | +0.29 | −0.31 |

Reading:

- **Its own position it reads well**: pool, VP, vampires, blood, torpor all move the right way in 96–100% of
  cases. The hand is weak (18% wrong) but small.
- **Other seats it reads badly**: a rival's VP — which cannot change the seat's own final VP — moves the answer
  by more than 0.1 in a third of cases and by up to 0.9; the predator's pool comes out "good for me" as often as
  "bad", once by +1.85. Opponents are where the network is unreliable, which is the open problem the roadmap
  names (opponent modelling), now measured.
- **A banked VP is worth +0.64; a prey at 1 pool +1.62.** A certain VP is worth less to it than a likely oust
  (VP + 6 pool, where 4 pool is +0.41). A lead, not yet a proven fault: it would make the bot keep a prey low
  rather than finish it, which fits the 23% of review games that stall to the turn cap (§12.2).
- Holes like §12.1 sit where self-play never goes; these probes stay inside dealt-game positions, so they show
  calibration, not out-of-distribution answers.
