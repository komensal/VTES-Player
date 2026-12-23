# Blessing of Chaos — discipline bars on opposing vampires

Status: built (v0.15.83), wave 375. Card 100182; ruling LSJ 20080818.

## Printed text

"[dem] Put this card on this vampire. In combat, opposing vampires cannot
play cards requiring [dem], [chi], [dom] or [pre]. If this vampire attempts
to block, the acting vampire cannot play action modifier cards requiring any
of those Disciplines until the end of the action. [DEM] As above, and
minions cannot perform actions requiring any of those Disciplines directed at
this vampire." LSJ 20080818: the prohibition applies from the moment the
vampire attempts to block until the end of the action, even if he fails to
block.

## Statics (`PermanentStatics`)

- `barsOpposingDisciplines: string[]` — the combat clause and the block clause.
- `barsDirectedActionDisciplines: string[]` — the [DEM] clause only.

The basic mode attaches the first, the superior mode both.

## Where they are read

`canPlayMode` is the one per-minion gate every compiler funnels through, but
it is given no state. The `options` wrapper added by `addDisciplineBarScope`
(end of `compileSpec`) scopes the state, combat frame and action frame it was
handed around the enumeration (the `inscriptionUse` pattern), so the gate can
ask "who is opposing this minion" without a signature change at ~30 call sites.

- Combat clause: m is a combatant; the OTHER combatant's attached cards bar
  every card whose mode requires a listed Discipline.
- Block clause: m is the acting minion; every minion in
  `ActionFrame.blockAttemptedBy` bars action modifier cards the same way.
  `blockAttemptedBy` is pushed where `BlockDeclared` is emitted (both sites),
  so a block that is later cancelled or fails still counts (LSJ 20080818).
  The action-modifier restriction has no observable difference from "any
  card" at this point in an action (the actor has nothing else to play
  during the attempt), so it is not separately tested.
- Directed clause: a post-filter on the options of an ACTION card: a
  `playCard` option whose `params.target` is a minion bearing the static, and
  whose mode requires a listed Discipline, is dropped. Action cards that name
  their target some other way than `params.target` would escape it; none in
  the pool that require these four Disciplines do (Condemnation: Mute [chi]
  is the exercised case).

## Not covered

Granted (non-card) actions never require a Discipline, so the directed clause
cannot touch them.
