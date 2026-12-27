# VTES Platform — Project Memory

> Only what is BINDING and TRUE. Sent with every request — every line is
> paid for on every turn. **SIZE RULE (binding): keep this file under
> ~15 KB.** History, wave post-mortems and mechanic detail go in
> `docs/*-design.md` and `docs/pool-widening-design.md` §6, never here.
> Update the status in place; never append. Full previous copies:
> `docs/project-memory-archive-2026-12-06.md` (and `…-2026-09-07.md`).

## What this is

Browser platform for **Vampire: The Eternal Struggle** (V5) with **AI
players filling empty seats**. Desktop browsers only. Non-commercial fan
project under Paradox's **Dark Pack** agreement — **never add
monetization**, keep the Dark Pack attribution in the UI. Card data/scans
from **KRCG** (official VEKN data, with permission).

**Rules sources:** `docs/rules-reference/README.md`. Run
`npm run rules:lookup -- "card name"` before card work; check direct and
group rulings, sources and newer errata. Verified sequencing citations:
`docs/impulse-design.md` §10. **Card text beats the rulebook** (Golden
Rule, p. 16). Read official sources rather than guessing.

## Working model (subagents)

Main session: **Sonnet**. Delegate mechanical lookups (card text,
rulings, where a handler/test lives, running ONE test file) to the
**`card-checker`** agent (Haiku), in batches. Ask **`rules-judge`**
(Opus) only for a genuinely ambiguous rules question or a bug two
attempts failed to fix. Never read `registry.json`, `catalog.json` or
`vtes-raw.json` whole — grep them.

## Scope (locked)

- **Library** = V5 product line (`config/v5-sets.json`) **plus legacy
  cards that are implemented** (`config/supported.json` admits them).
- **Crypt** = V5 plus every vampire group (`config/crypt-groups.json`,
  owner decision 2026-12-04). **Imbued + conviction are IN SCOPE** (owner
  2026-12-07): fully playable per the rules, whatever engine change it
  takes — its own change, not yet started. **~590 widened vampires
  print an ability with an empty implementation** — open for the owner
  (`docs/verification-report.md`).
- **Widening is a pipeline** (`docs/pool-widening-design.md`): the builder
  admits only whole vampires. **Never widen without the owner's say-so.**
- **ALL COUNTS ARE DERIVED** — from `data/registry-report.txt` and
  `docs/card-status-by-set.md`. Never trust a count written in a doc.

## Architecture principles (settled — do not relitigate)

1. **Headless engine** — `src/engine/` is pure TS: no DOM, network, rendering.
2. **Deterministic + event-sourced** — seeded RNG; game = initial state +
   commands; state fully serializable.
3. **Impulse/window system is first-class** — decision → legal options →
   seat's Agent → apply. Cards register handlers into windows; **cards are
   never special-cased into the loop.**
4. **Legal-move generator** — UI renders, AI chooses and host validates
   only from these.
5. **Agent interface** — `Agent.decide(decisionPoint, legalOptions,
   playerView, masked?)`; `playerView` is the hidden-information boundary.
6. **Cards as data + primitives**, bespoke tail behind the same interface.
7. **Transport seam** — UI never touches the engine; `GameTransport`
   (`LocalTransport` / `PeerTransport`).

## Status (update in place)

- Phases 1–7 complete: data pipeline, rules kernel, V5 pool, play UI,
  AI + batch sim, PeerJS multiplayer, deck importer, deck builder, saved
  games, keyboard shortcuts.
- **The card pool is NOT whole** (`docs/verification-report.md`): ~1,389
  library cards from commit `450f606` are empty or wrong
  (`docs/library-bulk-audit.md`); ~300 vampires still empty.
  `no-partial-cards.test.ts` cannot see either. A `fala … wierna` comment
  in `cards.ts` is no evidence.
- **Current primary goal:** OpenSpec change
  `openspec/changes/weryfikacja-zasad-i-kart` — verify rules and every card
  against official sources only.
- 14 library cards are whole-but-inert (`docs/plain-allies-design.md` §0),
  waiting on the owner.
- `docs/partial-support.md` is the ledger of known-missing clauses.
- `docs/card-status-by-set.md` is **GENERATED**
  (`node scripts/card-status-by-set.cjs > docs/card-status-by-set.md`);
  regenerate with every card wave, never hand-edit.
- **Green baseline:** re-derive by running `npm test`; last recorded
  14811 tests (+3 todo; SoNY/NBr merged) in `tests/` (2026-12-27), with `typecheck`, `vite build`, `simulate` clean.
- Only runtime dependency: `peerjs`.

**Queue:** (1) Publish — only the banner left (re-save ~2200px **WebP**,
alpha is used; `docs/pages-design.md`); deploying is the owner's act.
(2) Widen the pool (§6 library tranches T1→T3, then §7 crypt clan waves).
If a family needs a missing mechanic, **BUILD IT** (owner rule). Sequence
**by mechanic, never alphabetically**.
(3) AI — weight-tweaking is exhausted; the open problem is the value
function and opponent modelling. Current state of every AI item:
`docs/ai-improvements-roadmap-2026-09-18.md`. Playstyles are a feel
feature, not a strength feature (`docs/ai-playstyles-design.md`).

