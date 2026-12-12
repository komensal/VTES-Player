# Public identity of cards removed from the game

## Ruling and defect

Wider View says: "You can use 1 transfer to draw 1 card from your crypt and
then remove a crypt card in your uncontrolled region from the game." Its
direct ruling LSJ 20080314 says: "Cards removed from the game are public."

The uncontrolled card is face down before that removal, so other seats must
not learn its identity early. Once Wider View removes it, however, its name
must remain available to every seat. The existing
`UncontrolledRemovedFromGame` event carried only the instance id; the reducer
then deleted the card, leaving neither the public event log nor the UI narrator
able to identify it.

## Design

Record `name` on `UncontrolledRemovedFromGame` at the moment the still-present
card is removed. `redactFor` already passes this public event through unchanged,
so the complete event log becomes the persistent, replayable public record;
no new game zone or duplicated card state is needed. Add a `narrate` case so
the ordinary table log says which card was removed instead of printing an
unresolved instance id.

This does not reveal the crypt draw, any other uncontrolled card, or the card
before its removal. It also preserves the distinction between removal and
burning: the card still goes to no ash heap.
