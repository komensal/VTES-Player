# Din of the Damned (3.544, 100544)

> "Only usable on an undirected action as the action is announced. Equipment
> and conviction cards cannot grant intercept this action (any intercept they
> grant is lost). Reaction cards (and powers) that grant intercept for this
> action cost an additional blood or life."

Rulings: G00052 (ANK 20190425: played before modifiers not explicitly "as the
action is announced"; ANK 20181208: replace the action card first).

## Parts

1. **Window** — `usable: ["onlyUndirected", "onlyAsAnnounced"]`, both existing
   gates (Soar, Mantle of the Moon). The clan icon (Harbinger of Skulls) is a
   requirement on the playing minion.
2. **Equipment intercept is lost** — new effect `barEquipmentIntercept` sets
   `ActionFrame.noEquipmentIntercept`. `uncappedIntercept` (derived.ts) skips
   every attached entry tagged `equipment` (static `intercept`,
   `interceptDirected`, `watchChosen`, `trackerOf`, `interceptForPlayer`,
   `interceptOnModifier`, conditional statics via `conditionalStatic`'s new
   `skipEquipment` flag). Read live, never stored.
3. **Reactions that grant intercept cost +1 blood or life** — a frame-scoped
   `playCostMod` (`pays: "bloodOrLife"`, `cardTypes: ["reaction"]`) with the new
   filter `grantsIntercept`, matched on `PricedCard.grantsIntercept`, which
   `CardHandler.grantsIntercept(mode, variant)` answers per MODE
   (`modifyIntercept`, `grantIntercept`, `grantInterceptForDifferentDisciplines`,
   `grantBurnForIntercept`). Same machinery as Consign to Oblivion.

## Not modelled (nothing to read it)

- Conviction cards: the Imbued are a parked change; no conviction card is in
  the engine.
- "Powers": rules-judge (opus, SURE) = the Imbued Power card type; retainer abilities and static intercept are not taxed. Imbued are a parked change.
  paid for as an action-time grant.
- Intercept on the ACTING minion's equipment given to blockers
  (`blockerInterceptMods`) is a penalty/bonus defined by the actor's card,
  not intercept granted to the blocker by equipment; left as is.

Tests: `tests/cards/library-verify-wave-427.test.ts`.