## Lessons that keep paying (one line each; story in the named doc)

**Before you build**
- Read the RULINGS before choosing the TYPE (`cancel-in-combat-design.md`).
- A deferral, a non-deferral, a recorded deviation and "the engine has no
  such mechanic" are all claims about the code AS IT WAS — check the tree;
  grep for the VERB the rule uses (`borrowed-minions-design.md` §1).
- Re-derive a family's exclusions from the TEXT, not the ledger.
- WHOLE can still be INERT: filter on what the pool contains FIRST (V5
  crypt disciplines are `ani aus cel dom for obf obl pot pre pro tha`).
- A clan icon is a REQUIREMENT: on a minion card for the minion playing it,
  on a master for a ready minion its player controls.
- Registry names ≠ card text names (Assamite→Banu Haqim, Follower of
  Set→Ministry, "Hunt Club, The"→"The Hunt Club").
- A set derived from the registry must name its card KIND.
- A parenthetical often DESCRIBES existing behaviour.
- Put the card's sentence in any question for the owner (`polling-votes-design.md` §9).

**Tests that lie**
- Empty for the wrong reason looks like correct — assert negative space.
- A guard clause in a test is a silent skip: build the fixture, or assert it.
- All-negative cases test the FIXTURE. Pin the reason, not the count.
- In the fuzz deck ≠ playable by the fuzz ≠ opens the gate; tally offers.
- Red fuzz after a deck change is usually a latent ENGINE bug dealt in.
- Walkers prefer `pass`, then `end`. Blood 0 enables a mandatory hunt (p. 21).
- Measure on more than one deck, with negative AND positive controls.

**Things that drift**
- One question in two places drifts — funnel through one helper.
- A target offered is not a target delivered (`choosing-a-minion-design.md` §5).
- A new `permanent` clause goes in TWO places (`hunt-payouts-design.md` §5).
- A spec field with no reader is a partial card no test can see.
- Adding a hook to a family: re-read the SIBLINGS (`meetsRequirements`).
- `seat.permanents` misses attached cards — use `allEntries()`.
- A rule welded to a card type is not shared; "one place" is a claim to check.
- Adding a union case: grep for a SIBLING's value (regex vocabularies).
- Half-right is the worst state: the obvious test passes.
- A path that emits an entry event by hand skips shared machinery; a
  printed action TYPE must announce as that type (`hunt-success-design.md` §1).
- Copy a neighbour's GUARDS before its shape.
- An event no reducer reads is a log line (`out-of-turn-cancels-design.md` §5).
- An enumerator in a re-offering window needs its own latch.

**Reads and layers**
- Derived reads must be TOTAL: `findMinion`, never `getMinion`.
- Choice frames are a STACK (reverse printed order).
- Chosen in one window, resolved in another — re-check the combatant.
- Exclude the actor at enumeration; re-derive targets at resolution.
- An early "nothing to do" return breaks when a constant term appears.
- Check what a layer is GIVEN before putting a condition in it.
- Fields at two levels: check the READER (`usable` on mode vs spec).
- Per-mode answers: denormalize onto the frame/entry.
- Record what leaves play AS it leaves (`ash-heap-resource-design.md`).
- Live-frame state is DERIVED on every read, never stored.
- Which seat owns an ability is per-card; for a seat permanent,
  `useAbility`'s `owner.seat` is the DECIDING seat.
- A repaint restore must restore inline style too.
- Undiscoverable = absent. Cross-product menus → sequential pickers (not
  where params are fixed at announcement, p. 25).
- An option drawn on a card is a CLAIM the card can do it — probe options first.

## Version numbering (BINDING)

`src/version.ts` (`PLATFORM_VERSION`) is the source of truth; `package.json`
matches (`tests/ui/version.test.ts`). **Bump +0.0.1 every time changes are
made**, in the same pass. Patch is two digits and rolls over:
`0.11.99` → `0.12.00`. Read the version from the file, never a doc.

## No partial cards (BINDING)

> *"We can't half-ass any card, ever."* — a card is in the pool only when
> it does everything it prints, vampire abilities included. "Reported as
> inert" is not implemented. Enforced by
> `tests/cards/no-partial-cards.test.ts` and `widenedCrypt` in
> `scripts/build-registry.mts` — never weaken either.

## Card registry and adding a card

- `src/cards/registry.json` and `src/cards/catalog.json` are GENERATED by
  `npm run cards:registry` — never hand-edit. The engine never imports
  the catalogue.
- `config/supported.json` is hand-maintained: flip a card only with an
  implementation AND a passing scenario test.
- Workflow: (1) read exact text from the raw snapshot + rulings;
  (2) `CardSpec` if the vocabulary covers it, else extend it, else a
  bespoke handler in `src/cards/effects/cards.ts` — **never special-case
  the loop**; (3) deterministic scenario test in `tests/cards/` with
  `runTrace`, **negative space included**; (4) flip in `supported.json`,
  `npm run cards:registry` (`implementedIds` only for a bespoke handler
  with NO spec), regenerate `card-status-by-set.md`; (5) add to fuzz decks;
  (6) typecheck + test green.
