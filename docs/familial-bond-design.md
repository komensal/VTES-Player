# Familial Bond [100699] — design

Reaction. "Requires a Laibon. Only usable on an action directed at another
Laibon you control or on a bleed against you. +1 intercept. If this block
fails, the acting minion may choose to make the action fail. If the action
succeeds, this Laibon may lock (after resolution) to enter combat with the
acting minion."

New effect `familialBond`, listed next to `modifyIntercept +1` in the mode:

- **Gate** (compile.ts, `case "familialBond"`): the action is directed at a
  minion that is not the reactor, is controlled by the reactor's controller and
  has sect `laibon`; or it is a bleed whose target is the reactor's controller.
  "Intercept required" [ANK 20200329] is `modifyIntercept`'s existing gate.
- **Resolution**: records `ActionFrame.familialBond = { laibon, cardName,
  cardId }`.
- **Failed block** (`askFamilialBondFail`, called from the three BlockFailed
  paths that leave the action in state A): an optional choice
  `familialBondFail` to the acting minion's controller; accepting is
  `failAction()`. Asked once per card (`failAsked`).
- **Success** (`resolveAction`, beside the other after-resolution offers): an
  optional choice `familialBondFight` to the Laibon's controller, only when the
  action succeeded and the Laibon is ready and UNLOCKED (a locked vampire
  cannot use "lock to fight", even by waking [PIB 20121107]). Accepting locks
  the Laibon and queues a follow-up combat Laibon vs. acting minion
  (`queueFollowupCombat`), which starts once the action is over.
- G00157 (Fail an Action) is the generic failed-action machinery; a failed
  action is `failAction()` like Ensconced's.

Judgement call (no ruling): the follow-up combat has the Laibon as the acting
side ("this Laibon … enter[s] combat with the acting minion").
