# Monocle of Clarity — yes/no questions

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

The asker always gets a structured menu, which lets an AI ask and answer
without pretending to interpret arbitrary prose. **Between two human seats the
asker may type any question instead** (owner 2026-12-13): the card prints "any
Methuselah a yes-or-no question", and six fixed ones are only part of that. The
menu covers public state, the answerer's hand, a compound conjunction, a deck
question, and a non-binding future-intention question. Every option id and
question parameter is serializable, so the two prompts survive save/replay and
network transport through the existing `ChoiceFrame` machinery.

## A typed question

- `CardHandler.choiceFreeText` puts a `FreeTextPrompt` on the `DecisionPoint`,
  BESIDE `options` and never in them: bots, the batch harness and the fuzz
  submit a listed id as it stands, and this one is incomplete without words.
- The text travels inside the option id (`…:question:own=<URI-encoded text>`),
  so the command log, undo, saved games and the network protocol are unchanged.
  The engine accepts it only in normal form (`normalizeFreeText`: one line, no
  control or direction-changing characters), 1–200 characters long.
- **The engine does not know who is human.** `LocalTransport`, which does,
  withholds the prompt and refuses the id when a bot plays the asker or the
  answerer. A replay therefore accepts the same commands whoever plays.
- The answerer is offered both answers. The engine cannot verify prose, so the
  option itself reminds the player that the answer must be truthful.
- If the answerer's seat passes to a bot while a typed question is waiting,
  the bot picks one of the two answers blindly; the game is not blocked.

## Truth and knowledge

For a presently verifiable question from the menu, the legal-move generator offers only the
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
