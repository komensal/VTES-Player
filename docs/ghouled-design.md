# Ghouled [100820]

"Only usable when the action to recruit a mortal ally is announced. If this
action is successful, put this card on that ally and add 1 additional life to
the ally from the blood bank. This ally is considered a ghoul and not a mortal.
Once each combat, this ally can play a strike card that requires basic Potence
[pot] as a vampire."

- Timing: `onlyAsAnnounced` + `onlyMortalAllyRecruit` (the action card is an
  ally whose tags include `mortal`).
- The card goes to the ash heap when played; the action frame remembers it
  (`ghoulOnSuccess`). On success it moves from the ash heap onto the ally; if it
  is gone by then, nothing happens [ANK 20220805].
- +1 life is a plain blood gain, so the starting life stays the mortal amount
  [LSJ 20030520-2].
- `makesGhoul`: `minionTags` swaps `mortal` for `ghoul` while the card is there.
- `ghoulStrikeDiscipline`: a borrowed basic level (as `borrowedCombatDiscipline`,
  so it never stacks to superior [ANK 20180111], meets one Discipline of a
  multi-Discipline card [LSJ 20011217], and is not a Discipline the ally has
  [LSJ 19980303]), further limited to strike cards, one per combat.
