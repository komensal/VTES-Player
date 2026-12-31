# Undue Influence (102067) and Muricia's Call (101255)

## Undue Influence

"+1 stealth action. Requires an Anarch. Choose a vampire in your uncontrolled
region." One vampire is chosen at announcement for every version, whatever its
capacity; with none the card is unplayable (LSJ 20060623).

- `[chi]` — `uncontrolledSiphonToChosen`: chosen vampire, source crypt card and
  its Methuselah are all announced. Directed only when the source is another
  Methuselah's (p. 25). Both cards are re-derived at resolution.
- `[pre]` — `actionBleed` + `bloodOnBleedSuccess { anyVampire }`.
- `[qui]` — `addUncontrolledBlood { graduate }`: at or above capacity the
  vampire moves to ready through `moveUncontrolledToReady` (tax, cap, hooks).

## Muricia's Call

`searchHandOrLibraryPlay` gained `libraryOnly`, `requiresDiscipline` and
`extraLife`. The search now offers one option per version of the found card the
vampire can use (LSJ 20080803), where it used to take the first. The unlock is
`actionUnlockSelf { when: "endOfTurn" }`. A vampire who cannot employ retainers
is not offered the action.
