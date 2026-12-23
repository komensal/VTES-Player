# Blood of Sandman (wave 379)

Card text: "[tha] +1 stealth action. Ⓓ Burn an ally. [THA] +6 stealth action. Ⓓ Put
this card on a ready locked younger vampire. Reaction cards the attached vampire
plays while locked are canceled as they are played (their cost must be paid still).
Burn this card if the attached vampire is in torpor."

- `actionBurnAlly` (spec/compile): target chosen at announcement (any Methuselah's
  ally, `untargetableBy` respected), directed at its controller, re-checked at resolution.
- `putInPlayOnTarget.requireLockedTarget`: only locked targets offered (with the existing
  `targetFilter` kind vampire / ready / `youngerThanActor`); at resolution an unlocked
  target fizzles the action (cost paid, successful, no effect) [G00078, ANK 20210124].
  Handler returns `requireLockedBearer`; the engine checks it beside `lockBearer`.
- `statics.cancelsBearerReactionsWhileLocked`: when a reaction frame is PUSHED by a locked
  minion carrying such an entry, `markCanceled(frame, false)` — the cost stays paid [G00155].
- Torpor: `burnOnTorpor` on an attached card burns THAT CARD. Before this wave the engine
  burned the vampire (`burnMinion`) for any entry with the flag — wrong for Repulsion [OBE],
  Elemental Stoicism and now this card; only a vampire's own entry (Julius) burns the vampire.
