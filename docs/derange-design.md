# Derange (100527)

"+1 stealth action. Ⓓ Put this card on a younger vampire. The attached vampire
is considered the same clan and sect as this acting vampire. The attached
vampire does not unlock as normal. During their unlock phase, they can burn 1
blood to unlock. The attached vampire can move this card to another vampire as
a Ⓓ action. Cannot be put on a Malkavian or Malkavian antitribu."

## Build
- Playing it: the registry clan icon (Malkavian / Malkavian antitribu) is the
  requirement on the ACTOR; the bar on the BEARER is `targetFilter.notClans`
  (new, read in the attachSelf enumerator). A vampire already carrying a
  Derange is considered Malkavian, so it bars a second one.
- `attachSelf.copyActorClanAndSect`: the actor's clan/sect are written to the
  entry's statics (`becomesClan`, `sectOverride`) when the card lands and never
  re-read [LSJ 20070707]. Clan change rides `clanChanges` (most recent wins,
  removal exposes the older one [LSJ 20021209, ANK 20200415]); the sect rides
  `syncSectOverrides` (override over the underlying sect, which keeps
  changing underneath [LSJ 20100811]; titles go dormant [RTR 20201130]).
- `bearerDoesNotUnlock` is the "does not unlock as normal" bar. The infernal
  pay-a-pool unlock is a separate option and stays [LSJ 20050114].
- `derange` handler (cards.ts): unlock-phase optional choice for the BEARER'S
  controller (burn 1 blood, unlock), and a granted Ⓓ move action modelled on
  Society of Leopold, without the +1 stealth. The moved card keeps its clan
  (engine `PermanentMoved` now applies `statics.becomesClan` generally).

## Judgement calls
- The bar on a Malkavian target is checked at announcement only; there is no
  re-check at resolution.
- The move action is offered to the bearer onto any other ready non-Malkavian
  vampire (no age rule: the card prints none for the move).
