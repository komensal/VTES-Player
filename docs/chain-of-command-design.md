# Chain of Command (100316) — design

Printed: "+1 stealth action. [dom] Put X younger vampires from your uncontrolled region in play with 1
blood from the blood bank each (and with any blood they already have). You cannot choose any unique
vampires already in play. Those vampires must bleed. When one of them bleeds successfully, or when
all that can bleed have, move them all to the bottom of your crypt. [DOM] As above, but move X+1
younger vampires." Cost: X blood. Rulings: LSJ 20040722, LSJ 20040616, LSJ 20040518-2, G00002 LSJ 20041201.

## Decisions
- Spec effect `commandVampires { extra }` (0 at [dom], 1 at [DOM]). X rides as `xBlood` (paid on
  success, like Bloodlust); the vampires are picked before announcement (`prePlayPicks`, p. 25).
  Picker is the generic pre-play picker; its label also reads uncontrolled names.
- "Younger" = capacity below the acting vampire's. "Unique vampires already in play": every crypt
  vampire is unique (`nonUnique` tokens excepted), so any same-named vampire in play, in any region
  or seat, excludes the candidate. Two copies of one vampire among the picks is refused
  [LSJ 20040722]. Resolution re-derives the eligible set (a copy that entered meanwhile is skipped).
- Blood: +1 counter (bank) then the ordinary `moveUncontrolledToReady`, so capacity caps the total.
- The group: `MinionState.commandGroup` (set by `VampiresCommanded`). The mandatory-bleed generator
  treats a commanded vampire like a Spirit Marionette loan (bleed, or a bleed card; hunt first if it
  must hunt). `settleCommandGroups` (inside `settle`, only while the turn frame is on top, i.e.
  between actions) moves the whole group to the bottom of its owners' crypts when one member's bleed
  succeeded (`CommandBleedSucceeded`, from `finishAction`) or when no member `commandBleedPossible`
  (LSJ 20040518-2). Cards on them burn first. A burned member simply leaves the group [LSJ 20040616].
- Crypt cards go to the crypt, never the library [LSJ 20041201].
- "Bleeds successfully" = a bleed action of a member that succeeded; a blocked/cancelled one counts as
  "has bled" only.

Tests: tests/cards/library-verify-wave-384.test.ts.
