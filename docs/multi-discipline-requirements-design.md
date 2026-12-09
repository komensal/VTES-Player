# Multi-discipline requirements inside and outside play

Status: implemented in verification wave 231.

[LSJ 20011204-3] and [PIB 20130704] settle two different questions:

* When played, a multi-Discipline card requires the Discipline(s) of the
  mode being used, not every other printed mode.
* In the hand, library, or ash heap it is considered to require any and/or
  all Disciplines printed on it.

`requiresDisciplines(mode, variant)` is the shared query used by zone
searches and requirement filters. A null mode means no played mode has been
chosen, so it now aggregates and de-duplicates every mode's Disciplines. A
non-null mode still answers only that mode's requirements.

This is independent of the engine's `multiDiscipline` additive-mode flag.
Make the Misere combines all riders its actor can use; Line Brawl offers
exclusive Celerity, Potence, and Presence actions. Both print multiple
Disciplines and therefore have the same outside-play metadata rule.
