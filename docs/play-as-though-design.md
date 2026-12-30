# Playing cards "as though" having a Discipline (Ian Forestal)

Card text (200616): "Sabbat: Ian may play cards that require a Discipline as
though he has the basic level of that Discipline. Each Master: Discipline card
placed on him gives him the superior level of that Discipline."

- Static `playsMissingDisciplines` on his self-attached entry. He does not
  HAVE the Discipline [LSJ 19980303]: `disciplinesOf` is unchanged. Only
  requirement checks use it (`disciplineOk`, and `playLevelOf` in the bespoke
  handlers that gate a card play on a Discipline).
- Basic only, never flight, never a Discipline he is barred from using.
- A multi-Discipline requirement (`{ all }`) may have one missing member filled
  [LSJ 20011217]; a multiDiscipline card borrows one clause, and the player
  picks it (one option per clause, `variant`).
- "Master: Discipline" cards are the attached entries tagged `discipline`; on
  him their boost becomes superior (`ownDisciplines`).
- Not covered: a second "as though" source (Infernal Familiar) grants nothing
  in the engine today [LSJ 20020218].

## Printed ranged blood-steal

`rangedStealStrike` (Goratrix 2, Anastasz 1): offered every strike at any
range, never spent, removed with hand-strikes-only like other card strikes.

## Ash-heap stores

The Erciyes Fragments and Maabara print no timing: offered in every window the
controller already gets [ANK 20200616], never while a card is being played
[RTR 20040501]. The chosen card is public in the log [ANK 20200523].

## Stored copies (Inceptor, v0.18.08)

`statics.playsStoredCopiesAsSuperior`: a mode of a card whose name is stored
on that entry passes `canPlayMode` at basic and superior. Read by the gate
only, so the vampire gains no Discipline [LSJ 19980303]; one requirement of a
multi-Discipline card at most [LSJ 20011217]; no stacking with another
"as though" [LSJ 20020218].
