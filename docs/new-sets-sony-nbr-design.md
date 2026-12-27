# Secrets of New York + Noites Brasileiras (SoNY / NBr) — design and ledger

Two V5 card products (NOT decks — sold as cards; `NOT_DECK_SETS` in `build-registry.mts` keeps them out of the precon list) added to the pool: **SoNY** (Secrets of New York, 32
cards) and **NBr** (the Brazilian product, 31 cards — official name *Noites Brasileiras*, per the VEKN card-lists page
updated 2026-11-01). 63 new
cards: 37 vampires, 26 library cards. Set names in `config/v5-sets.json`:
`Fifth Edition (Secrets of New York)`, `Fifth Edition (Noites Brasileiras)` (same pattern
as `Fifth Edition (Anarch)`). They are bundles of KRCG set `V5`.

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

## 3. Later waves (all 63 cards are now implemented)

Every remaining card was built in v0.17.45–0.17.50; nothing is left out of
the pool. New mechanics, each behind the same spec/handler interface:

* Locations: `clanLockPatron` (Palavra Sagrada), `lockAfterSuccess.unlockPrimogen`
  (The Art Hole), `lockAshToBottom` (Academia), `lockDiscardCard` +
  `transferAbilities.gain` (Double Spiral), `politicalStealthFee` (Convento),
  `directedIntercept` (Destilaria), `blockBrawl` (Bar Último Trago: an
  ability offered in the first `combat.beforeRange` window of a block combat;
  `ops.setBarCombat` bars equipment both ways and pushes a one-shot round-one
  1R rider), `cryptTopSplit` + `oncePerGamePerSeat` (Porto de Santos).
* Allies: `discardForDiscount` (Kali), `preventPerCombat` + `pressSnipe` (Ron),
  `lockRedirectBlock` (Iara: `blockRedirectTo` on the action frame, the redirected
  minion fights the blocker), `shuffleForBleedDamage` + `enterPlayAshCost`
  with `count`/`anyCard` (Mulher de Branco), `strikeDodgeOrStun` + an
  opposing-bearer `anyDiscipline` cost mod (Father Anthony).
* Equipment/political: `lockBlockerPenalty` (Lambreta),
  `refAllocateBurn.chooseAmongAllocated` (Information Exchange),
  `drawAfterEffects` (Deadly Secrets: a referendum after-effect, so it only
  runs on a pass — only a pass opens the aftermath).

## 4. Known deviations

* Julia's banked transfer: the bonus transfer is added to the turn frame and
  is only usable in the influence phase of the same turn.
* Double Spiral's discard is offered only in own-turn `turn.*` windows.
* Academia de Campeões: the cards are picked one at a time; pick order is
  the placement order.
* Ron Zertnert's "inflict damage" uses environmental damage (not a strike).
* Deadly Secrets: the "you can draw 1 card" is drawn automatically (drawing
  is never a cost), and "another vampire" is any vampire the engine's
  `forceAbstain` target list offers.
* Bar Último Trago is offered in the first before-range window, so equipment
  effects resolved before that window (none exist) would not be barred.
* Costs checked against KRCG v2 (2026-12-27): `cost: null` means the card
  has no cost (e.g. Bar Último Trago); every printed cost is carried.

## 5. Findings in the existing code

* `permanent.requiresReady` on `discardFor` had no reader (fixed).
* Pre-existing empty `flatCrypt` specs: Fatima al-Faqadi, White Lily,
  Castiel. Pre-existing partial legacy cards: Karl Schrekt, Khay'tall.
