# Secrets of New York + Brazil (SoNY / NBr) — design and ledger

Two V5 precon bundles added to the pool: **SoNY** (Secrets of New York, 32
cards) and **NBr** (the Brazilian product, 31 cards — its official English
name is unconfirmed; the set name `"Fifth Edition (Brazil)"` is ours). 63 new
cards: 37 vampires, 26 library cards. Set names in `config/v5-sets.json`:
`Fifth Edition (Secrets of New York)`, `Fifth Edition (Brazil)` (same pattern
as `Fifth Edition (Anarch)`). They are precon bundles of KRCG set `V5`, not
standalone sets.

## 1. Data pipeline (the finding)

KRCG moved `https://static.krcg.org/data/vtes.json` to a new schema
(`printed_name`, `prints[…]`, set codes only), which broke `cards:fetch` and
`cards:sets`. The legacy `data/vtes-raw.json` (git-ignored) cannot be
re-fetched.

* `npm run cards:fetch` now writes `data/vtes-raw-v2.json`.
* `npm run cards:graft` (`scripts/graft-krcg-v2.mts`) merges the 63 new
  cards, in the legacy shape, into `vtes-raw.json` (4212 cards in total).
* Then `npm run cards:registry` as always.

## 2. Mechanics added (each has a test in `tests/cards/new-sets-*.test.ts`)

Vampires (waves 1–6): `aggravatedOnly` on `preventSelfEachCombat`; boost
`bleedActionOnly`, `forOther`; `stunOnReferendumFail`; `bleedTransfer` +
`TurnFrame.bonusTransfers` (banked transfers: Julia — see §4);
`playsAsTitle`; `combatStartDiscard`; `rushedBy.titled`;
`directedAtControlledCard`; `votesWhenCalling.perOtherControlled`;
`noVotesAgainstCallerTitles`; `pollingAbility.do cryptTopOlder`;
`discardFor` now honours `requiresReady` (the field was PRINTED on specs and
had no reader — a spec field with no reader is a partial card);
`corruptOnDamageInflicted`; `corruptAfterDirected`; `grantedAction` filters
`targetTitled`, `stealLocation`, `moreLocationsThanYou`; `equipAtUnlock`
(+ `PermanentInPlay.usedThisGame`); `lockToEndOthersCombat`; `lockOnDirected`;
`discardToUnlock`; `discardToReduceBleed`.

Library:
* `additionalStrike.handBonus` → `CombatFrame.forcedAdditionalHandBonus`
  (Meia Lua superior: the forced additional hand strike deals +2).
* `strikeDamage.retainerDamage` (Hálito Negro): damage to every retainer on
  the opposing minion; a dodge by the foe spares them.
* `strikeAttachToVictim.atRoundEndIfMoreDamage` → `attachToVictim.atRoundEnd`
  (Chave de Braço superior): decided at the end of the round — attached only
  if the range is close and the striker inflicted more damage than it took,
  otherwise burned.
* `bearerCanBurn.orLife` (Chave de Braço: 2 blood, or 1 life for an ally).
* `grantedAction.otherSeatsOnly` (Cãoera steals only from other Methuselahs).
* `PermanentStatics.bleedPerLifeAbove` (Cãoera).
* `store.fillOnEntry.from: "handOrAsh"` (Aaron Fletcher).
* `enterDisciplineChoice`, `unmovable`, `torporBearerWhenBurned` (Vial of
  Zapathasura's Vitae). `unmovable` is checked in `changePermanentControl`,
  `moveAttachment` and the two granted-action enumerators; the strike-steal
  enumerators only take weapons, which the Vial is not.
* Respected Representative: a `permanent` card with `statics.bloodOnEnter`
  adds the blood where `grantsTitle` is emitted (the generic onEnterPlay hook
  is not reached on the master attach path).
* `huntingGround.onlyEmpty` (Circulatory System Outlet).
* Backroom Deal / Emboldened Councilor: spec only. New usability rule
  `actingIsCamarilla` (the acting vampire must be Camarilla); the "other than
  the acting vampire" and "locked primogen" halves reuse `byOtherVampire` and
  `byLockedMinion`; "requires a primogen" is `requiresTitle`.
* `lockReorderLibrary` + `reorderUnlockOnly` + `reorderThenBottom`
  (St. Patrick's Cathedral).

## 3. Not implemented — and why (they stay out of the playable pool)

Every one is a card of its own (no half cards, CLAUDE.md "No partial cards").

* **Kali (201803)** — "Once each turn, if Kali is ready, you can discard 1
  card at random to reduce the cost of a location card or equipment card you
  play by 1 pool." Needs an optional, paid discount across two play paths
  (a master location pays pool at play; minion equipment pays at action
  resolution through `paymentSplits`/`costFromCards`).
* **Allies with several bespoke clauses**: Father Anthony (cards requiring a
  discipline cost that vampire +1 blood while in combat; "strike: dodge or
  strike: stun"), Iara (lock to give −1 intercept, then enter combat with
  and lock the blocker instead of the block), Ron Zertnert (prevent 1 each
  combat; press-step lock for 1 unpreventable damage), Mulher de Branco
  (burn unless 3 ash-heap cards are removed; shuffle into library after a
  bleed to deal 2).
* **Locations**: Academia de Campeões (two Potence combat cards from the ash
  heap to the bottom of the library in any order), The Art Hole (unlock a
  primogen after a successful action; titled Camarilla vampires steal it),
  Bar Último Trago (mutual environmental damage and no equipment in a
  blocked combat), Convento da Penha (any Methuselah may lock it for +1
  stealth in a political action; others pay the controller 1 pool),
  Destilaria Estrela da Paraíba, Double Spiral Corporation (lock to discard,
  +1 transfer, stealable), Palavra Sagrada (lock a Caitiff for stealth or
  intercept to another vampire).
* **Porto de Santos** — every Methuselah looks at up to 3 crypt cards and
  moves one to its uncontrolled region, the others to the bottom.
* **Deadly Secrets** — the [OBF] mode forces a vampire to abstain AND, "after
  action resolution, if the referendum was successful, you can draw 1 card":
  a rider that must wait for the referendum outcome after the action frame
  is gone. No existing primitive carries it.
* **Information Exchange** (allocate 3 points and look at a hand), Lambreta
  (a vehicle that gives −1 intercept to the blocker).

## 4. Known deviations

* Julia's banked transfer: the bonus transfer is added to the turn frame and
  is only usable in the influence phase of the same turn.

## 5. Findings in the existing code

* `permanent.requiresReady` on `discardFor` had no reader (fixed).
* Pre-existing empty `flatCrypt` specs: Fatima al-Faqadi, White Lily,
  Castiel. Pre-existing partial legacy cards: Karl Schrekt, Khay'tall.
