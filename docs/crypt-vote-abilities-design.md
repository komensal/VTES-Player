# Vote, cancel and fail-the-action abilities of crypt vampires (wave 531)

Four printed abilities that were empty in the registry.

- **Hartmut Stover** — static `againstVotersBurn`, read once at the tally from
  the CALLING minion: each vampire that cast any vote against burns 1 blood
  (per vampire, not per casting). Blood hunts have no calling vampire. The
  Edge clause is an ordinary discard-phase `phaseActs` entry.
- **Mustafa, The Heir** — `permanent.voteCoercion`, offered in the polling
  step to OTHER Methuselahs (`abilityAnySeat`) per older ready Toreador with
  blood. It reuses `changeVotes(…, forceCast)`, so the last user has the final
  say (LSJ 20090304-2) and a later choice by his controller is locked out. No
  use limit is printed; a direction he has already cast is not offered.
- **Victor Donaldson** — static `recoverCanceledCard`; after a cancelled card
  of that name is filed, the engine raises an optional choice.
- **Edward Vignes** — `permanent.failByBurning`: in `action.effects`, with no
  block attempt pending, burn any hand card that requires the Discipline in
  any mode (`cardRequiresDiscipline`) → `failAction()`.
