# Clio's Kiss (100359) — rebuilt whole

Text: +1 stealth action. [dom] Ⓓ burn 1 pool from a Methuselah contesting a
card with you. [tem] exchange a card from your hand for a non-unique
non-master library card in your ash heap. [TEM] Ⓓ choose a Methuselah
contesting a vampire with you; they yield their copy; if nobody else
contests the vampire, turn it face up (unlocked).

Before: [dom] and [tem] both held `contestCard` + `moveCardFromAshHeap` (both
no-ops), no [TEM] mode, and the card was wrongly `unique`.

Now: three exclusive modes (LSJ 20011204-3 / PIB 20130704: the Discipline
used is the one required), three effects: `actionBurnPoolContester`,
`actionExchangeAshHeapNonUniqueNonMaster`, `actionYieldContester`.
- Targets are fixed at announcement (p. 25) and ride in the option id: the
  Methuselah (`seat`), or hand card + ash card (`hand`, `ash`: both named at
  announcement, LSJ 20000222 / LSJ 20011023), or Methuselah + both copies.
- `contestRivalsOf` (derived.ts) lists the Methuselahs holding a copy in a
  contest the seat is in; resolution re-derives it.
- The [TEM] "face up" is `winContestNow`, which emits the existing
  `ContestWon` at once rather than at the next unlock phase. The guard
  against other claimants is belt-and-braces: the reducer re-contests anyway.
- Ambiguity recorded: a Methuselah contesting two vampires with the actor
  gets one option per vampire (the card does not say which copy yields).
