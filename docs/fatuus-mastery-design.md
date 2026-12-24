# Fatuus Mastery: counters that pay for cards requiring a Discipline

Card 100708: "+1 stealth action. [chi] Put this card on this vampire. During
your unlock phase, add 1 counter to this card. This vampire can use these
counters to pay some or all of the blood cost of cards they play requiring
Chimerstry [chi]. [CHI] As above, and this card comes into play with 1 counter."

`docs/cost-sources-design.md` only pays action and equipment cards, at
resolution. This card pays ANY card type the bearer plays that requires
`chi`, including modifiers, reactions and combat cards, which pay when played.

- State: `statics.countersPayRequiring: "chi"` on the attached entry; the
  counters are the entry's own. Bearer only.
- Affordability: `costOf` lowers the blood a minion must have by the
  counters it holds for the mode's Disciplines, so every enumerator agrees.
- The split: one wrapper around a compiled handler's `options` expands each
  play into one option per number of counters used ("some or all"), and
  drops the plain option when the minion cannot pay it alone. The answer
  rides in `params.payFrom` (same format as other cost sources).
- Payment: a non-action card spends the counters in `playCard` (returned if a
  cancel says no cost is paid); an action card spends them at resolution
  through `spendCostCounters`, only on success.
- The strike-tax filter counts the counter share of `payFrom`.
