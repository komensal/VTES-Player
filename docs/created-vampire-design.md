# Action cards that create a vampire — Brother in Arms, Call the Great Beast

Both ride the `becomesVampire` machinery (`token-vampire-design.md`,
`new-vampires-design.md`): the action card enters play as a vampire whose own
card is a self-attached entry, so burning it files the ACTION card in the ash
heap (group G00054: LSJ 20020115 "not a vampire in the ash heap", LSJ
20041201-2 "if it would be put into the crypt, it is burned instead").
Neither card sets `crypt: true`.

## 1. Brother in Arms (100256)

Printed text (KRCG): requires a ready, non-sterile Salubri antitribu with
capacity above 2; becomes a 2-capacity non-unique Salubri antitribu of the
acting vampire's sect with basic Valeren; move 1 blood from the actor; cannot
act this turn; unlock-phase excess burn.

- The action card is NOT unique (the old spec said so; the printed text does
  not — "unique" appears only in the comparison "ready unique Salubri
  antitribu").
- `requiresCapacity: 3` (above 2), `requiresNonSterile`, `requiresReady`.
- `becomesVampire { capacity 2, clan, sectFromActor, disciplines {val: basic},
  cannotActThisTurn, bloodFromActor: 1, bloodFromActorExact }`.
  `bloodFromActorExact` is new: "Move 1 blood" is forced, where Creation Rites
  says "up to". The single legal answer is still raised as a choice (the
  existing `tokenBlood` frame), restricted to one option.
- Unlock phase (§2): a bespoke handler wrapping the compiled spec.

## 2. The unlock-phase burn

"During your unlock phase, if you control more ready Brothers in Arms than
ready unique Salubri antitribu, burn the excess ready Brothers in Arms."
Counted in the controller's own unlock phase only, over ready (not torpor)
vampires; the Brothers themselves are non-unique so never count as uniques.
The player chooses which Brother burns, one at a time, re-asked while an excess
remains. One entry (the lowest card id) raises the question so N Brothers do not
raise N frames. The handler delegates every other choice key to the compiled
spec (`tokenBlood`, `searchDiscipline`) — overriding `choiceOptions` without
delegating silently drops them (found while testing).

## 3. Call the Great Beast (100280)

Printed text (KRCG): "+1 stealth action. Put this card with X ritual counters on
this Baali, where X is this Baali's capacity. This Baali can put 1 ritual counter
on this card as a +1 stealth action. If this card has 11 or more ritual counters,
move this card to your ready region, burn this Baali and choose three Disciplines;
this card becomes a 9-capacity unique clanless Independent infernal vampire with 4
strength, 3 bleed, the chosen three Disciplines at the superior level and 9 blood
who can enter combat with a minion as a Ⓓ action and can prevent 1 damage each
combat."

Rulings: LSJ 20060815 / LSJ 20011212 — the 11th counter is an action to put a
vampire into play, so a sterile vampire cannot do it; LSJ 20101130 — cannot be
played with an 11-capacity vampire while you control a Call the Great Beast
vampire; ANK 20180723 (Mata Hari, Vidal Jarbeaux) — capacity above 10 when played:
burns and the card is put into play; less: counters equal to capacity, but they
cannot add counters later (the ritual is the BAALI's).

- The action card is not unique (old spec said so; the printed text does not).
  Only the created vampire is unique (`nonUnique: false`).
- **Play, capacity ≤ 10:** the card is a permanent attached to the actor with
  `X = capacity` counters (`putsInPlayOnSuccess`, X carried as a play param read
  at announcement). **Capacity > 10:** `becomesVampireOnSuccess` returns the
  token and `beforeVampireTokenEnteredPlay` burns the actor first. Options are
  withheld for a sterile actor or a controlled Beast vampire at that capacity.
- **Ritual action:** entry action on the holder, only when the holder's clan is
  literally Baali, +1 stealth through `announceEntryAction`, resolved in
  `resolveGrantedAction`. The 11th counter is withheld from a sterile Baali or
  while a Beast vampire is controlled.
- **Transformation at 11:** new event `PermanentDetached` removes the attached
  entry WITHOUT the ash heap (burning the Baali would otherwise file the card);
  then the Baali burns and the card re-enters as `VampireTokenEnteredPlay`
  (capacity 9, clanless, Independent, blood 9, strength 4, new `bleed: 3` field)
  with a self-attached entry whose statics carry `infernal` and `grantsPrevent`.
- **Three Disciplines:** three sequential `ctgbDiscipline` choices over the whole
  `DISCIPLINES` list minus those already chosen; each grants two levels (superior).
- **Vampire abilities:** the rush is `actionOptions` on the vampire's own entry
  (the Abomination shape); "prevent 1 damage each combat" is the spec's
  `preventSelfEachCombat` gated on `grantsPrevent`, which only the vampire's
  entry carries (the Baali-attached copy never offers it).
- Burned, the vampire files its ACTION card in the ash heap (not crypt, G00054).

Mata Hari / Vidal Jarbeaux: they can only play the card if they can meet the clan
requirement "Baali"; no requirement-impersonation mechanism exists
(`flatCrypt` with empty abilities), so those two ruling ids stay open and queued
in hard-cases.md.

## 4. The Becoming (100147)

Printed: "+1 stealth action. Requires a non-sterile vampire. Put this card in play;
it becomes a 0-capacity non-unique vampire of the same clan and sect as the
acting vampire and cannot act this turn; put up to 3 master discipline cards
from your hand to this vampire; move up to 1 blood from the acting vampire to
this new vampire. Burn this vampire if they have no capacity-increasing
discipline cards." Rulings: LSJ 20090625 (1-capacity vampire in the uncontrolled
region — `capacityOf` floors at 1 and ignores attached cards there), G00054 as
above. The old spec said `unique` and used the self-attach shape; neither is
printed.

- `becomesVampire { capacity: 0, clanFromActor, sectFromActor, cannotActThisTurn,
  disciplineMastersFromHand: 3, bloodFromActor: 1, burnWithoutCapacityMaster }`.
- `disciplineMastersFromHand: N` — the hand-only `searchDiscipline` frame carries
  `left: N`; each answer re-raises it with `left - 1`. "None" ends it. No shuffle.
- Blood room of a base-0 vampire is `capacityOf - 1 - blood` (the floor of 1 is not
  a printed capacity), so with no master it is 0 and with two masters it is
  still capped by "up to 1".
- The burn runs in the `tokenBlood` answer (last frame of the stack, so after the
  masters and the blood move): a vampire whose `capacityOf` is still the floor
  burns, filing its ACTION card in the ash heap.
