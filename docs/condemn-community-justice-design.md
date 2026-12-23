# Condemn the Sins of the Father / Community Justice (v0.16.19)

- **Condemn**: `lockYoungerOfClan { burnBlood? }`. The clan is chosen at announcement
  (one play option per clan with a younger vampire in play, `play:…:qui:<Clan>:<id>`);
  the action is directed at every OTHER Methuselah controlling such a vampire
  [RTR 20081119, ANK 20180917]. Younger-ness (capacity < acting vampire) is re-derived at
  resolution; all matching vampires lock, at [QUI] each also burns 1 blood.
- **Community Justice**: `burnRecentDiablerist` is now a target rider (`params.target`).
  Candidates: vampires whose `diablerieClanTurns[<acting clan>]` is after the end of the
  actor's controller's last turn (LSJ 20020429: your last turn does not qualify, the
  current one does). `DiablerieCommitted` carries `victimClan`; the reducer stamps it.
  Requires an Independent or Anarch vampire (`requiresSect`).
