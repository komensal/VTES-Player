# Anarch Secession (100057)

Printed: "+1 stealth action. Requires a ready, non-anarch, titled vampire.
This vampire becomes Anarch. If he or she had a city title, put this card
on him or her as a title card to represent the title of baron of the same
city. Minions without titles cannot block this action." No rulings in the
snapshot.

Built from existing parts plus three small additions:

- Gate: `requiresTitled`, `requiresNotSect: ["anarch"]`, `requiresReady`.
- `blockRestriction who: "untitled"` -> `blockRestrictions.noUntitled`
  (derived.ts). An ally has no title, so it is barred as well.
- `actorBecomesSect` (resolveCardAction, success only): a PERMANENT
  `MinionSectChanged` with no override. A title that does not fit the new
  sect goes dormant through the existing reducer (primogen/prince).
- `attachSelf.onlyIfActorCityTitle`: `attachOnSuccess` now receives the
  actor. Only prince/baron/archbishop (`CITY_TITLES`) leave the card behind
  as `TitleGranted baron` with the actor's `titleCity`. Order in the engine:
  attach first (title still intact), then `resolveCardAction` changes sect.
  The momentary baron-while-Camarilla state is never visible to a decision.

Known edge (not modelled): a title card already on the vampire (Praxis
Seizure) stays attached after the title is replaced by the baron.
