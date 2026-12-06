# Jar of Skin Eaters (101020)

Printed: "Weapon. The bearer may use this weapon only if it has a blood on it.
Strike: 3R aggravated damage. This minion may inflict 3 aggravated damage on
another minion as a Ⓓ action. Burn after either use. Any Gargoyle enslaved to
this vampire may move 1 blood to this card as a +1 stealth action."
Requires Tremere or Tremere antitribu (either clan suffices) [ANK 20190203].

## §1 — Strike (built, v0.13.36)
`weapon: { damage: 3, ranged: true, aggravated: true, burnAfterUse: true,
requiresBloodOnCard: true }`. `requiresBloodOnCard` is a gate on the strike
OPTION (`entry.counters >= 1`), beside `usableOnce`. `burnAfterUse` is the
existing resolve-time burn [LSJ 19981006 / 20001127-2 / 20010806-1]: combat
ending first leaves the Jar alone. The Ghoul Retainer ruling [ANK 20171003]
cannot be exercised: retainers are not combatants in this engine.

## §2 — Ⓓ damage action (built, v0.13.36)
`grantedAction: { do: "damageMinion", amount: 3, aggravated: true,
burnSelfAfter: true, anyMinion: true, directed: true }`. New flags
`aggravated` and `burnSelfAfter` on the grant: the card burns when the action
RESOLVES (a blocked action leaves it) and the existing equipment-fizzle rule
(RTR 19960221, G00139) covers a Jar moved away. Reading kept literal: the
blood gate is in the weapon sentence, so the action needs no blood.
Assumption recorded: targets are READY minions (the shared `damageMinion`
enumerator), as for every other "inflict damage" grant.

## §3 — Gargoyle blood move (NOT built — queued)
"Any Gargoyle enslaved to this vampire may move 1 blood to this card as a +1
stealth action." Two gaps: (a) the engine has no slave trait — a minion's
master clan ("Tremere slave", "Camarilla Tremere slave", "Sabbat Tremere
antitribu slave"; 8 of the 23 Gargoyles have none) is nowhere in state; (b)
`grantedAction` is announced by the minion the card is ON, but here the actor
is a DIFFERENT minion (the Gargoyle) moving its own blood to another's card.
Until both exist the Jar can never gain a blood, so its strike is unreachable
in play: the card stays UNTICKED.
