# Pre-range damage waits for the before-range window

Weather Control (102164) prints:

> Only usable before range is determined during the first round. A vampire can play only one Weather Control each combat.
> [tha] Both combatants and each retainer on them take 1 unpreventable environmental damage before range is determined each round this combat.
> [THA] As above, but the amount of damage inflicted is increased by 1 in each subsequent round.

Group ruling G00164 / [ANK 20170930]:

> Both minions have the opportunity to play prevention and non-prevention
> pre-range effects before mending the damage. If another pre-range damaging
> effect is played then, all damages are prevented and mended together.

The old `inflictRoundDamage` drain resolved Weather Control's unpreventable
packets on the spot at card resolution, before the opponent got a before-range
impulse. That skipped the pre-range window the ruling requires.

## Model

- `inflictRoundDamage` pushes the combatants' damage packets with
  `pushPendingDamage` as before but never drains a `when: "beforeRange"`
  rider immediately. Only out-of-window damage (for example press-step damage)
  keeps its immediate auto-drain. The before-range impulse cycle finishes
  first; `settleCombat` already transitions quiescent before-range with
  pending damage into `damageResolution` (`preRangeDamageResolving`), where
  `drainAutoPrevented` resolves the unpreventable packet.
- Retainer life loss from a `retainers: true` rider is carried on that
  victim's `PendingDamage` (`retainerBurns`) and burned when the packet
  actually resolves, so a pre-range effect can remove the retainer before the
  damage is mended.
- If another pre-range damage effect is played in the same before-range
  window (for example Outside the Hourglass), its packet joins the same
  `pendingDamage` queue and the whole queue is handled in that single
  damage-resolution step. Before entering it, the queue is ordered the same
  way strike damage is (acting minion first, then aggravated), so the merge
  is deterministic.
- A premature end of combat while the queue is pending still routes to
  damage resolution first (`settleCombat`'s existing pre-range branch),
  honouring [LSJ 19971110] / [ANK 20190725].
