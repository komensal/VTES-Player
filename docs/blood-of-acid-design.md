# Blood of Acid (100203)

Decided hard case (OpenSpec `weryfikacja-zasad-i-kart`, 3.203). The spec was a
stub: `usable: []`, a single basic mode with `maneuver` + a fixed
`reflectDamage 1` whose reader needed a `target` param nobody set, an empty
`oncePerRound`, no [VIC].

Printed text: *"Only usable at close range before strikes are chosen. A
vampire can play only one Blood of Acid each round. [vic] During each strike
resolution this round, the opposing minion takes environmental damage equal to
the amount of damage they successfully inflict on this vampire. [VIC] As
above, but the damage is aggravated."* Rulings: environmental, and
environmental damage is not counted (RTR 19970630, LSJ 20020708); applied even
if the wielder goes to torpor from the strike (PIB 20150426); strikes'
prevention first (acting player first), then the target may prevent the
Blood of Acid damage (ANK 20170427 / LSJ 20040805, ANK 20200517-2).

## Build

- Gate: mode `usable: ["atBeforeStrikes", "onlyAtCloseRange"]` on both modes
  (window `combat.beforeStrikes`); spec `combatLimit: "round"` for "only one
  each round".
- `reflectDamage{aggravated?}` arms `CombatFrame.acid` `{minion, aggravated,
  round}`; cleared at the end of the round.
- Fired in `resolveCombatDamage` — the chokepoint for damage that landed (after
  prevention). A packet that is a strike's (`fromStrike`), not a retainer's,
  from the opposing minion onto the armed vampire, in the armed round, queues a
  NEW pending packet on that opposing minion: `source: null` (environmental,
  so it never reflects again), same amount, aggravated at [VIC]. It is appended
  to the queue, so it resolves after the strikes' damage and is preventable by
  the target like any other packet; Soak cannot touch the aggravated one.
- The wielder going to torpor does not stop it: the packet is queued while the
  strike's own resolution finishes.
