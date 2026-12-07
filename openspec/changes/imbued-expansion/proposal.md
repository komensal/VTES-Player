# Proposal

## Why

On 2026-12-07 the owner put the **Imbued expansion** (Nights of Reckoning
hunters, conviction, powers) in scope: it must be fully playable per the
rules, whatever engine change that takes. Today the engine has no Imbued
minion, yet **45 library cards that only work with Imbued are already
`supported: true` and do nothing** (four of them parked in
`weryfikacja-zasad-i-kart/hard-cases.md`). The No-Partial-Cards rule makes
that a defect, not a backlog item.

## What Changes

Sizes are derived from `data/vtes-raw.json` (KRCG snapshot, 4,149 cards)
and `config/supported.json`, not from any doc. Script:
`design.md` §0.

- **New crypt card type in play: Imbued.** 20 imbued crypt cards (all
  group 4, Nights of Reckoning; 7 creeds, 7 virtues). Life instead of
  blood, cost = starting life, creed instead of clan, virtues (one level)
  instead of Disciplines; they count as **mortal allies**, not vampires.
- **Incapacitation** instead of burning at 0 life: a new "controlled but
  not ready" region, the "burn an incapacitated imbued" Ⓓ action open to
  any minion, recovery for 3 conviction in the unlock phase.
- **Conviction** (3 library cards of the new type): played onto imbued in
  the unlock phase from hand **or ash heap**, one per imbued per phase,
  limit 5 per imbued, spent (burned) to pay `[N CONVICTION]` costs; an
  imbued entering play with none may take one from library, hand or ash
  heap.
- **Powers** (14 library cards of the new type): attached to an imbued by
  a +1 stealth action that unlocks the imbued on success; one copy each;
  "always on" effects plus effects used by **locking the power**, with
  the normal rules for the window (a reacting imbued must be ready and
  unlocked).
- **"Monster" and "mortal" as rules terms** the engine can query: monster
  = any vampire or non-mortal, non-animal ally or retainer.
- **The 45 Imbued-dependent library cards made whole** (grouped by
  mechanic in `design.md` §2), including the six parked entries: Blood
  Cult Awareness Network, Break the Code, Edge Explosion, Augur, Living
  Wood Staff, Angel of Berlin.
- **Existing-pool cards that meet imbued** made correct: the 22 distinct
  cards the official appendix lists as imbued-compatible or not (all
  `supported: true` today), and 5 more with direct imbued rulings
  (Pressing Flesh, Keystone Kine, Kindred Segregation, Tension in the
  Ranks, The Book of Going Forth by Night) — 27 in all.
- **Deck builder, play UI and AI** learn imbued (life, conviction stack,
  powers, incapacitated region; AI values and decisions for every new
  option).
- **Admitting imbued to the crypt pool** (`config/crypt-groups.json` and
  the "Vampire, never Imbued" gate in `scripts/build-registry.mts`) is a
  task **for the owner's approval**, done last, never by this proposal.

No **BREAKING** change to saved games or command logs: every new state
field is optional (the `ashHeap` / `contested` precedent).

## Capabilities

### New Capabilities
- `imbued-minions`: imbued as crypt cards — influence, entering play,
  life, creed, virtues, mortal-ally status, monster/mortal terms,
  incapacitation and recovery, interaction with vampire-only rules.
- `imbued-conviction`: the conviction card type — playing, the per-imbued
  limit, spending as a cost, the entering-play gain, the ash heap as a
  source.
- `imbued-powers`: the power card type — gaining one by action, the
  one-copy rule, always-on vs lock-to-use effects, requirements and the
  Edge Explosion exception.
- `imbued-card-pool`: which cards the pool admits and when — the 45
  Imbued-dependent library cards, the imbued clauses of existing-pool
  cards, the owner gate on admitting imbued crypt cards.
- `imbued-play-surface`: what a human sees and does (deck builder, table,
  prompts) and how AI seats decide every new option.

### Modified Capabilities
- none (`openspec/specs/` holds no main specs yet).

## Impact

- **Engine** (`src/engine/`): `state.ts` (minion fields — partly
  scaffolded already: `imbued`, `incapacitated`, card types `conviction` /
  `power`), `engine.ts` (influence, unlock phase, action pipeline, block,
  combat damage, end of action, referendum, contest), `derived.ts`
  (readiness, requirements, monster/mortal, capacity-as-cost),
  `handlers.ts`, `options.ts`. Full map: `design.md` §3.
- **Cards**: `src/cards/effects/spec.ts`, `compile.ts`, `cards.ts`;
  `scripts/build-registry.mts`; `config/supported.json`;
  `docs/card-status-by-set.md` (regenerated).
- **UI**: `src/ui/render.ts`, `decks.ts`, `deckbuild.ts`, `cardsearch.ts`,
  `cardinfo.ts`, `narrate.ts`.
- **AI**: `src/ai/heuristic.ts`, `search.ts`, `ml-agent.ts`,
  `ollama-agent.ts`, deck lists.
- **Docs**: a new `docs/imbued-design.md` (owner review before kernel
  code), `docs/partial-support.md`, `docs/pool-widening-design.md` §6.
- No new dependency. Multiplayer transport unchanged (state stays
  serialisable).
