# Consecration Rites (100413) — a card on a location

Printed: "Requires a ready archbishop, priscus, cardinal or regent. +1 stealth
action. Put this card on a location you control. You may burn this card to
cause an action directed at the location to fail."

## Shape
- Requirement: `requiresTitle: [archbishop, priscus, cardinal, regent]` (it was
  `requiresTitled`, which admitted any title).
- `putInPlayOnTarget { target: "location" }` — the Blood Tempering shape
  (`onCard:<id>` tag, seat-level entry, burns with the card it sits on via the
  generic `PermanentBurned` sweep) but for a location YOU control (seat level, or
  on a minion for equipment-locations). The target rides in the option id
  (p. 25); the action is undirected (own card). At resolution a location that left
  play or your control fizzles the action [ANK 20210124].
- The burn is the bespoke overlay `consecrationRites` (Ahrimane Protectorate's
  location clause): offered to the card's controller in `action.announce` /
  `action.effects` when `af.directed` and `af.targetPermanent` is the tagged
  location. Not offered while a block is being attempted or after a block
  [ANK 20260316, LSJ 20041022]; `failAction` is the shared machinery for the
  remaining Fail-an-Action rulings (G00157).

Tests: `tests/cards/library-verify-wave-412.test.ts`.
