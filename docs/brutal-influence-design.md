# Brutal Influence — lock X Orun (wave 365)

Card (100263): "[pot] Ⓓ Bleed at +1 bleed. When the action is announced, this
vampire may lock X Orun on him or her to get an additional +X bleed.
[POT] +1 stealth action. Lock X Orun on this vampire to move X blood from the
bank to a younger Laibon in your uncontrolled region."

- `lockAttachedForBleed { name }` — basic mode. One option per X (0..unlocked
  Orun), `lockX` param fixed at announcement (p. 25). The locks are paid at
  announcement; `bleedBonus += X`. ANK 20221208: the vampire need not be Laibon.
- `addUncontrolledBlood.fromLockedX` + `lockAttachedXAtResolution` — [POT]
  mode. X >= 1 and the target (a YOUNGER LAIBON in the uncontrolled region;
  `sect` is now honoured by the action enumerator) are fixed at announcement.
  The locks happen as the effect resolves (the text does not say "when
  announced", unlike the basic half), so a blocked action locks nothing; the
  blood moved is the number of Orun actually locked.
- Orun's own burn ("bleeds for more than 2 ... burns one Orun") now requires
  the bearer to be a Laibon (ANK 20221208, "the effects do not apply if the
  vampire is not Laibon") — it burned for any bearer before.

# The Death of My Conscience — burn a chosen hand

`burnHandForStrength` used to burn the first N cards and never replaced them.
It now raises a pick loop (`burnHandPick`): the player burns up to `maxCards`
cards one at a time (or stops), each +strength; every burned card is held on
the combat frame (`deferDrawAfterCombat`) and replaced after combat.

# Draw-up audit (p. 7)

An effect that removes cards from a hand draws it back up at once unless the
card says otherwise. Fixed: Border Skirmish (random discards), The
Admonitions ("lock to discard one card"), Path of the Void (unlock-phase
master discard). Already correct: discard-downs (Telepathic Vote Counting,
Fragment of the Book of Nod), exchanges (ash-heap swaps), Nightmares upon
Nightmares ("not replaced until the master phase"), Call the Wild Hunt,
Deal with the Devil-style redraws.