- **A wave** = 3–6 cards sharing a mechanic. Check the pool can produce
  the targets; bump version; run `typecheck`, `test`, `npx vite build`,
  `simulate`; update `pool-widening-design.md` §6, this file's status,
  and `card-status-by-set.md`; report library/crypt/total from
  `data/registry-report.txt` **plus the engine defects found**.
- **Edit source with the file-editing tools, never shell string surgery**
  (it has corrupted `render.ts` and `cards.ts`). Shell is fine for JSON
  and read-only queries.

**Option ids** (traces match by prefix): `play:<Name>:<mode|->:<minion>:<params…>:<cardId>`,
`ability:<Name>:<cardId>:<params>`, `act:<Name>:<cardId>:<target|what>[:<actingMinion>]`,
`choice:<Name>:<cardId>:<key>:<answer>`, `vote:<source>:for|against`,
`terms:…`, `cancelvotes:<locker>:<target>`, built-ins `pass`, `end`,
`bleed:`, `hunt:`, `leave:`, `block:`, `strike:hand`, `press:continue|end`,
`inf:add|take|out:`, `inf:crypt`, `edge:gain`, `discard:`, `maneuver:credit`,
`diablerize:…`, `rescue:…`. Full list with every param:
`docs/project-memory-archive-2026-12-06.md` ("Option-id conventions").

**Three gates that hide an option:** (1) stealth/intercept offered only
when NEEDED (p. 26) — hunt for live intercept, plain bleed for stealth;
(2) one LIMITED bleed bonus per action (p. 10); (3) reactions live in
state A, and a wake needs a *locked* vampire.

## Testing (non-negotiable)

Vitest: `tests/engine/` (kernel + fuzz), `tests/cards/`, `tests/ui/`,
`tests/net/`, `tests/ai/`. Every card lands with a scenario test. Fuzz:
seeded 4-seat games; invariants: non-empty unique options, blood in
[0, capacity], lock-at-announcement, pool/blood conservation. Run
`npm run typecheck` and `npm test` before declaring anything done.

## Owner decisions on record

- Never auto-skip a player (per-seat auto-pass, default off; pass clock is
  host-only, never on a seat's own turn — `docs/pass-timeout-design.md` §0).
- Design doc BEFORE kernel code, but never wait for owner review: write it,
  then build. "Hard to build / needs an engine rebuild" is never a question
  for the owner — build it (2026-12-07).
- Profiles are LOCAL ONLY; no backend, no public room list.
- Stun: lock + stun counter; no normal unlock; counters held at turn start
  burn in that unlock phase.
- Open War's 4-counter payout goes to the card's CONTROLLER.
- The AI sees only `redactFor(state, seat)`; it knows its deck's
  composition, never its order.
  Table rule `openDecklists` (opt-in): every seat's list is public, still
  through `redactFor` only (owner 2026-12-07).
- The blocked list is empty.
- Rules questions: `rules-judge` (Opus) decides when it is SURE (logged in
  the change's `rules-judge-verdicts.md`, owner may overrule); when UNSURE
  the owner decides (2026-12-07).

## Known deviations (intentional)

Clan-change out of scope. A referendum with no legal choice passes with no
effect (except Lextalionis / `refAttachToChosen`, refused per LSJ
20100129). Red List trophies unmodelled. `.44 Magnum` ignores the
equipment-restriction static. Equipment combat credits are read when the
combat frame is pushed [RTR 20010710]. `modeCombatLimit` is per combat
frame. Fuzz draws at `maxTurns`. Actor may unlock mid-action.
`combat.damageResolution` / `action.afterResolution` open only when usable.

## Running and commands

The owner does not run terminal commands to play: **`Play VTES.bat`**
runs `npm run play` (its console IS the server). Change the `play`
script, not the batch file. Commands: `play`, `dev`, `build`, `preview`,
`typecheck`, `test`, `simulate` (`-- --games 200 --seed 7`),
`simulate:politics` (for anything touching referendums), `bench`,
`rules:lookup`, `cards:fetch` → `cards:sets` → `cards:registry`.

## Working with the owner

Experienced game dev (JS/HTML, Godot), **new to TypeScript, npm and
terminals** — explain toolchain steps plainly, give exact commands.
**Plan before code**, present tradeoffs, walk through decisions. On an
ambiguous rules question, **cite the rulebook and ask**. Report card
counts and regenerate `card-status-by-set.md` with every wave. The owner
finds real bugs by playing — check the rules before calling one cosmetic;
if the engine is right, say so with the citation.

## Cockatrice

A Cockatrice tree is in the folder as **reference only** (GPL-2.0).
**Never port or hand-translate its code.** Patterns only:
`docs/cockatrice-lessons.md`.

## Design docs

`docs/<mechanic>-design.md`, one per decision — `ls docs/` and read the
doc before touching its mechanic. **Start here:** `impulse-design.md`,
`card-primitives.md`, `partial-support.md`, `pool-widening-design.md` §6.
A new session reads this file, then the doc for the mechanic in play,
then `partial-support.md` (verified against the tree) before designing
against a deferral.
