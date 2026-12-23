# Unlock-phase mutual torpor (Baltimore Purge)

Card text: "During your unlock phase, burn this card and each other Methuselah
chooses a ready vampire they control who is not older than this vampire; if
you control a ready Lasombra, you choose the vampires instead; this vampire
and the chosen vampires go to torpor."

- `permanent.unlockPhaseMutualTorpor` (spec.ts) compiles in `compile.ts` to an
  `onAnyUnlock` hook gated on the CONTROLLER's unlock phase.
- The card burns first, then the choosers are asked one after another. Each
  answer is accumulated in the `purgeChoose` frame's params (`picked`, `rest`);
  only after the last answer do the bearer and every chosen vampire go to
  torpor together [LSJ 20050111].
- Not an action: Secure Haven does not protect [PIB 20121028].
- "Not older" = capacity <= the bearer's, always, also when a ready Lasombra
  makes the controller the chooser [ANK 20210529]. A seat with no eligible
  vampire is not asked.
- The Ravnos +1 stealth is `actionStealthIfActorClan`, read at announcement.
