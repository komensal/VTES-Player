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

**Owner decision 2026-12-23: build every NEW item.** Built in v0.15.33 behind `softRules2`
(`value-search-bot-design.md` §9), with H3 and H8 for combat CARDS. Not built: E2 (see §9 for why). The
PART items are the next batch.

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

## H. Combat, by card category

The owner rejected one sentence for every combat card (2026-12-23) and asked for rules per category instead.

**What the rules say** (p. 29–34): seven steps a round — before range, range, before strikes, strike, damage
resolution, press, end of round. The acting minion goes first at every step. Strikes are CHOSEN in turn, the
acting minion first, then its opponent (p. 30), and RESOLVED together. Combat ends resolves before anything
else; a dodge protects only from the opposing strike. Each point of damage costs a vampire 1 blood to mend;
unmended damage sends it to torpor; aggravated damage cannot be mended and burns a vampire already wounded
(p. 31–32). One card for additional strikes per round ("limited", p. 31).

**What the AI does today.** Built-in strikes, presses and equipment manoeuvres have their own scores
(`scoreStrike`, `scorePress`, `scoreManeuver`). Combat CARDS do not: they go through the generic `scorePlay`,
`playCard` (2) plus their effects, always above `pass` (0.5). So **Balanced plays every combat card it can**,
and the search's policy prior pushes the same way. In the Muse exam:

| Window (category) | Muse passed | search played instead | Balanced passed |
|---|---|---|---|
| damage resolution (prevent) | 21 of 23 | 14 (Hidden Strength, Rego Motum) | 1 of 23 |
| before strikes (Immortal Grapple) | 9 of 12 | 6 | 0 |
| before range (Hunger of Marduk, Torn Signpost) | 14 of 22 | 5 | 0 |

**Facts the view would need** (all public at a real table): the strike the acting minion has chosen, while
its opponent chooses; the damage pending on my minion in damage resolution (amount, aggravated or not, from a
strike or environmental); the blood each combatant lost this round; the combatants' current strength.

The window says the category, so no card text is read: `combat.beforeRange`, `combat.range`,
`combat.beforeStrikes`, `combat.chooseStrike`, `combat.grantAdditionalStrikes`, `combat.damageResolution`,
`combat.press`, `combat.endOfRound`.

**H1 ★ A combat-ends or dodge card in hand makes a block safe.** NEW (extends §7 rule 8). The block itself stops
the action (p. 27): the fight afterwards only risks the blocker. With combat ends in hand even a weak vampire
can block; end the combat at the first strike.

**H2 Before-range cards only if they will be used this combat.** NEW. A strength boost for the combat (Torn
Signpost: "a strength of 2 this combat") only if this minion will hand strike at close range, not when it plans
to end combat, dodge, or the opponent can push to long range. A ranged steal for the round (Hunger of Marduk)
only when the steal matters: it empties or kills the opponent, or refills a vampire that needs blood.
Detect: the window; my strike options and range tools in hand.

**H3 Manoeuvres.** PART (equipment manoeuvres only). For manoeuvre CARDS (Flash, Pursuit, Swallowed by the
Night at superior):
- go long only with a ranged strike, or as the WEAKER close fighter against an opponent with no ranged strike
  shown: at long range nobody's hand strike lands (p. 30), a free round;
- go close only as the stronger close fighter;
- do not spend a manoeuvre when the range already suits me; keep one to answer the opponent's (p. 29: each
  offsets the last; no two in a row);
- a strike card's manoeuvre commits that strike (p. 29): use it only when that strike is the one wanted.

**H4 ★ Grapple only when it helps me.** NEW. Immortal Grapple ("strikes that are not hand strikes cannot be
used this round, by either combatant") is for the STRONGER hand striker against an opponent who would dodge,
end combat, or use a weapon or ranged strike. Never when my own plan is a dodge, combat ends, a weapon or a
ranged strike. Detect: my strength against the opponent's; my strike options.

**H5 Strikes.**
- **★ The second chooser reads the first** (p. 30). As the opposing minion: the acting minion chose combat
  ends → my strike does nothing, hand strike, keep the cards; it dodged → no strike card (wasted), hand
  strike; its strike would send me to torpor → dodge, combat ends, or plan a prevention. NEW, needs the chosen
  strike in the view.
- **A damage strike card only past a threshold.** Roundhouse ("hand strike at +2 damage") when the plain hand
  strike does not already wound the opponent or kill an ally and the card's damage does. NEW.
- **Combat ends to save, not to win.** Use it when losing the exchange, or when the fight only risks my minion
  (I blocked and the action is stopped; my action was blocked and has failed anyway). Not when I can send the
  opponent to torpor. HAS for the built-in combat ends; NEW for strike cards (Majesty, Pass Through Shadow).
- **Steal blood when it counts** (it is not damage, cannot be prevented, p. 33): against an empty target it
  does nothing.
- **Aggravated against the wounded** (p. 32): an aggravated strike on a vampire that will be wounded can burn
  it. Prefer it then. NEW.

**H6 Additional strikes only if the extra strike lands.** NEW. Quickness, Pursuit at superior: only when the
opponent is still fighting, my strike reaches at this range, and the extra damage wounds or kills; or when the
opponent took one and mine evens it. The acting minion decides first (p. 31), so the opponent sees it.

**H7 ★ Prevent only damage that matters.** NEW. Hidden Strength, Rego Motum ("from the opposing minion's
strike"), Rolling with the Punches: prevent when the damage would wound my vampire (send it to torpor), kill
my ally, or is aggravated; or when mending it would leave the vampire too empty to act. Otherwise mend with
blood and keep the card. Already-paid prevention credits are still used (HAS, `preventCredit`). Needs the
pending damage in the view.

**H8 Presses.** PART (`scorePress` for press credits). A press CARD (Flash as press, Hidden Strength's optional
press) to continue only when winning the next round on paper; to cancel the opponent's press when losing
(p. 32: a press to end cancels a press to continue). Not spent otherwise.

**H9 End of round: take the blood.** NEW. Taste of Vitae ("gains blood equal to the amount of blood lost by the
opposing vampire to damage this round") when the opponent lost blood to damage this round and my vampire has
room under capacity. Muse played it twice where our search passed: a missed gain, not a waste. Needs the blood
lost this round in the view.

**H10 (optional) A fight is worth what it decides.** The budget behind H2–H9: stopping a bleed of 1 is not
worth three combat cards; sending the predator's best bleeder to torpor is. Only if the per-category rules
leave a gap.

## G. Left out on purpose

- One sentence for every combat card ("a combat card only when it changes the fight"): rejected by the owner
  (2026-12-23) as too broad; section H splits it by category.
- Anything that needs an opponent's hand: the AI may not see it, and guessing from a deck it has not seen is
  the opponent model the project has not built.
