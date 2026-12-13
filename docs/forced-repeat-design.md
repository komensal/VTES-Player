# "Attempt the same action" — Massassi's Honor [101186]

Verdicts: rules-judge 2026-12-13 (LSJ 20070808, 20080329, 20080409,
20090715; rulebook pp. 16, 18-19, 27).

## Play

Action modifier of the acting Osebo, offered while a block would succeed
(the Crypt's Sons window). One option per other choice: a ready unlocked
Osebo who could take that action. The card goes into play; the modifiers
and combat cards this Osebo already played this action move from the ash
heap onto it. The action card follows when the blocked action finishes (it
is only then in the ash heap, p. 27).

## The template

Every action remembers the menu option that announced it
(`ActionFrame.announced`, copied from `TurnFrame.announcing`). "The same
action" is a menu option equal to it in kind, card or source, parameters
and target, made by the chosen minion. A bleed also needs the same target
Methuselah. No second description of what an action is: eligibility,
requirements, cost and the once-a-turn limits are whatever the ordinary
menu says.

"Could take that action", asked in the middle of the first action, builds
that menu with the upper frames lifted off and the action card in hand,
then puts both back.

## The obligation

`TurnFrame.forcedRepeats`. While one is pending the minion menu holds only
the repeat, plus any other mandatory action (the player picks the order,
p. 19). No "end minion phase". A chosen minion that owes a different
mandatory action has no matching option, which is the stuck case.

Derived at the turn frame: no matching option → burn the card (cards on it
go with it). Once announced, the card is burned when the turn frame
surfaces again, so a rush combat or referendum of that action still has it.

## Cards on it

`storePlay.repeat`: only the chosen minion, only the action card before the
repeat is announced, and any of them during that action.

## Open (hard-cases.md)

Priority over other mandatory actions; whether the blocked Osebo may choose
itself once unlocked; a chosen Osebo locked and unlocked again. Built as:
player's choice; yes; only the state when the action is due counts.

## Limit

An action announced from outside the minion menu has no template, so the
card is not offered on it.
