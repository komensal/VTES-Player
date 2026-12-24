# The Framing (100786)

Print: "+1 stealth action. Requires an anarch. Ⓓ Put this card on the acting
anarch and choose a ready minion. If the anarch with this card is blocked,
this card is burned. Then the blocking minion enters combat with the chosen
minion instead of this anarch (or the action ends with no combat if that
combat cannot occur)." No rulings.

- Spec: `putInPlayOnTarget { target: anyMinion, onActor, directed,
  targetFilter.notActor }` (the Anima Gathering / Divine Sign shape: the card
  sits on the actor, the minion chosen at announcement is its `chosenMinion`)
  plus the new static `redirectBlockToChosen`.
- The card lands only when the action RESOLVES (p. 27), so "blocked" is a
  LATER action of the anarch. Engine: where a successful block would push the
  actor/blocker combat, an actor carrying the static burns the card and the
  BLOCKER enters combat with the chosen minion instead. No combat when the
  chosen minion left play, is in torpor, or is the blocker itself.
- Test: `tests/cards/library-verify-wave-497.test.ts`.
