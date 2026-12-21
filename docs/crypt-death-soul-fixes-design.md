# Crypt wave 337 fixes — control transfer, empty-library reorder, granted-cost fizzle, employ/recruit action types

2026-12-21. Found while verifying priority T2 G6 crypt vampires (`4.165`
Abderrahim, `4.168` Aitana, `4.171` Anxo Vilela, `4.172` Ashur-uballit,
`4.180` El Monseñor, `4.181` Eulogio Sánchez de los Reyes, `4.183` Frau
Schädel, `4.188` Huldu, `4.208` Verrix, `4.209` Ximena).

## 1. Self-attached crypt/ally entry control transfer (`ControlChanged`)

`buildGame` stamps `controller: seat` on a minion's own self-attached entry
(`a.card.id === m.id`). In `src/engine/engine.ts` `case "ControlChanged"`,
the loop skipped self entries (`if (a.card.id === m!.id || a.controller !== undefined) continue;`),
leaving `a.controller` pointing at the previous controller. When a vampire
with a printed ability (`Abderrahim`, `Ashur-uballit`, `Eulogio`, `Huldu`)
changed control, its ability remained gated to the old controller.

Fix: on minion `ControlChanged`, always update `a.controller = ev.to` when
`a.card.id === m!.id` (rulebook p. 16: a minion's own text belongs to its
current controller).

## 2. Eulogio `reorderTop` on an empty library (`[LSJ 20030512]`, `[LSJ 20060620]`)

An empty library still exists (`[LSJ 20030512]`, `[LSJ 20060620]`), and
Eulogio's granted action also unlocks him. Previously `answers()` in
`src/cards/effects/compile.ts` broke out when `library.length === 0`,
blocking the action completely.

Fix: remove the `library.length === 0` announcement guard in `answers()`,
and only push the `reorderTop` choice frame in `resolveGrantedAction` when
`library.length > 1` (0 or 1 cards need no ordering prompt).

## 3. Unpayable granted-action blood/pool cost fizzles (`[RTR 20011007]`, `[TOM 19960514]`, `[ANK 20210124]`)

When a granted action reaches resolution and the acting minion no longer
has enough blood (or the controller lacks enough pool) to pay
`af.grantedCost`, the cost must be paid as much as possible and the action
succeeds with no effect ("fizzles"). Previously `engine.ts` emitted the full
`BloodBurned`/`PoolBurned` amount (clamped by the reducer) and still ran
`resolveGrantedAction` (so Eulogio could still unlock and reorder after
burning down to 0 blood mid-action).

Fix: in `applySuccessEffects`, check available blood/pool against
`af.grantedCost.blood`/`pool`. When short, burn what is available and set
`af.grantedEdgeCostUnpaid = true` so `resolveGrantedAction` and rush
combat are skipped.

## 4. Action cards that employ/recruit carry `"retainer"` / `"ally"` action types (`G00132` `[TOM 19960130]`, `[LSJ 20091207]`)

An action card whose mode employs a retainer or recruits an ally (e.g.
`Biothaumaturgic Experiment` `[tha]`) is an employ/recruit action for
conditional statics such as `Frau Schädel`'s `+1 stealth during recruit
and employ actions`.

Fix: add `CardHandler.extraActionTypes?(mode)` compiled in `compile.ts`
for `cardType === "action"` modes containing a single-type `playFromHand`
or `searchEquip` targeting `"ally"` or `"retainer"`. Merge it into
`ActionAnnounced.cardTypes` (`src/engine/engine.ts`) and
`actionCardTypes()` (`src/engine/derived.ts`), keeping `costTypes`
unchanged so play-cost modifiers still price the card as an action card,
and without adding `"equipment"` so `unlockAfterEquip`'s `said.cardTags`
check is unaffected (equip actions keep using `isEquipAction`).

## 5. Defense-in-depth on `preventForOther` retainer packets

Add `!pd.retainer` to the `preventOther` guard in `compile.ts`
`abilityOptions` so `abilityOptionsFor` itself never reports `Huldu` (or
`Opikun`) as legal for retainer-targeted damage (`Target Retainer`),
matching `engine.ts` and `compile.ts` hand-card checks.
