# Votes provided against, and unlocks owed after the referendum (v0.14.73)

## G00159 "gains votes against" (Loyalist, Wrong and Crosswise, Protected District)

- Not offered to a vampire voting (or turned) in favor [LSJ 20031115].
- On resolution the grant is followed by `changeVotes(minion, false, true)`:
  the vampire is fixed against and its votes are cast at once [LSJ 20031119].
- Each cast records `provided`, the part a card gave "against". `changeVotes`
  leaves it out while the vampire is turned in favor and puts it back when it
  is turned against again [LSJ 20031115].

## Warsaw Station (102149)

- The unlock is carried on `ActionFrame.unlockAfterConclusion`; when a
  referendum is called it moves to the referendum frame and applies when that
  frame leaves (resolved or cancelled), re-checking the clan [LSJ 20090216]
  [ANK 20180922] [ANK 20250120].
- **Ordering (v0.15.09):** on a passed referendum the concluded unlock is
  applied after `applyReferendum`, not before it: "after the action is
  resolved and the referendum (if any) concluded" [LSJ 20090216]. This is
  observable with Domain Challenge (RTR 19941109): the still-locked acting
  Nosferatu counts before Warsaw Station unlocks them.
- The rescue prints no timing: offered in every ability window except the
  damage windows that open only when something answers damage.
- An acting vampire that fell to torpor during the action and is brought back
  (`endedByFall`) cannot continue or succeed [ANK 20220218] [LSJ 20090325-2].
  A torpid actor that is not brought back is unaffected (it may still play
  continuation modifiers, rulebook p. 34).

## Creeping Sabotage (102213)

`bloodCostPerOwnCopy`: X counts the copies already in play under the acting
minion's controller ("The first Creeping Sabotage costs 0 blood", p. 48).
