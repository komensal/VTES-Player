# Wave 2 Verification — library cards 3.1–3.6

First six supported library cards by id. Each compared clause-for-clause
against `data/vtes-raw.json` and its handler in `src/cards/effects/cards.ts`.

| Task | ID | Name | Handler | Test | Status |
|------|----|------|---------|------|--------|
| 3.1 | 100001 | .44 Magnum | bespoke `magnum44` (cards.ts:43425) — strike 2R + optional maneuver | `permanents.test.ts`, `weapon-riders.test.ts` | correct |
| 3.2 | 100002 | 419 Operation | `actionStealth:1` + `putInPlayOnSuccess`; pool store + prey burn-Edge in overlay (cards.ts:33384) | `operation-419-audit.test.ts` | correct |
| 3.3 | 100003 | Aaron's Feeding Razor | `permanent.statics.hunt:1`, unique (cards.ts:3082) | `legacy-equipment.test.ts` | correct |
| 3.4 | 100004 | Abactor | `actionStealth:1` + `actionHunt:5` (+4 over base 1) + `bloodHuntAfterSuccess:true` (cards.ts:33400) | `abactor-audit.test.ts` | correct |
| 3.5 | 100005 | Abandoning the Flesh | only `modifyBleed:1` (cards.ts:20760) — **missing main clause** | `library-audit.test.ts` (name only) | **DISCREPANCY** |
| 3.6 | 100006 | Abbot | `actionStealth:1` + `attachSelf{unlockActor, conditional intercept:1 directedAtController}` (cards.ts:7847) | `conditional-statics.test.ts` | correct |

Tests for the five correct cards: 65/65 green.

## 3.5 — Abandoning the Flesh (100005) DISCREPANCY

Printed text (`data/vtes-raw.json`):
> Only usable if this vampire would be burned. Usable by a vampire in torpor.
> [dem] Instead, remove this vampire from the game (diablerie, if any, is
> canceled) and put this card in play. You can lock this card during a bleed
> action to give an acting vampire with Dementation [dem] +1 bleed. A
> Methuselah can have only one Abandoning the Flesh.

Handler (`cards.ts:20753-20762`) implements **only** the rider
`modifyBleed: 1, limited: true` (the "+1 bleed" clause). The **main clause**
— "when this vampire would be burned, instead remove it from the game and put
this card in play" — is **not implemented**:

- No `burnMinion` replacement for vampires in `src/engine/engine.ts`. The only
  burn-replacement is `stealAllyInsteadOfBurn` (for *allies*, The Book of
  Going Forth by Night, engine.ts:2397), which does not cover vampires.
- No bespoke `abandoningTheFlesh` handler anywhere.
- No entry in `docs/partial-support.md`, so the partial support is
  undocumented — the card reads as whole while its defining effect does
  nothing.

This is not a Wall Street Night marginal clause: the burn-replacement is the
card's reason to exist; without it the card does not do what it is for.

Options: (a) implement a vampire burn-replacement mechanism + bespoke handler
(engine work beyond a single verification wave); (b) remove 100005 from
`config/supported.json` until it is implemented; (c) record it in
`docs/partial-support.md` as a known deferral. Decision required from owner.
