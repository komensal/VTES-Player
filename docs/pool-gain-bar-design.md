# Pool-gain bar: every way of gaining pool

The Rising: "A Methuselah cannot gain pool during their own turn unless they
have the Edge or at least 1 victory point (instead, any pool they would gain
goes to the blood bank)." [ANK 20181105]: anything that would increase the
pool amount is gaining pool.

`PoolGained` was already dropped in `emit`. Three other events also raise a
pool: `CounterMovedToPool` (influence phase `inf:out`),
`UncontrolledReturnedToCrypt` and `UnseenVampireBurned` (counters come back).
These still move or remove the vampire, so they are not dropped: `emit` marks
them `toBank`, and the reducer (and the fuzz's pool replay) adds nothing to
the pool.

Off Kilter: "Gain 1 pool. If you do not have the Edge, you get the Edge.
Otherwise, you can burn the Edge to gain 1 additional pool." The effects run
in printed order; the optional burn is a choice frame, and the Edge burns
before the extra pool [LSJ 20100207].
