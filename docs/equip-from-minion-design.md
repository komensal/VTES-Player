# Equip from another minion — the basic action's second form

Source: rulebook (fifth edition), **Equip**: "Who can equip: any ready
minion. Cost: … none, when equipping from another minion you control.
Default target: none. Undirected action. Default stealth: +1.
*Effect when equipping from another minion you control:* Equip with an
equipment card currently possessed by one of your other minions. More than
one equipment card can be taken from a minion in a single action, but the
equipment you wish to take must be announced as the action is announced. If
the action is unsuccessful, the equipment remains where it is."
Ruling ANK 20180719-3 (Clan equipment group): once in play, equipment can be
equipped from the minion it is on by another minion that does not meet the
requirements.

Owner approval: hard-cases.md, 3.175 ("build", 2026-12-06).

## 1. Shape

- A `takeAction` option, id `equipfrom:<actor>:<cardId>[,<cardId>…]`,
  `action: "cardEffect"`, `equipCards: [...]`. No new `ActionKind`: the
  existing kind lists (Eze's `actionKinds`, the AI's block scoring) already
  mean "an action that is not one of the four basic ones".
- `ActionFrame.equipMove` carries the announced cards ("announced as the
  action is announced", p. 25). `card` stays null; cost none.
- Undirected, inherent +1 stealth, locks the actor, blockable like any
  action. Success → `EquipmentMoved` (the SAME entry moves: counters, lock
  state and attached stacks travel with it). Blocked → nothing.

## 2. Legality (`equipTakeLegal`)

- Actor: any ready (can-act) minion of the seat, allies included; not
  `cannotBeEquipped`.
- Card: a real equipment entry (`isEquipment` + tag `equipment`, not the
  typeless `notEquipment` leftovers), on **another** minion of the same
  controller, controlled by that controller; not `untouchableWhileBearerReady`
  with a ready bearer.
- One-per-minion classes are asked of the actor (`CardHandler.equipExclusive`,
  stamped by `compileEquipment` from `exclusiveKey` / `alsoExclusive` / the
  `vehicle` tag): Kevlar Vest, vehicles, Living Manse, Laptop Computer…
  Two cards in one announcement may not clash with each other either.
- **Requirements are not asked** [ANK 20180719-3]. Costs are not paid.

## 3. Enumeration

ONE source minion per action ("Equip with an equipment card currently
possessed by one of your other minions. More than one equipment card can be
taken from a minion in a single action"). For each source: every
non-empty compatible subset of its cards (cap: past twelve cards on one
minion, every single, every pair and the whole set). Cards of two sources
are never offered together (wave-183).

## 3b. The action is an equip action

- Helicopter comes locked when taken this way [LSJ 20100119] —
  `resolveEquipFromMinion` locks it after the move.
- Unlicensed Taxicab: +1 stealth on the action equipping it, also with other
  equipment in the same action [LSJ 20060222] (`CardHandler.extraEquipStealth`,
  read in `announceAction`).
- `onlyDuringEquip` (Hag's Wrinkles) is true for the equip-from-minion action.

## 4. Resolution

Each announced card is re-checked at resolution: gone, or moved, or no longer
legal → it stays, the rest move.

## 5. AI

Legal, never a plan: `heuristic.ts` scores an `equipCards` option below
`pass`, so the bots only ever make the move by fuzz or by a human.

## 6. Not covered

Equipment held by a *minion of another Methuselah* is not "your other
minions" and is never offered. Retainers and locations are not equipment.
