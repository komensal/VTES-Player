# Lucian, the Perfect — strike surcharge and declining

Printed: "Strikes against Lucian cost an additional blood or life. A minion
opposing Lucian may choose not to strike. +3 bleed."

A bearer static (`bearerStrikeTax`) is copied onto each new combat frame,
keyed by the side OPPOSING that bearer. It is separate from Dam the Heart's
River's transient `strikeTax`, because Lucian has two printed exceptions:

- strikes targeting cards on Lucian are exempt [LSJ 20090528-2];
- a minion committed to a weapon strike (for example .44 Magnum's maneuver)
  cannot decline [LSJ 20090528-2-2]. Dam's independent permission can still
  allow that decline [LSJ 20071017].

Strike cards pay the surcharge through the ordinary `priceOf` pipeline, so
cost increases and reductions see one total cost [LSJ 20070829-1]. Card
strikes are marked `strikeTaxCharged`; hand and weapon-ability strikes pay
at declaration instead [LSJ 20090703]. This includes post-combat strike
cards such as Catatonic Fear [LSJ 20031118] and card-granted strikes such as
Aid from Bats [LSJ 20090529].

Declining emits the existing zero-damage `declined` strike and pays nothing.
An ally spending its last life on the surcharge is burned before strike
resolution, with the usual Heaven's Gate / Book replacement opportunities;
with more life remaining, life-dependent damage uses the post-payment
amount [LSJ 20090703].
