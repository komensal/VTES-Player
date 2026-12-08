# Monocle of Clarity — structured yes/no questions

Status: implementation design for the decided hard case (owner 2026-12-07).
Sources: card 101240; LSJ 20021122-4, LSJ 20030908, LSJ 20021121-3,
PIB 20111213, LSJ 20021121-4, LSJ 20021212.

## Prompt flow

During the controller's unlock phase, a ready bearer offers one Monocle ability
per Methuselah. Using it opens a mandatory choice for the controller: choose a
Methuselah and then a precisely worded yes/no question. The chosen Methuselah
receives a second mandatory choice containing the full question and its yes/no
answers. `usedThisPhase` enforces the usual once-per-phase reading of "During
your unlock phase" (rulebook p. 16); the bearer and controller are checked
again when the option is enumerated.

The interface is a structured menu rather than opaque natural-language text.
That gives a human the same question/answer prompt at a local or remote seat,
and lets an AI answer without pretending to interpret arbitrary prose. The
menu covers public state, the answerer's hand, a compound conjunction, a deck
question, and a non-binding future-intention question. Every option id and
question parameter is serializable, so the two prompts survive save/replay and
network transport through the existing `ChoiceFrame` machinery.

## Truth and knowledge

For a presently verifiable question, the legal-move generator offers only the
answer that is true from the answerer's knowledge and the actual game state.
This is the mechanical equivalent of "must answer yes or no truthfully … to
the best of the player's knowledge" [LSJ 20021122-4]: neither a human nor an
AI can choose a lie. It does not reveal the underlying hand or library to the
asker; only the chosen answer becomes a public event.

The fixed wording defines its terms in the option itself, so both seats see
exactly the same meaning before answering [LSJ 20030908]. A conjunction is one
question with one answer, evaluated as a whole [LSJ 20021212].

For the deck-contents question, both yes and no remain legal: an answer about
an unverifiable element may be inexact and cannot be checked by a judge
[LSJ 20021121-3; PIB 20111213]. Future-intention answers are likewise both
legal and non-binding, as the card prints.

The answer emits `MonocleAnswered`, naming the Monocle, asker, answerer, exact
question and answer. The public log thereby records both that the Monocle was
used to ask [LSJ 20021121-4] and the answer, without adding hidden cards to
the event.

## Negative space

No ability during another Methuselah's unlock phase, with a bearer in torpor,
after the phase's use, or for an ousted target. A locked bearer is still in the
ready region and may use it. A factual answer never
offers the false alternative. Deck and future questions do not inspect or
reveal hidden cards and offer both answers. The equipment's normal equip
action and uniqueness remain supplied by `compileSpec`.
