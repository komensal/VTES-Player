# Burned vampires that come back, and canceled actions

Built by the verification batch of v0.18.24.

## 1. "If he is burned, move him to his owner's uncontrolled region" (The Capuchin)

`permanent.burnedReturnsToUncontrolled: { transfers }`, hung on the existing
`onBearerBurned` hook. The burn runs as normal (the card reaches its OWNER's
ash heap [ANK 20200417]); the existing `AshVampireSummoned` event then moves it
to that owner's uncontrolled region as a fresh vampire. The minion id is the
card id, so anything that points at it (`chosen`, `chosenMinion`,
`chosenMinions`) is dropped first. The transfers go to the CONTROLLER at the
time of the burn: `SeatState.nextInfluenceTransfers`, set by
`NextInfluenceTransfersOwed` and consumed when the next influence phase opens.

## 2. Unlock after recruiting or employing (Baba Yaga)

`permanent.unlockOnRecruitOrEmploy`: an optional choice, once each turn.
Actions are read by `onActionResolved`; a retainer or ally that arrives
outside its own action (Pack Alpha, [PIB 20150105-2]) reaches the new hook
`onBearerRecruitedOrEmployed`, fired by `playCardFromHand`.

## 3. A canceled action may be taken again (The Kiss of Ra, Tangle Atropos' Hand)

`endAction({ cancel: true })` takes back the once-per-turn marks the action
set: the bleed (or the extra-bleed grant), the political action, a granted
card action (`ActionFrame.grantedUse`). Not after `ActionContinued`
[LSJ 20070709]. It still counts as an action taken [ANK 20210124].

## 4. Flat hand size on a minion's cards

`handSizeOf` never read a plain `statics.handSize` on a card attached to a
minion (Erlik, Shaal Fragment, The Capuchin). It does now. Four specs that
carried an unprinted flat value had it removed (queued in `hard-cases.md`).
