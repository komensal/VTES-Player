# Candidate soft rules, from the rules and the cards (for owner review)

Written 2026-12-23, after the owner asked whether the "obvious" rules a new player learns could be derived
from the rulebook and the card texts rather than from logged games. Every rule here is SOFT, like the eight
in `value-search-bot-design.md` §7: a nudge on the policy score, never a ban, so the search can still
override it and desperation can switch it off.

Page numbers are the local copy, `docs/rules-reference/rulebook-fifth-edition.md` (V5 rulebook 1.1; the FAQ
is p. 46–47). Card text quoted is from `src/cards/registry.json`.

**Status** says what exists today:
- ENGINE: the rules engine already enforces it; the AI never sees the illegal option.
- HAS: the AI already does it (named where).
- PART: the AI does part of it.
- NEW: not in the AI. For each, "Detect" says how the bot could see the situation from what it is allowed to
  see (its own hand and deck list, and face-up facts).

**Recommended first** are marked ★: they are the clearest, the cheapest to detect, and the AI today does
something plainly wrong there.

## A. Hand and discard

**A1 ★ Discard dead cards in the discard phase.** NEW for Balanced. Balanced scores every discard at −1 and
`pass` at 0.5 (`heuristic.ts`, `discard`), so it never uses its discard phase action (p. 4, "use a discard
phase action to discard a card and draw"). Dead, in order: a card no minion I control or am bringing out can
meet the requirement of (discipline, clan, sect, title); a unique I already have in play; a third copy of a
situational card (a reaction, a combat card). Exception: keep the only answer to a threat on the table.
Detect: the registry's requirements against my minions' disciplines and clans.

**A2 Cycle a self-replacing card only when the hand is clogged.** PART (rule 1 does it for wake cards).
The FAQ says The Barrens is for "a dire need of a more useful card" (p. 47): cycling has a price, the card.
Extend rule 1's "two or more of the same kind" test to any reaction played for no effect.

## B. Pool, transfers, crypt

**B1 Finish one vampire before starting the next.** PART (`scoreInfluence` picks the target). Four transfers a
turn (p. 34) and a vampire in the uncontrolled region does nothing. Prefer the vampire closest to coming out.
Exception: a second, cheap vampire that comes out THIS turn. Detect: counters against capacity.

**B2 Two vampires out early.** NEW. Tempo: the second vampire by turn 3–4, the cheaper one if they cover the
same disciplines. Exception: a deck built around one big vampire. Detect: turn number, controlled count.

**B3 Crypt draw only when nothing in the uncontrolled region is worth finishing.** PART. It costs 4
transfers and 1 pool (`inf:crypt`). Detect: the uncontrolled vampires' capacities and disciplines against the deck.

**B4 The Edge gives 1 pool in the unlock phase (p. 16).** HAS (`gainEdge`).

**B5 Keep pool above what the predator can bleed in a turn.** HAS (`poolFloor`, desperation in §7).

## C. Actions

**C1 +bleed only after blocks are declined** (FAQ p. 46). HAS since v0.15.32 (§7 rule 3).

**C2 Stealth only when it is needed** (p. 26; FAQ "Bonding", p. 47). ENGINE.

**C3 ★ Do not add bleed past the oust.** NEW. When the bleed already takes the prey to 0 pool, a +bleed card
buys nothing. Detect: `view.action.bleed` against the prey's pool. No exception.

**C4 Oust first.** PART (oust weights in votes). An action that ousts the prey this turn (1 VP and 6 pool,
p. 36) goes before anything else. Detect: a bleed option whose `bleed` reaches the prey's pool.

**C5 Bait the blocks, then bleed.** NEW. A blocking minion locks (p. 24), so the prey's blockers are spent by
the first action they block. Lead with the action you mind least being blocked, or with the minion that wins
the fight; send the important bleed when the prey's unlocked minions are gone. Exception: a racing deck with
stealth in hand. Detect: the prey's unlocked minions, my minions' strength, stealth cards in hand.

**C6 Keep a blocker home against a threatening predator.** NEW, combat or wall decks only. Do not send out the
last unlocked minion able to block if the predator's bleed next turn would take a third of the pool.
Exception: a racing deck; desperation (then racing is the way out). Detect: deck type (§7 rule 8), the
predator's bleed threat.

**C7 Do not call a referendum you will lose.** NEW. Count the votes you can see (titles in play, your vote
cards in hand) against those of the seats likely to vote against before taking a political action. Exception:
the action does something on success whatever the vote (p. 47: a political action succeeds when it is not
blocked, even if the referendum fails).

**C8 Hunt before running empty.** PART (`hunt` +2 at 1 blood). A vampire at 1 blood with blood-cost cards in
hand hunts rather than bleeding, when no oust is on.

**C9 ★ Rescue the vampires worth it.** NEW: `rescue` and `leaveTorpor` score one flat value today. A rescue
costs 2 blood (p. 22). Rescue a vampire of capacity 5 or more, or a titled one, soon, before an opponent can
diablerize it; leave a 1–3 capacity vampire in torpor while there is anything better to do. Detect: the
torpid vampire's capacity and title; opponents' ready vampires.

## D. Blocking and reactions

**D1 Wake only to block.** HAS (§7 rule 1). **★ Extend it to the "unlock to block" cards**: Second
Tradition: Domain at superior ("burns 1 blood to unlock and attempt to block… even if intercept is not yet
needed") and Forced Awakening ("if they do not block this action, they burn 1 blood"). The Muse exam had our
search play Second Tradition 14 times where Muse passed. Detect: the play's `unlock`/`wake` tag in a
reaction window.

**D2 Block by deck type.** HAS (§7 rule 8).

**D3 ★ Bounce to the prey.** NEW. A redirect (Deflection, Telepathic Misdirection: "change the target of the
bleed to another Methuselah other than the acting minion's controller") offers one option per seat with
`params.target` = that seat (`compile.ts`, redirectBleed). `scorePlay` reads `params.target` only as a
MINION, finds none, and scores every seat the same, so the seeded tie-break picks the victim — it can bounce
to its own predator as easily as to its prey. Send the bleed to the prey (their pool
loss, and their oust, are mine, p. 36); to a cross-table leader when the prey is the weakest seat; never into
an oust that pays somebody else. Detect: the target seat on the option.

**D4 Block politics you would vote against, let through politics you want.** PART (`blockPolitical` is flat).
The card is face up when announced (p. 25). Detect: the card's referendum, valued the way rule 5 values votes.

**D5 Intercept only when it makes the block** (p. 26). ENGINE.

## E. Politics

**E1 Free votes for our side; edge and cards only when decisive.** HAS (§7 rule 5; `decided` gates paid votes).

**E2 Cast late.** NEW, low priority. The FAQ (Bewitching Oration, p. 47) suggests holding a vampire's votes
until someone has voted against, so a Scalpel Tongue ("choose a vampire who has cast votes") has nothing to
hit. Detect: whether other seats still hold uncast votes.

**E3 Burn a political card for a vote only in a referendum not called with one** (FAQ p. 46). ENGINE, plus
HAS for "only when decisive".

## F. Masters

**F1 Blood engines early.** PART (`effectValue` prices pool gain). Blood Doll works the turn it is played,
Vessel from the next unlock phase, a hunting ground from the next turn (FAQ p. 47). Play them in the first
turns while the pool can afford it.

**F2 No masters under the pool floor.** HAS.

**F3 Blood movers.** HAS (§7 rule 6).

## G. Left out on purpose

- General combat rules ("a combat card only when it changes the fight"): the owner rejected this as too broad
  (2026-12-23). Combat stays with the search.
- Anything that needs an opponent's hand: the AI may not see it, and guessing from a deck it has not seen is
  the opponent model the project has not built.
