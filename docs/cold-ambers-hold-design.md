# Cold Amber's Hold (100375)

Printed: "Ⓓ Give this card to another Methuselah and move an action card from
that Methuselah's ash heap to this card. The chosen action costs that
Methuselah's vampires an additional blood. Any vampire can move up to 4 blood
to this card as a +1 stealth action. Burn this card when it has 4 blood
counters. A Methuselah can have only 1 Cold Amber's Hold." G00028 [LSJ
20021128]: if it leaves play, the card on it is burned.

## Build
- New effect `giveWithAshAction` (spec.ts). Enumeration (compile.ts): one
  option per other, standing Methuselah without a copy in play, per action-card
  NAME in their ash heap; params `to` (seat) and `pick` (card id), fixed at
  announcement (p. 25). The action is directed at `to`.
- `putsInPlayOnSuccess` gained `toSeat`: the card enters play under THAT seat
  and controller. Ordinary `storeCard` (from ash heap) holds the picked card;
  the existing leave-play code burns held cards (G00028).
- Tax: `playCostMod {cardName: held, +1 blood, controllerOnly}` on the entry,
  set in `resolveCardAction`; read by `playCostFor`.
- Blood moving (cards.ts `coldAmbersHold`): `actionOptions` for every ready
  vampire of the deciding seat, 1..min(blood,4); `announceEntryAction` with
  +1 stealth; blood moves at resolution only (blocked = nothing, p. 27);
  burns at >= 4 counters; one use per vampire per turn (p. 20).

## Open (rules-judge opus, UNSURE) — see hard-cases.md
1. Target with no action card in its ash heap: built as NOT offered.
2. Directedness of the blood move: built as directed at the controller when
   another Methuselah's vampire acts, undirected for the controller's own.
Decided SURE: overflow is allowed (3 + 4 = 7, burns); any vampire; tax on
vampires only.
