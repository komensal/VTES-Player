# Attachments on uncontrolled vampires — Brainwash and Cadet

Brainwash (100245) and Cadet (100275) put a library card on a vampire in an
uncontrolled region. `UncontrolledEntry.card` is already a whole
`MinionState`, including `attached`, so that array is the canonical home of
the attachment. It travels with the vampire on influence, Banishment and
merging; no parallel card id/position ledger can drift.

## Entry and visibility

`permanent.uncontrolledAttach` enumerates the region (`own` or `prey`) and
puts the entry on that card through `PermanentEnteredPlay.uncontrolledSeat`.
Brainwash options name only the prey's POSITION (`uncontrolled card #N`),
not the hidden vampire [LSJ 20040728]. Cadet uses the owner's visible card,
filters Sabbat + not Black Hand, and enforces one Cadet per vampire.

The ordinary controlled-minion lookups deliberately stay unchanged. Small
entry lookups (`findEntry`, `allEntries`, granted-action enumeration and
`PermanentBurned`) also inspect these attachments, with
`owner.minion === null` while uncontrolled. Thus Brainwash's
`vulnerableTo { stealth: 1 }` grant works in either region and remains
controlled by the Methuselah who played it.

Cards stacked by Banishment are out of play until return
(`attachmentsOutOfPlay`), unlike Brainwash/Cadet's printed "remains in
play". `VampireEnteredPlay` clears that suppression. Brainwash's
`blockTransfersOnThisMinion` is checked only by `inf:add` / `inf:take`;
other blood movement and `inf:out` are unaffected [LSJ 20010211]. Cadet's
Black Hand grant is derived only while controlled and Sabbat [LSJ 20070322].

## Advanced merge (rulebook pp. 38–39)

The influence phase offers `inf:merge` for a controlled base/advanced pair
and its opposite version in the same seat's uncontrolled region. It costs
4 transfers and 1 pool. The rulebook settles the operation directly:

- cards and counters on the controlled vampire remain;
- counters and other cards on the uncontrolled vampire burn (so an
  uncontrolled Brainwash burns rather than blocking the merge);
- the advanced card's capacity, Disciplines and traits replace the base's;
- base card text remains as its self-entry, while effects and attachments
  on the controlled vampire keep the same minion id and now target the
  merged version;
- merging is not entering play and emits no `VampireEnteredPlay`.

This also exercises [LSJ 20030422]: a brainwashed advanced vampire may
merge with its controlled base. General-rulings [LSJ 20030418,
LSJ 20030421] confirm that the uncontrolled card's counters/cards burn.

## Banishment capacity correction (v0.15.09)

`capacityOf` skips attached capacity bonuses while `attachmentsOutOfPlay`
is set: "Cards on the banished vampire that change their capacity do not
apply while uncontrolled" [PIB 20140122] [TOM 19951209]. On influence out,
`moveUncontrolledToReady` computes the arrival blood cap with the
attachments resumed, so "additional blood for increased capacity does not
drain off when they get controlled" holds. `tests/cards/library-verify-wave-318.test.ts`
pins both halves and the normal re-influence path.
