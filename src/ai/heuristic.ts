/**
 * AI v1 — a scoring policy agent (phase 5, docs/ai-v1-design.md).
 *
 * Three rules govern this file, and they are not style preferences:
 *
 * 1. **It sees only the `PlayerView`.** Architecture principle 5 makes
 *    that projection the hidden-information boundary, and an AI that
 *    reaches around it would be cheating *and* would stop working the
 *    moment it ran as a remote seat in phase 6. There is no `GameState`
 *    import here on purpose.
 * 2. **It is deterministic.** Every tie is broken by a seeded RNG the
 *    caller supplies, never `Math.random`. Architecture principle 2 says
 *    a game is its seed plus its command log; an AI that rolled its own
 *    dice would make replays a lie.
 * 3. **It only ever returns an offered option id.** It scores the list it
 *    is given and picks from it — the legal-move generator is the single
 *    source of legality (principle 4), and the AI never reasons about
 *    whether something is allowed.
 *
 * It is a POLICY, not a search: one pass over the options, a score each,
 * highest wins. No lookahead, no simulation of its own. That is enough to
 * play a coherent game and is the honest v1; a searching agent needs
 * `applyTo`-style cloning and belongs in v2.
 */

import type { Agent, PlayerView } from "../engine/agent.ts";
import type { DecisionPoint, LegalOption, PlayEffect, PlayEffectTag, WindowId } from "../engine/options.ts";
import { TITLE_VOTES, type MinionState, type SeatId } from "../engine/state.ts";
import { predatorOf, preyOf, relationTo } from "./seats.ts";
import { isOwnDiablerie, referendumBurnsOwnMinion, referendumOustsSeat, selfOusts } from "./safety.ts";
import {
  cardCombatRoles, cardTypes, combatShown, deckType, desperate, handHasType, mayPlayByDiscipline, ownHand, standing,
} from "./soft-rules.ts";

/**
 * Every weight the policy uses, in one place so it can be read, argued
 * with and tuned without reading the code. Positive is "want to do",
 * negative is "avoid".
 */
export interface Weights {
  /** Bleeding the prey is how you win (p. 4: you win by ousting them). */
  bleedPrey: number;
  /** …per point of bleed the action is actually worth. */
  bleedPerPoint: number;
  /** Bleeding anyone else transfers pool to a player you do not oust. */
  bleedNonPrey: number;
  /** A vampire with no blood MUST hunt (p. 21), and one nearly empty is
   *  about to be useless. */
  huntWhenEmpty: number;
  hunt: number;
  /**
   * A hunt that would put NO blood on the vampire — 43.9% of the hunt
   * options in real games, because the vampire is already at capacity and
   * p. 6 sends the excess to the blood bank rather than to the
   * Methuselah's pool.
   *
   * It is not free: acting LOCKS the vampire (p. 25), so a futile hunt
   * trades the ability to block for nothing. Hence below `pass`. Kept as
   * a weight rather than written into the code so the claim is
   * falsifiable — `--weights huntFutile=1` restores the old behaviour of
   * pricing it like any other hunt.
   */
  huntFutile: number;
  /** A bleed the engine prices at 0 (a 0-bleed ally, a bleed reduced to nothing) locks the minion and moves no
   *  pool. Non-zero: such a bleed scores this instead of `bleedPrey`. 0 (default): as before — the Antigravity
   *  archetype trial (2027-01-01) saw the live bot bleed for 0 turn after turn (Carlton Van Wyk, Vagabond Mystic). */
  bleedZero: number;
  /** A card that only wakes or adds intercept, played where it cannot lead to a block — after the action has
   *  resolved, or a wake for a minion that cannot block this action. Non-zero: it scores this. 0 (default): as
   *  before — the Antigravity exam (2027-01-01, table 2) found the live bot playing On the Qui Vive and Eyes of
   *  Argus in ~230 decisions where the model passed, many after resolution. */
  wakeWaste: number;
  /** Anarch Convert is played for its as-enter ability (remove it: a non-titled vampire becomes Anarch, +1 pool
   *  or a crypt draw), which needs another non-titled vampire already in play. Non-zero: removing it scores this
   *  much above keeping it, and finishing its influence with no target scores as a bare transfer instead of the
   *  one-counter-left progress bonus. 0 (default): as before (owner report 2027-01-01: bots bring it out first). */
  convertRule: number;
  /** Getting vampires out is the whole early game. */
  influenceTransfer: number;
  /**
   * WHICH vampire the counter goes on, which the policy used not to ask
   * at all: every transfer scored the same, so ties broke on the random
   * stream and the AI chose by coin flip.
   *
   * Divided by the counters still needed, so it is worth most on a
   * vampire that is nearly out. That one term does both jobs — **finish
   * what you started**, because counters already spent do nothing until
   * the vampire is in play, and **cheap first**, because a 4-capacity
   * body arrives four turns before an 11.
   */
  influenceProgress: number;
  /**
   * Among vampires needing the SAME number of counters, prefer the bigger
   * one: same price, more vampire. Deliberately small, so it breaks ties
   * without ever outweighing being closer to done.
   *
   * **Unproven, and kept knowingly.** Two bench runs put it at +0.033 and
   * +0.049 VP — consistently positive and consistently inside the margin
   * (±0.113 over 800 games), so showing it would take some 4,000. Kept
   * because the reasoning stands on its own and because a deterministic
   * tie-break is better hygiene than the random one it replaces; not
   * claimed as an improvement.
   */
  influenceCapacity: number;
  /**
   * Per card in hand this vampire could actually play — and **ZERO, as a
   * MEASURED NEGATIVE RESULT.** Do not raise it without reading this.
   *
   * The idea is obvious and wrong: a vampire whose Disciplines unlock six
   * cards you are holding looks worth more than one that unlocks none.
   * The engine reports the count (`LegalOption.playableCards`), the
   * candidates really do differ on it in **28.1%** of the influence
   * choices with more than one candidate, and at a weight of 0.5 it
   * changes **9.0%** of those decisions — so it is live, not inert.
   *
   * It just does not help, and at strength it HURTS: weight 2 is
   * **−0.177 VP on Hecata** (margin ±0.110), with the other three decks
   * neutral. A behavioural probe says exactly why — the first vampire
   * reaches play at turn **6.46 instead of 5.08**, because preferring a
   * *better* vampire diverts counters from *finishing* a nearly-done one.
   * That works directly against the one change that has produced a large
   * measured win (bodies out fast, turn 8 → 3), and getting a body onto
   * the table beats getting the right body onto it.
   *
   * Kept at 0, with the option field left in place, so the experiment is
   * one flag away and nobody re-derives a dead end
   * (docs/richer-options-design.md §7).
   */
  influenceUnlocks: number;
  cryptDraw: number;
  influenceOut: number;
  /** Rescuing and diablerising are situational but usually good. */
  rescue: number;
  diablerize: number;
  /** Blocking: worth roughly what the action would have cost you. */
  blockBleed: number;
  blockPerBleedPoint: number;
  /**
   * Blocking something that is not a bleed, BY WHAT THE ACTION IS.
   *
   * This was a single `blockOther` for every one of them, which put
   * stopping a **diablerie** — a vampire destroyed for good, its blood and
   * a Discipline handed to the eater (p. 34) — at the same price as
   * stopping a **hunt**, which gains its actor a point of blood and costs
   * the blocker a lock and a combat to prevent.
   */
  blockDiablerize: number;
  blockHunt: number;
  /** Rescuing a vampire out of torpor, or walking one out (p. 23): a body
   *  the table is about to get back. */
  blockRescue: number;
  /** An action card — unknown in detail, but it cost them a card and an
   *  action, which is a floor on what it was worth to them. */
  blockCardEffect: number;
  /**
   * A POLITICAL ACTION, whose success calls a referendum (p. 24, p. 27).
   *
   * `ActionKind` has six members and one of them is `"cardEffect"`,
   * meaning every action card in the game — so a Govern, an Embrace and a
   * Kine Resources Contested about to burn four pool off the table all
   * returned the same constant. **Blocking the action is the cheapest
   * answer to politics in VTES**: no votes needed, no cards spent beyond
   * the block, and the referendum never happens.
   *
   * Above `blockCardEffect` because a referendum is a TABLE-WIDE pool
   * event rather than one seat's private gain, and below the lethal-bleed
   * cliff because nothing outranks not being ousted.
   */
  blockPolitical: number;
  /**
   * WHOSE action it is, scaled by the actor's relation to you — and
   * **ZERO, on the `influenceUnlocks` precedent.** Read this before
   * raising it.
   *
   * The idea is reasonable: an action by your PREDATOR that grows their
   * board is worth more to stop than the same action by a cross-table
   * seat who is not coming for you. The information is real and the term
   * is LIVE rather than inert — measured over 20 games it would change
   * **30 of 255 block decisions (12%)** on the playtest table, which is
   * the same order as `influenceUnlocks` at 9%.
   *
   * It is 0 because "live" is not "better" — and that is now MEASURED
   * rather than assumed. Benched against the tuned default on three
   * mirror decks at two strengths, 240 games each:
   *
   * | deck | weight | gap vs default |
   * | --- | --- | --- |
   * | Nosferatu | 3 | +0.017 |
   * | Nosferatu | 8 | +0.017 |
   * | Gangrel | 6 | −0.029 |
   * | Brujah | 6 | −0.017 |
   *
   * Every one inside its ±0.20 margin, and the four straddle zero. §8 had
   * already found that **two quite different blocking policies produce
   * statistically identical games**; this is the same result arriving for
   * the same function a third time.
   *
   * Kept at 0 rather than deleted, on the `influenceUnlocks` criterion:
   * the project deletes a weight that flips NOTHING (`blockPressure`) and
   * keeps at zero one that flips decisions but has not earned its place.
   * This flips 12%. The experiment stays one flag away, and the bench
   * numbers above are why nobody should expect much from it.
   *
   * Note the asymmetry it encodes, which is the part worth arguing with:
   * on the politics table the same term flips **1 of 290**, so whatever
   * it is picking up is deck-shaped rather than general.
   */
  blockActorRelation: number;
  /** Anything `ActionKind` grows later. */
  blockOther: number;
  /** Blocking with a minion that will lose the fight badly. */
  blockOutmatched: number;
  /** Playing cards at all — a small positive so the AI uses its hand,
   *  scaled by how much pool it costs. */
  playCard: number;
  poolCost: number;
  /**
   * SURVIVAL (docs/ai-pool-preservation-design.md).
   *
   * Pool is life (p. 4) and the bots did not act like it. `poolCost` is a
   * flat price per point, so a card was worth the same at 30 pool and at
   * 4 — and the only brake was a single hard cliff in `scorePlay` that
   * refused to spend below 2. Between "comfortable" and "one point from
   * dead" there was nothing at all, which is how a bot at 5 pool pays 3
   * for a master and hands its predator the game.
   *
   * Three weights rather than one, because the three answer different
   * questions and the playstyles want to answer them differently:
   *
   *  - **`poolFloor`** — the pool this seat will not spend below,
   *    whatever the card promises. A cliff, priced at `selfOustGuard`.
   *    Defaults to 2, which is exactly the number that was hard-coded,
   *    so `balanced` keeps its measured behaviour at the cliff.
   *  - **`lowPoolThreshold`** — where thrift STARTS. Above it a point of
   *    pool costs `poolCost` and nothing more; from there down to the
   *    floor the price rises smoothly. The owner's number (2026-09-22).
   *  - **`lowPoolCaution`** — how steep that rise is. **At 0 the whole
   *    layer is off**, so the claim is falsifiable with
   *    `--weights lowPoolCaution=0` rather than by editing code.
   *
   * The gradient is applied only where it can change an argmax. Pool is
   * the same for every option in a decision, so by the §8 law a flat
   * discount on a decision whose options all cost the same flips nothing
   * — it is the *differences* in cost, and the comparison against `pass`,
   * that this moves (docs/richer-options-design.md §8).
   */
  poolFloor: number;
  lowPoolThreshold: number;
  lowPoolCaution: number;
  /**
   * What the card DOES, per family, per point
   * (docs/richer-options-design.md §5).
   *
   * Until these existed the policy scored every play by its cost and the
   * window alone, so a master that wins the game and a master that does
   * nothing were worth the same. The engine now reports the families on
   * the option, so this is a price list rather than a second model of the
   * card pool.
   *
   * The ordering is the claim, not the exact numbers: pool moves the game
   * (VTES is won by ousting), a bleed is how pool moves, denial is worth
   * about what it denies, and a card on the table is worth having but
   * pays out later than any of them.
   */
  effectValue: Record<PlayEffectTag, number>;
  /** Never oust yourself. Dominates everything. */
  selfOustGuard: number;
  /** Combat. */
  strikeLethal: number;
  strikeDamage: number;
  /**
   * A HAND STRIKE AT LONG RANGE, which does not reach (p. 29) — the
   * engine resolves it to nothing at all: `range === "long" && !ranged`
   * returns before any damage.
   *
   * Neither agent had ever read `view.combat.range`; a grep for it
   * returned nothing. So the highest-scoring combat option was, in that
   * position, worth zero — and worse, `lethal` was awarded on a strike
   * that could not land, making a hand strike at long range the best
   * thing on the list precisely when it was the emptiest.
   *
   * Below every real alternative, and deliberately NOT below `pass`: a
   * strike must be chosen, so this only has to lose to the other strikes.
   * It is the `declareBlock.wouldSucceed` rule one frame over — an option
   * that cannot do the thing must not be priced as if it does.
   */
  strikeUnreachable: number;
  /**
   * Maneuvering to CLOSE the range, when the striker cannot reach.
   *
   * A maneuver is how you change the range (p. 29) and it was priced at
   * a flat `playCard` beside "burn a blood for intercept" — two things
   * that have nothing to do with each other. Worth roughly what the
   * strike it enables is worth, and this VARIES across the option list
   * (the maneuver and the strike are different options in the same
   * decision), so it is the shape §8 says a term must have to matter.
   */
  maneuverToClose: number;
  /**
   * Maneuvering to OPEN the range, when you are the one who can shoot.
   *
   * The mirror of `maneuverToClose`, and it is a real VTES play rather
   * than a curiosity: a ranged strike works at any range (p. 30) and a
   * hand strike does not, so a minion holding a gun is strictly better
   * off at long range against a minion holding nothing.
   *
   * Smaller than closing, because closing rescues a strike that would
   * otherwise do nothing, while opening only denies the opponent theirs —
   * and this policy cannot see whether the opponent has a gun too, in
   * which case opening buys nothing.
   */
  maneuverToOpen: number;
  /**
   * A weapon strike that REACHES, chosen at long range.
   *
   * Above `playCard`, which is what every ability was worth before: the
   * bot preferred its gun at long range only because the hand strike had
   * been penalised, so it was choosing by elimination. This is the
   * positive reason.
   */
  strikeRangedAtLong: number;
  dodgeWhenLosing: number;
  pressToFinish: number;
  pressWhenLosing: number;
  /**
   * A small bias toward your OWN referendum passing — you paid a card and
   * an action for it, so a genuinely neutral one should still pass.
   *
   * It used to be the whole vote policy, together with
   * `voteAgainstOthers`, and the pair were named for a condition —
   * "is this MY referendum" — that **nothing in scope could evaluate**,
   * because `PlayerView` did not project the referendum frame. So the
   * code was `inFavor ? 6 : 4` unconditionally and the bots voted FOR
   * everything: 70 for, 0 against, over 20 games
   * (docs/ai-decision-profile-2026-09-18.md).
   *
   * Now it is what its name says, and it is a TIE-BREAK rather than the
   * decision: the pool arithmetic below outranks it.
   */
  voteOwn: number;
  /**
   * The prior on a RIVAL's referendum whose pool effect this policy
   * cannot price — an "other" referendum, or one whose terms name no
   * seats (docs/ai-vote-scoring-design.md §3).
   *
   * Someone paid a card and an action for it, so it is probably good for
   * them and they are probably not you. That is a weak argument and it is
   * deliberately a weak weight; it exists so the bots do not simply
   * abstain from every title grant, which is what a pure
   * pool-arithmetic scorer would do.
   */
  voteAgainstOthers: number;
  /**
   * What a point of pool moving ONTO a seat is worth to you, by that
   * seat's relation (src/ai/seats.ts). Positive means "I want this".
   *
   * The signs are the game rather than a preference: pool on you is your
   * life (p. 4), pool on your prey is what you must remove to score, and
   * pool on your predator is what they will bleed you with. Cross-table
   * pool is somebody else's problem, and priced like it.
   *
   * These are what make a vote decision a real fork: the two options
   * differ in DIRECTION, so a term that reads the referendum necessarily
   * takes different values on them — which is exactly the condition
   * `richer-options-design.md` §8 says a new term must meet, and the one
   * `blockPressure` and `bleedPressure` structurally could not.
   */
  votePoolMe: number;
  votePoolPrey: number;
  votePoolPredator: number;
  votePoolCross: number;
  /**
   * A referendum that would take a seat to ZERO POOL.
   *
   * Ousting your prey pays twice over and the engine says so:
   * `processOusts` reads the predator before adjacency is rewritten and
   * awards them a victory point (p. 44) **and 6 pool** (p. 36),
   * whatever caused the oust. So a referendum that finishes your prey is
   * not merely progress — it IS the point, and it is worth roughly what
   * a lethal bleed is worth.
   *
   * There is no gradient below the cliff, for the reason §8 measured: the
   * seat's pool is the same for both sides of the fork, so only the
   * threshold can change a decision.
   */
  voteOustsPrey: number;
  voteOustsPredator: number;
  voteOustsCross: number;
  /**
   * Paying a cost in BLOOD rather than in POOL, when the choice is
   * offered (Smiling Jack's unlock toll: "burn 1 pool, or 1 blood from a
   * vampire").
   *
   * Pool is your life and the game is won by removing other people's
   * (p. 4); blood is fuel. So blood first — unless the vampire cannot
   * spare it, which is the guard below.
   *
   * This is the single commonest choice frame in real games: **53 of the
   * 106 answerable choice decisions over 40 games**, every one of them a
   * genuine pool-versus-blood fork, and every one of them previously
   * decided by the seeded tie-break.
   */
  choicePayBlood: number;
  /**
   * Paying blood from a vampire who has little left.
   *
   * "A vampire with no blood left to mend goes to torpor" (p. 31), a
   * vampire at 0 blood MUST hunt (p. 21), and one at 1 cannot pay the
   * next toll. The same judgement `scoreBlock` already makes about a
   * nearly-empty blocker, made in the one other place it matters.
   */
  choicePayBloodEmpty: number;
  /**
   * Discarding the card you can most afford to lose, per REDUNDANT copy —
   * copies the deck was BUILT with, plus copies still in your hand.
   *
   * A discard-down (p. 7) is 45 of those 106 decisions and was answered
   * in offered order. This scores what the policy can legitimately know:
   * the owner's ruling of 2026-09-06 gives an agent its own deck
   * COMPOSITION, so "how many more of these will I see" is arithmetic a
   * player at a table does all the time.
   *
   * It is deliberately NOT a judgement about what the card DOES. That
   * would need a table of card names, which is the failure mode every
   * doc in this set refuses — and the projection gives a card in hand as
   * `{id, name}` with no traits, so the policy could not make one
   * honestly even if it wanted to.
   */
  choiceDiscardRedundant: number;
  /** A blood hunt burns a VAMPIRE, not pool (p. 35), so it is priced by
   *  whose vampire it is rather than through `perSeat`. */
  voteBurnMyMinion: number;
  voteBurnTheirMinion: number;
  /**
   * Per point of BLOOD a cast costs — Alexander Silverson's toll on
   * voting against, or a vote bought with blood (Mob Rule, Rant!).
   *
   * The policy read `o.toll` nowhere at all before this, so it would
   * happily burn blood to add votes to a referendum that was going to
   * pass anyway. Blood is fuel rather than life, so this is smaller than
   * a point of pool — but it is not free, and a vampire at 1 blood
   * cannot pay tolls or mend (p. 31).
   */
  voteTollCost: number;
  /** What a vote that CONSUMES something costs: burning a political action card from hand ("…burned without
   *  regard to the text", p. 28) loses a card, burning the Edge loses the Edge. A minion's or the calling card's
   *  vote is free. 0 (default) prices them as free, as before; the Antigravity exam (2027-01-01) found the live
   *  bot burning a hand card first in 88 of its vote decisions where the model voted with its vampires. */
  voteBurnCardCost: number;
  voteBurnEdgeCost: number;
  /** Taking the Edge is nearly free pool. */
  gainEdge: number;
  /** Announcing a withdrawal (p. 38). Offered only once the library is
   *  exhausted, which is a losing position — 1 guaranteed victory point
   *  beats decking out, so this is worth taking when it appears. */
  withdraw: number;
  /** Discarding: shed the least useful card, but discarding is a cost. */
  discard: number;
  /**
   * Answering a card's question rather than declining it.
   *
   * Must stay above `pass`: declining an OPTIONAL ChoiceFrame is a plain
   * pass, so anything lower makes the AI refuse every optional payoff in
   * the game. Which answer it picks is still offered order.
   */
  answerChoice: number;
  /** A tiny bias toward passing, so the AI does not take pointless
   *  actions purely because they scored 0.001. */
  pass: number;
  /** The owner's soft rules (docs/value-search-bot-design.md §7): 0 off, 1 on. Off by default until a
   *  bench says otherwise. */
  softRules: number;
  /** The size of one soft-rule nudge, in policy points: enough to move a play below `pass`, small
   *  enough for the search's lookahead to override. */
  ruleNudge: number;
  /** The second batch of soft rules, derived from the rulebook and card definitions and approved by the
   *  owner 2026-12-23 (docs/value-search-bot-design.md §9; docs/strategy-rules-candidates.md): 0 off,
   *  1 on. A separate switch so the first eight can be measured alone. */
  softRules2: number;
  /** A bleed action card priced as the bleed it is (owner report 2026-12-28; see `bleedActionWorth`). 1 on,
   *  0 (default until benched) = the old pricing as a plain card play. */
  bleedActionCards: number;
  /**
   * PRICING A FIGHT (docs/ai-rush-design.md). 1 on, 0 off — and **0 is exactly the old policy**, where an
   * enter-combat action at a rival's minion was refused as a gift (`selfOustGuard`) and every other one
   * scored a flat `playCard`. Measured on 2026-12-27: no bot ever rushed (0 of 134 legal offers).
   */
  rush: number;
  /** Sending an opposing vampire to torpor, or burning an ally, in the fight a rush starts. */
  rushTorpor: number;
  /** …plus this per point of the victim's capacity: a bigger vampire is more pool spent and more threat. */
  rushPerCapacity: number;
  /** …plus this when aggravated damage burns the vampire outright (p. 33): no rescue, no return. */
  rushBurn: number;
  /** The chance a strike that would take the victim down does, given the combat cards nobody can see
   *  (a dodge, a combat ends, a prevention). Also the chance their hand strike lands on us. */
  rushLand: number;
  /** Per point of blood a strike makes the victim burn to mend (p. 32), when it cannot take it down. */
  rushBloodDamage: number;
  /** Whose minion the victim is, as a share: the prey's (it blocks our bleeds), the predator's (it bleeds
   *  us), or a cross-table seat's. */
  rushRelationPrey: number;
  rushRelationPredator: number;
  rushRelationCross: number;
}

export const DEFAULT_WEIGHTS: Weights = {
  bleedPrey: 8,
  bleedPerPoint: 4,
  bleedNonPrey: -6,
  huntWhenEmpty: 20,
  // Below `pass` (0.5): a hunt that gains nothing still locks the vampire.
  huntFutile: -0.5,
  bleedZero: 0,
  wakeWaste: 0,
  convertRule: 0,
  hunt: 1,
  influenceTransfer: 6,
  influenceProgress: 6,
  influenceCapacity: 0.1,
  // ZERO by measurement, not by omission — see the Weights comment.
  influenceUnlocks: 0,
  cryptDraw: 3,
  /**
   * Left at 12, and MEASURED rather than assumed.
   *
   * Raising it to 30 looked obviously right — moving a finished vampire
   * into play costs no transfer, where a transfer that would finish a
   * different one now scores up to ~12.4 and could outrank it. The bench
   * says it changes **nothing**: 240 games, an exactly identical result,
   * because the ordering does not matter — the AI adds the last counter
   * first and then moves BOTH vampires out in the same phase.
   *
   * Reverted rather than shipped, because a weight that provably does
   * nothing is noise in a table whose whole purpose is to be argued with.
   */
  influenceOut: 12,
  rescue: 5,
  diablerize: 9,
  blockBleed: 3,
  blockPerBleedPoint: 3,
  // A vampire eaten is gone for good and its eater is stronger for it, so
  // this is worth a bad combat.
  blockDiablerize: 25,
  // A hunt gains its actor 1 blood. Blocking costs a lock, a combat, and
  // the chance to block something that matters — so it is deliberately
  // BELOW `pass`, and the AI lets hunts through.
  blockHunt: 0,
  blockRescue: 4,
  blockCardEffect: 3,
  blockPolitical: 7,
  blockActorRelation: 0,
  blockOther: 1,
  blockOutmatched: -6,
  playCard: 2,
  poolCost: -2,
  // The cliff that was hard-coded in `scorePlay`, now a weight.
  poolFloor: 2,
  // The owner's number: "low health, maybe like 8 or so".
  lowPoolThreshold: 8,
  lowPoolCaution: 1,
  /**
   * MEASURED, and the result was not the one I expected.
   *
   * The first version priced all sixteen families on plausible reasoning
   * (a card on the table is worth having, combat advantage is worth
   * having, denial is worth about what it denies). Four mirror matches of
   * 800 games said that policy was **better on Hecata (+0.115 ±0.112) and
   * WORSE on Toreador (−0.155, replicated on fresh deals)** — which fails
   * this project's own bar of "never measurably worse".
   *
   * Pricing only what moves POOL — the currency the game is actually won
   * in (p. 43) — clears the bar: Toreador **+0.106 ±0.105**, Hecata
   * +0.056, Brujah +0.045, Nosferatu −0.099, the last three inside their
   * margins. So that is what ships.
   *
   * THE ZEROES ARE A RESULT, NOT AN OMISSION. What is NOT established is
   * which of the twelve is responsible: they were only ever measured
   * together, and "board and combat are harmful" would be over-claiming
   * from the runs actually made. The plausible reading is that this policy
   * has no way to CONVERT board presence or combat advantage into pool, so
   * paying for them only diverts it from bleeding — but that is a
   * hypothesis, and isolating the twelve is a measurement someone can
   * make. The tags stay in the vocabulary because they are correct facts
   * about the option, wanted by the UI and by any search agent.
   */
  effectValue: {
    bleed: 3,
    poolDrain: 3,
    poolGain: 2.5,
    steal: 3,
    deny: 0,
    board: 0,
    bloodGain: 0,
    damage: 0,
    votes: 0,
    unlock: 0,
    combat: 0,
    stealth: 0,
    intercept: 0,
    prevent: 0,
    search: 0,
    wake: 0,
  },
  selfOustGuard: -1000,
  strikeLethal: 12,
  strikeDamage: 2,
  strikeUnreachable: -2,
  maneuverToClose: 4,
  maneuverToOpen: 2.5,
  strikeRangedAtLong: 5,
  dodgeWhenLosing: 6,
  pressToFinish: 5,
  pressWhenLosing: -4,
  voteOwn: 2,
  voteAgainstOthers: 1.5,
  votePoolMe: 1,
  votePoolPrey: -1,
  votePoolPredator: -0.6,
  votePoolCross: -0.2,
  voteOustsPrey: 25,
  voteOustsPredator: 6,
  voteOustsCross: 2,
  voteBurnMyMinion: -20,
  voteBurnTheirMinion: 6,
  voteTollCost: 1.5,
  voteBurnCardCost: 0,
  voteBurnEdgeCost: 0,
  choicePayBlood: 1.5,
  choicePayBloodEmpty: -4,
  choiceDiscardRedundant: 0.4,
  gainEdge: 5,
  withdraw: 12,
  discard: -1,
  answerChoice: 2,
  pass: 0.5,
  softRules: 0,
  ruleNudge: 3,
  softRules2: 0,
  // Off until a bench proves it (the owner's rule for bot changes; bench name `balanced:bleedcards`).
  bleedActionCards: 0,
  // docs/ai-rush-design.md §6.2. MEASURED, not reasoned: at 14 (a sure torpor of a 5-capacity vampire
  // beating a 1-bleed) the Gangrel precon lost 0.333 ±0.190 VP to Deep Song rushes displacing bleeds, and
  // Wild Hunt gained nothing. At 8 a torpor of a mid-size vampire is worth a little less than a 1-bleed
  // (0.7 × 13 + 2 = 11.1 against 12), so the bot rushes a big target, a burn, or when it has no better
  // action: Gangrel −0.017 ±0.061, Wild Hunt +0.067 ±0.100 with 118 rushes. Shipped code (§6.4–6.5): six
  // rush decks pooled −0.021 ±0.058 VP with 447 rushes where the old policy took 1; the promotion bench's
  // gap +0.002 (no difference proven). Behaviour, not strength.
  rush: 1,
  rushTorpor: 8,
  rushPerCapacity: 1,
  rushBurn: 6,
  rushLand: 0.7,
  rushBloodDamage: 0.5,
  rushRelationPrey: 1,
  rushRelationPredator: 1,
  rushRelationCross: 0.5,
};

/** A seeded, reproducible stream. The same shape the engine's RNG uses. */
export interface Rng {
  rngState: number;
}

/** xorshift32 — the engine's own generator, so an AI and a game seeded
 *  alike behave alike across runs and machines. */
function nextInt(rng: Rng, bound: number): number {
  let x = rng.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rng.rngState = x | 0;
  return Math.abs(x) % Math.max(1, bound);
}

function seatOf(view: PlayerView, id: SeatId) {
  return view.seats.find((s) => s.id === id);
}

/** Every minion on the table, with the seat that controls it. */
function allMinions(view: PlayerView): Array<{ m: MinionState; seat: SeatId }> {
  return view.seats.flatMap((s) => s.minions.map((m) => ({ m, seat: s.id })));
}

function findMinion(view: PlayerView, id: string): { m: MinionState; seat: SeatId } | null {
  return allMinions(view).find((x) => x.m.id === id) ?? null;
}

/** A rough "how hard does this minion hit" — printed strength plus any
 *  strength its attached cards advertise. The view shows attachments on
 *  face-up minions, so this is information the AI is entitled to. */
function power(m: MinionState): number {
  let s = m.strength;
  for (const p of m.attached) s += p.statics.strength ?? 0;
  return s;
}

/** Pool the seat would have left after paying `cost`. */
function poolAfter(view: PlayerView, seat: SeatId, cost: number): number {
  return (seatOf(view, seat)?.pool ?? 0) - cost;
}

/**
 * What a play PAYS BACK in pool, so a card that costs 1 and returns 3 is
 * not read as a spend at all.
 *
 * Without this the survival layer would refuse exactly the cards a seat
 * on 4 pool most needs — the blood-to-pool masters whose entire purpose
 * is to undo the position that triggers the refusal.
 */
function poolGainOf(effects: PlayEffect[] | undefined): number {
  let gain = 0;
  for (const e of effects ?? []) if (e.tag === "poolGain") gain += e.amount ?? 1;
  return gain;
}

export interface HeuristicOptions {
  weights?: Partial<Weights>;
  /** Seed for tie-breaking. Two agents with the same seed and the same
   *  decisions behave identically. */
  seed?: number;
}

export class HeuristicAgent implements Agent {
  protected readonly w: Weights;
  private readonly rng: Rng;

  constructor(opts: HeuristicOptions = {}) {
    this.w = { ...DEFAULT_WEIGHTS, ...(opts.weights ?? {}) };
    // A non-zero state: xorshift is stuck at zero.
    this.rng = { rngState: (opts.seed ?? 0x5eed) | 1 };
  }

  /** One option: one score, no draw from the stream, no state (Agent.singleOptionPure). Subclasses that track the game say otherwise. */
  get singleOptionPure(): boolean {
    return true;
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView): string {
    if (options.length === 0) throw new Error("no options offered");
    let best: LegalOption = options[0]!;
    let bestScore = -Infinity;
    let ties = 0;
    for (const o of options) {
      const s = this.score(o, dp, view);
      if (s > bestScore) {
        best = o;
        bestScore = s;
        ties = 1;
      } else if (s === bestScore) {
        // Reservoir sampling on the seeded stream: every tied option is
        // equally likely, and the choice is reproducible.
        ties += 1;
        if (nextInt(this.rng, ties) === 0) best = o;
      }
    }
    return best.id;
  }

  /** The whole policy. One score per option; no side effects. */
  /** PUBLIC so a search agent can blend this opinion with a lookahead and
   *  use it to order candidates (docs/ai-v2-design.md §4). Reading a score
   *  changes nothing, so exposing it costs no invariant. */
  score(o: LegalOption, dp: DecisionPoint, view: PlayerView): number {
    const w = this.w;
    const me = view.you;
    const prey = preyOf(view, me);

    switch (o.kind) {
      case "pass":
        return w.pass;

      case "takeAction": {
        const base = this.scoreAction(o, view, me, prey);
        return w.softRules2 !== 0 ? base + w.softRules2 * this.actionRule(o, dp, view, me) : base;
      }

      case "endMinionPhase":
        // Slightly worse than passing, so the AI does not close its phase
        // while it still has something worth doing. If nothing else
        // scores above `pass`, this is what is left.
        return w.pass - 0.1;

      case "gainEdgePool":
        return w.gainEdge;

      case "announceWithdrawal":
        // The engine offers this only when the library is EXHAUSTED and
        // the hand is short (p. 38) — a position with no way back, since
        // nothing will ever be drawn again. One certain victory point is
        // worth more than playing out the deck-out.
        return w.withdraw;

      case "declareBlock":
        return this.scoreBlock(o, view, me);

      case "chooseStrike": {
        const base = this.scoreStrike(o, view, me);
        return w.softRules2 !== 0 ? base + w.softRules2 * this.strikeRule(o, view) : base;
      }

      case "usePress":
        return this.scorePress(o, view, me);

      case "castVote":
        return this.scoreVote(o, dp, view, me);

      case "playCard":
        return this.scorePlay(o, dp, view, me);

      case "discard":
        return w.softRules2 !== 0 ? w.discard + w.softRules2 * this.discardRule(o, view) : w.discard;

      case "burnOptionDiscard":
        // A card no minion of ours can use, swapped for a fresh draw at no
        // cost (p. 17) — always worth more than holding it.
        return w.discard + 1;

      case "transferToVampire":
        return this.scoreInfluence(o, view, me);
      case "influenceOut":
        // Scarce and table taxes can make an otherwise free graduation
        // lethal. Never prefer self-ousting to a legal alternative.
        return selfOusts(o, view) ? w.selfOustGuard : w.influenceOut;
      case "cryptDraw":
        return selfOusts(o, view) ? w.selfOustGuard : w.cryptDraw;
      case "mergeVampire":
        return selfOusts(o, view) ? w.selfOustGuard : w.influenceOut;
      case "followPath": {
        const m = (seatOf(view, me)?.minions ?? []).find((x) => x.id === o.minion);
        const unlocks = o.unlocksCards ?? 0;
        const boardMatches = (seatOf(view, me)?.minions ?? []).some(
          (x) => x.kind === "vampire" && x.sect === "sabbat" && x.path === o.path,
        );
        if (unlocks <= 0 && !boardMatches) return w.pass - 0.1;
        if (m && !m.inTorpor && m.blood <= 1 && unlocks <= 0) return w.pass - 0.1;
        return w.pass + 1 + unlocks;
      }
      case "transferToPool":
        // Pulling counters back off a vampire undoes your own influence —
        // and is precisely what a seat about to be ousted should do with
        // them. Counters sitting in the uncontrolled region buy nothing
        // until the vampire arrives, and a seat that is ousted first never
        // gets there.
        //
        // The condition is the FLOOR rather than the gradient, so it is
        // self-limiting: each counter taken back raises the pool, and the
        // moment the pool clears the floor this goes back to being the
        // worst option on the list. No unbounded stripping of the region.
        if ((seatOf(view, me)?.pool ?? 0) <= w.poolFloor) return w.influenceTransfer;
        return -w.influenceTransfer;

      case "diablerizeOffer":
        return w.diablerize;

      case "useAbility":
        if (selfOusts(o, view)) return w.selfOustGuard;
        // Unlocking an infernal minion costs pool, unlike a free ability.
        // Never deliberately oust ourselves, and preserve pool at the floor.
        if (o.params["infernalUnlock"] !== undefined) {
          const pool = seatOf(view, me)?.pool ?? 0;
          return pool <= 1 ? w.selfOustGuard : pool <= w.poolFloor ? w.pass - 0.1 : w.playCard;
        }
        // A WEAPON THAT REACHES, at a range where hands do not. The
        // engine says which abilities are ranged strikes, so this is a
        // positive reason to pick the gun rather than the leftover after
        // the hand strike was penalised.
        if (o.strikeReaches && view.combat?.range === "long") return w.strikeRangedAtLong;
        // NEVER BUY OUT A BOON. "Burn this card by giving that Methuselah 6
        // pool" (Extremis Boon) is six pool now against a debt this policy
        // cannot price, so it keeps paying the debt instead.
        // docs/boons-design.md §7
        if (o.params["give"] !== undefined) return w.selfOustGuard;
        // NEVER FUND A RIVAL'S CARD. Pool paid onto a card another Methuselah controls (Open War: "move 1
        // counter from their pool to this card … burn it and gain 4 pool", paid to its CONTROLLER) is
        // pool given away (owner review, 2026-12-28: funded by non-controllers).
        if (o.params["pays"] !== undefined && o.source !== undefined) {
          const owner = entryController(view, o.source);
          if (owner !== null && owner !== me) return w.pass - 1;
        }
        // "The opposing minion cannot use cards requiring Protean or
        // Vicissitude … a werewolf gets -2 strength" (Powder of Rigidity)
        // does nothing to an opponent that is neither, and the card has no
        // other use — so it is kept for one that is.
        // docs/equip-unlocks-design.md §6
        if (o.params["do"] === "ban") {
          const opp = view.seats
            .flatMap((s) => s.minions)
            .find((m) => m.id === view.combat?.opponent);
          if (!opp) return -w.playCard;
          // Read off the viewed minion, not `derived.ts`, which this module
          // may not import: printed Disciplines, and the werewolf tag on the
          // ally's own card.
          const d = opp.disciplines;
          const wolf = opp.attached.some((p) => p.card.id === opp.id && p.tags.includes("werewolf"));
          return d["pro"] || d["vic"] || wolf ? w.playCard : -w.playCard;
        }
        if (w.softRules !== 0 && o.params["dir"] !== undefined) {
          const rule = this.bloodMoveRule(o, view, me);
          if (rule !== null) return w.playCard + w.softRules * rule;
        }
        return w.playCard;

      case "useEntryAction": {
        // A GRANTED RUSH (Red List hunt, a rush grant on a card in play) is priced by its fight, like a
        // rush card (docs/ai-rush-design.md §3). At `rush: 0` it is the flat price below, as it was.
        const target = o.params["target"];
        if (w.rush !== 0 && o.entersCombat && target !== undefined) {
          const holder = findMinion(view, target);
          const actor = findMinion(view, o.minion)?.m;
          if (holder && actor) {
            const blood = o.cost?.blood ?? 0;
            const v = this.rushValue(view, me, actor, holder, blood);
            if (v === null) return w.pass - 1;
            if (actor.blood - blood <= 0) return w.selfOustGuard;
            return w.playCard - blood * 0.5 + (o.cost?.pool ?? 0) * w.poolCost + w.rush * v;
          }
        }
        // An ability of a card already in play costs nothing to try and
        // is usually why the card is there.
        return w.playCard;
      }

      case "useManeuver":
        return this.scoreManeuver(o, view);

      case "restoreCapacity":
      case "preventCredit":
      case "burnForIntercept":
      case "burnForUnlock":
      case "cancelGrant":
      case "blockerPenalty":
        // Credits already paid for: spending them is free value.
        return w.playCard;

      case "payToCancel":
        // Never pay to cancel your own card, and when the card names a
        // victim, pay only if it is you — "ANY Methuselah can cancel this
        // card" (Personal Involvement) otherwise has every bot with spare
        // pool buying somebody else out (docs/out-of-turn-cancels-design.md §7).
        if (view.pendingCard?.seat === me) return w.selfOustGuard;
        if (o.harms !== undefined && o.harms !== me) return w.selfOustGuard;
        // Only worth it if the pool is genuinely spare — two clear of the
        // floor, which was a hard-coded 4 and is now whatever this style
        // calls safe.
        return poolAfter(view, me, o.pool) >= w.poolFloor + 2
          ? w.playCard
          : w.selfOustGuard;

      case "cancelBlock":
        // Withdrawing is rarely right for a policy this simple.
        return -1;

      case "cancelVotes": {
        // Emissary's anarch belongs to the caller, so its votes push FOR.
        // Lock to cancel them only when this seat wants the referendum to
        // fail. docs/vampire-votes-design.md §5
        const ref = view.referendum;
        if (!ref || o.targetSeat === me) return -1;
        return this.referendumValue(ref, view, me) < 0 ? w.playCard : -1;
      }

      case "chooseTerms":
        // WHERE TO AIM IT. The caller used to answer this in offered
        // order, so a bot that landed Parity Shift chose its victim by
        // coin flip — and terms are the PAYLOAD, chosen on success only
        // (p. 25's exception, p. 27), after the card, the action and the
        // referendum have all been paid for.
        return this.scoreTerms(o, view, me);

      case "raiseChoice":
        // A delayed Call the Wild Hunt trigger opens a mandatory X/card
        // selection after the player accepts this ranged environmental hit.
        return w.playCard + w.strikeDamage;

      case "answerChoice":
        return this.scoreChoice(o, view, me);

    }
  }

  /**
   * HOW PRESSED THIS SEAT IS FOR POOL: 0 when comfortable, rising to 1 at
   * the floor (docs/ai-pool-preservation-design.md).
   *
   * Linear between the two, and deliberately so: the only claim being
   * made is that the price of a point of pool goes UP as the pool goes
   * down, and a curve would be a second claim nobody has measured.
   *
   * Total over silly weights — a style that set its threshold below its
   * floor would otherwise divide by a negative span and get a policy that
   * spends harder the closer it is to death.
   */
  private poolPressure(view: PlayerView, me: SeatId): number {
    const w = this.w;
    const pool = seatOf(view, me)?.pool ?? 0;
    if (pool >= w.lowPoolThreshold) return 0;
    const span = w.lowPoolThreshold - w.poolFloor;
    if (span <= 0) return pool <= w.poolFloor ? 1 : 0;
    return Math.min(1, Math.max(0, (w.lowPoolThreshold - pool) / span));
  }

  /**
   * HOW MUCH THIS SEAT CARES, 0…1 — the position scaled by temperament
   * and clamped, so `lowPoolCaution` cannot push a style past certainty.
   *
   * ONE helper, read by every site that spends pool, because one question
   * asked in two places will drift — and a bot that refuses a 3-pool
   * master while cheerfully paying the same 3 as a card's toll has not
   * learned anything. Each site scales this by its OWN local price (a
   * per-point cost, a currency fork); what none of them re-derives is how
   * pressed the seat is.
   */
  private poolUrgency(view: PlayerView, me: SeatId): number {
    return Math.min(1, this.poolPressure(view, me) * this.w.lowPoolCaution);
  }

  /** The multiplier on a point of pool: 1 when comfortable, 3 at full
   *  urgency — so a `poolCost` of −2 becomes −6. */
  private poolBite(view: PlayerView, me: SeatId): number {
    return 1 + 2 * this.poolUrgency(view, me);
  }

  /**
   * "Unless it is absolutely necessary" — the one exemption.
   *
   * A seat with NO minion in play is not saving itself by hoarding: it
   * has no way to bleed, block or hunt, and pool it never spends is pool
   * its predator takes anyway. Boardless seats influence at full price.
   */
  private boardless(view: PlayerView, me: SeatId): boolean {
    return (seatOf(view, me)?.minions.length ?? 0) === 0;
  }

  /**
   * WHICH answer to a choice frame (docs/ai-answer-choice-design.md).
   *
   * Two families, and they are the two that actually occur — measured
   * over 40 games, 98 of the 106 answerable choice decisions are one or
   * the other:
   *
   *  - **53 are a COST with a currency** (Smiling Jack's unlock toll:
   *    "burn 1 pool, or 1 blood from a vampire");
   *  - **45 are a discard-down** (p. 7).
   *
   * Everything else keeps `answerChoice` and falls to the seeded
   * tie-break. THAT FALLBACK IS LOAD-BEARING and must never become 0:
   * declining an optional choice frame is a plain `pass`, and when this
   * scored 0 against `pass` at 0.5 the AI turned down **every optional
   * payoff in the game** — Cave of Apples, Dead Pool, Hunting the Beast,
   * the rush-outcome riders. The deltas below are added to it rather than
   * replacing it, so that fix survives.
   *
   * No card text is read. The scorer is total over params it does not
   * recognise, because a key means different things on different cards —
   * the trap that ate a first draft of the referendum terms
   * (docs/ai-referendum-view-design.md §5.1).
   */
  private scoreChoice(
    o: Extract<LegalOption, { kind: "answerChoice" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const base = w.answerChoice;
    if (selfOusts(o, view)) return w.selfOustGuard;
    const wildHuntX = o.params["wildHuntX"];
    if (wildHuntX !== undefined) return base + Number(wildHuntX) * w.strikeDamage;
    if (w.convertRule !== 0 && o.id.startsWith("choice:Anarch Convert") && o.params["target"]) return base + w.convertRule;

    // A COST, with a choice of currency. Pool is life (p. 4); blood is
    // fuel — so blood, unless the vampire cannot spare it.
    const pay = o.params["pay"];
    // Priced off the same urgency as every other pool spend, so the
    // currency fork moves with the pool instead of being settled once at
    // design time.
    //
    // At a comfortable pool this is `base` exactly, as it was — which
    // matters more than it looks: `base` is what keeps an OPTIONAL frame
    // above `pass`, and the note above records what happened the last
    // time this fell to 0. At full urgency it lands just below
    // `choicePayBloodEmpty`, which is the claim in one line: a pressed
    // seat would rather send a vampire out to hunt (p. 21) than pay with
    // its life, and it declines an optional frame that only takes pool.
    if (pay === "pool") {
      return base + (w.choicePayBloodEmpty - 1) * this.poolUrgency(view, me);
    }
    if (pay === "blood") {
      const payer = o.params["pick"] ? findMinion(view, o.params["pick"]) : null;
      // A derived read must be TOTAL: the named vampire can have left
      // play between the frame opening and this decision.
      if (!payer) return base;
      // "A vampire with no blood left to mend goes to torpor" (p. 31) and
      // one at 0 MUST hunt (p. 21). Taking the last blood is not a saving.
      if (payer.m.blood <= 1) return base + w.choicePayBloodEmpty;
      return base + w.choicePayBlood;
    }

    // A BID to keep a Methuselah in the game (Extremis Boon). The opening
    // bid, when there is pool to spare and the victim is not my prey —
    // whose oust is my point and 6 pool. Anything above the opening bid
    // loses to the pass answer, which scores `base`: this policy does not
    // bid a debt up. docs/boons-design.md §7
    const bidFor = o.params["bidFor"];
    if (bidFor !== undefined) {
      const bid = Number(o.params["bid"]);
      if (bidFor === preyOf(view, me)) return base - 1;
      if (poolAfter(view, me, bid) <= w.poolFloor) return base - 1;
      return o.params["minimum"] === "1" ? base + 1 : base - 1;
    }

    // A BID for control of a vampire (Hostile Takeover, Temptation of
    // Greater Power). The least bid that tops the table, while what winning
    // costs (`pays`: half, for the controller) stays within half the
    // vampire's capacity and above the pool floor — so the controller
    // defends its own vampire at half price. Never where the runner-up pays
    // too (Malkavian Time Auction): a losing bid there is pool for nothing.
    // docs/auctions-design.md §6
    const bidOn = o.params["bidOn"];
    if (bidOn !== undefined) {
      if (o.params["runnerUpPays"] === "1") return base - 1;
      const target = findMinion(view, bidOn)?.m;
      if (!target || target.kind !== "vampire") return base - 1;
      const pays = Number(o.params["pays"] ?? o.params["bid"]);
      if (poolAfter(view, me, pays) <= w.poolFloor) return base - 1;
      if (pays > Math.ceil(target.capacity / 2)) return base - 1;
      return o.params["minimum"] === "1" ? base + 1 : base - 1;
    }

    // HOW MUCH TO OWE (Temptation of Greater Power): the most. The total is
    // the same either way, and pool kept now is pool that can still be
    // spent.
    const credit = o.params["credit"];
    if (credit !== undefined) return base + Number(credit) / 10;

    // A DISCARD, or any choice that names one of my cards: shed the most
    // redundant one.
    //
    // `deckList` is the deck AS BUILT, not what is left in it — it is not
    // decremented as cards are drawn, and `search.ts` has to subtract the
    // ash heap and the table to get a remainder. Copies-as-built is a
    // deliberately cruder signal and the right one here: it is monotone
    // with what remains, it needs no second reconstruction of the deck,
    // and "I built four of these" is exactly the reason one of them is
    // cheap to lose.
    const mine = seatOf(view, me);
    const hand = Array.isArray(mine?.hand) ? mine.hand : [];
    // The engine backfills the card's NAME where it can — but a
    // discard-down names the card by INSTANCE ID in `params.card`, and
    // measured over 40 games that is the form 45 of 45 of them take, so
    // reading only `o.card` fired on none of them. Resolve the id against
    // the hand, which the viewer may read in full (p. 7).
    const name = o.card ?? hand.find((c) => c.id === o.params["card"])?.name;
    if (name) {
      const built = (mine?.deckList?.library ?? []).filter((n) => n === name).length;
      const inHand = hand.filter((c) => c.name === name).length;
      // −1 so a singleton scores 0 rather than a bonus: the term is about
      // REDUNDANCY, and one copy is not redundant.
      const redundancy = Math.max(0, built + inHand - 1);
      return base + redundancy * w.choiceDiscardRedundant;
    }

    return base;
  }

  /**
   * WHICH uncontrolled vampire gets the counter.
   *
   * The policy used not to ask: every transfer scored a flat
   * `influenceTransfer`, so the ties broke on the tie-breaking stream and
   * the AI decided by coin flip — spreading counters thinly across its
   * whole uncontrolled region and taking far longer to put anything on
   * the table. The data was in `PlayerView` the whole time: a seat's own
   * uncontrolled region is readable to its owner (p. 14).
   *
   * Two terms, and the first does most of the work:
   *
   *  - **`influenceProgress / remaining`.** Counters already spent buy
   *    nothing until the vampire is actually in play, so finishing one is
   *    worth more than starting two — and the same term prefers a cheap
   *    vampire over an expensive one, which is the right early-game
   *    instinct for the same reason.
   *  - **`influenceCapacity × capacity`**, a tie-break: among vampires
   *    needing the same number of counters, take the bigger one. Small
   *    enough that it never beats being closer to done.
   *
   * Capacity is read through the view's own `MinionState`, so a granted
   * point of capacity counts, and the score can never fall to where
   * passing the influence phase would win — a policy that stopped
   * influencing would never build a board at all.
   */
  private scoreInfluence(
    o: Extract<LegalOption, { kind: "transferToVampire" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const seat = seatOf(view, me);
    // A TRANSFER IS A POOL SPEND, and this scorer had no idea: every
    // transfer scored 6 or more against a `pass` of 0.5, so a bot on 4
    // pool moved four of them onto a 7-capacity vampire it would never
    // finish and handed its predator a one-bleed oust. This is the worst
    // of the three sites, because it is the one the bot reaches every
    // single turn.
    //
    // A CLIFF, not a gradient, and by the §8 law rather than by taste:
    // the pool is identical for every candidate in an influence decision,
    // so a smooth discount cannot choose between them, and it cannot beat
    // `pass` either without being large enough to stop the bot building a
    // board at all. What the floor does is stop the phase.
    //
    // The exemption is the one that matters: a seat with nothing in play
    // influences at full price, because hoarding pool behind an empty
    // table is a slower way of losing, not a way of surviving.
    if (selfOusts(o, view) || (!this.boardless(view, me) && poolAfter(view, me, 1) <= w.poolFloor)) {
      return w.selfOustGuard;
    }
    const entry = seat?.uncontrolled.find((u) => u.card?.id === o.minion);
    // A vampire the view will not show us (it cannot be one of ours) —
    // score it as an ordinary transfer rather than guessing.
    if (!entry?.card) return w.influenceTransfer;
    const capacity = entry.card.capacity;
    const remaining = Math.max(1, capacity - entry.counters);
    if (w.convertRule !== 0 && entry.card.name?.startsWith("Anarch Convert") && remaining <= 1 &&
        !(seat?.minions ?? []).some((m) => m.kind === "vampire" && m.title === null)) return w.influenceTransfer;
    // WHICH vampire unlocks the hand you are actually holding. A card's
    // requirements live in the handler registry, which this policy has no
    // access to and should not — so the engine counts them and says
    // (docs/richer-options-design.md §7). Absent on an old fixture's
    // option, which then scores exactly as it did before.
    const unlocks = o.playableCards ?? 0;
    return (
      w.influenceTransfer +
      w.influenceProgress / remaining +
      w.influenceCapacity * capacity +
      w.influenceUnlocks * unlocks +
      (w.softRules2 !== 0 ? w.softRules2 * this.secondVampireRule(view, me, o.minion) : 0)
    );
  }

  /**
   * Estimate whether the automatic blood hunt after a successful diablerie
   * would burn the acting vampire. Only uses face-up minions, titles,
   * attached vote statics, public vote auras and the Edge — never hidden
   * hands or the engine's full GameState. Opponents are assumed to prefer
   * burning the diablerist; our own sources are assumed to oppose it.
   */
  private estimatedBloodHuntPassChance(
    view: PlayerView,
    me: SeatId,
    diablerist: MinionState,
    victimId: string,
  ): number {
    // The engine skips the referendum entirely for this public protection.
    if (diablerist.attached.some((p) => p.statics.noBloodHunt)) return 0;

    let votesAgainst = 0;
    let votesFor = 0;
    const auraVotes = (minion: MinionState): number => {
      let total = 0;
      for (const holder of view.seats) {
        const cards = [
          ...holder.permanents,
          ...holder.minions.filter((m) => m.id !== victimId).flatMap((m) => m.attached),
        ];
        for (const card of cards) {
          const controller = card.controller ?? holder.id;
          for (const aura of [...(card.aura ? [card.aura] : []), ...(card.auras ?? [])]) {
            if (aura.scope === "controller" && minion.controller !== controller) continue;
            if (aura.clan !== undefined && minion.clan !== aura.clan) continue;
            if (aura.sect !== undefined && minion.sect !== aura.sect) continue;
            if (aura.titledOnly && minion.title === null) continue;
            if (aura.title !== undefined && minion.title !== aura.title) continue;
            if (aura.whilePreyHasTorporVampire) {
              const prey = preyOf(view, controller);
              if (!seatOf(view, prey ?? "")?.minions.some((m) => m.kind === "vampire" && m.inTorpor)) {
                continue;
              }
            }
            total += aura.votes ?? 0;
          }
        }
      }
      return total;
    };

    for (const seat of view.seats) {
      if (seat.ousted) continue;
      for (const m of seat.minions) {
        // The diablerized vampire is burned before the blood hunt starts,
        // so its own title and attached vote sources will not be available.
        if (m.id === victimId) continue;
        if (m.inTorpor || m.torporPending || m.expelledThisTurn) continue;
        if (m.attached.some((p) => p.statics.cannotCastVotes)) continue;
        // The Hunt Club can bar the hunted vampire from voting in its own
        // blood hunt; other vampires controlled by the same seat still vote.
        if (
          m.id === diablerist.id &&
          m.attached.some((p) => p.statics.cannotCastVotesInOwnBloodHunt)
        ) {
          continue;
        }

        const baseVotes = Math.max(
          0,
          (m.title === null ? 0 : TITLE_VOTES[m.title]) +
            m.attached.reduce((n, p) => n + (p.statics.votes ?? 0), 0) +
            auraVotes(m),
        );
        let forBonus = 0;
        let againstBonus = 0;
        for (const p of m.attached) {
          const bonus = p.statics.voteBonus;
          if (!bonus || (bonus.variant !== undefined && bonus.variant !== "bloodHunt")) continue;
          if (bonus.direction !== "against") forBonus += bonus.amount;
          if (bonus.direction !== "for") againstBonus += bonus.amount;
        }
        if (seat.id === me) votesAgainst += baseVotes + againstBonus;
        else votesFor += baseVotes + forBonus;
      }
    }

    // The Edge is one additional flexible vote for its controller.
    if (view.edge === me) votesAgainst += 1;
    else if (view.edge) votesFor += 1;

    const total = votesAgainst + votesFor;
    if (total === 0) return 0;
    // A smooth, deterministic estimate rather than pretending the public
    // counts guarantee an outcome: one vote of advantage is meaningful,
    // while a large hostile majority makes the burn increasingly likely.
    const margin = votesFor - votesAgainst;
    return 1 / (1 + Math.exp(-margin / 1.5));
  }

  private scoreAction(
    o: Extract<LegalOption, { kind: "takeAction" }>,
    view: PlayerView,
    me: SeatId,
    prey: SeatId | null,
  ): number {
    const w = this.w;
    const actor = findMinion(view, o.minion)?.m;
    switch (o.action) {
      case "bleed": {
        // The engine offers a bleed at the prey by default (p. 21), and
        // now says what it is WORTH — every static, aura and conditional
        // already in the number.
        //
        // This used to read `bleedAmount`, the minion's PRINTED field, so
        // a card in play that made a bleed worth three looked like a
        // bleed worth one and the AI scored its most common decision on
        // the wrong number. Falling back to the printed value keeps old
        // fixtures working rather than assuming 1
        // (docs/richer-options-design.md).
        const amount = o.bleed ?? actor?.bleedAmount ?? 1;
        if (amount <= 0 && w.bleedZero !== 0) return w.bleedZero;
        // A bleed the target can absorb forever is still progress; a
        // bleed that can OUST them is the whole game.
        // A predator bleed (Rafaele Giovanni) ousts for no victory point,
        // so only the prey bleed earns the lethal bonus, and it is scored
        // below the prey bleed.
        if (o.bleedTarget) return w.bleedPerPoint;
        const target = prey ? seatOf(view, prey) : null;
        // NOTE: between "ousts them" and "does not" there is nothing — a
        // bleed at a prey on 4 scores exactly like one at a prey on 25.
        // A pressure GRADIENT was built here and measured: it flips 0 of
        // 7361 decisions even at 5x strength, because the prey's pool is
        // the same for every bleed option in a decision and so cannot
        // change an argmax (docs/richer-options-design.md §8).
        const lethal = target && amount >= target.pool ? 25 : 0;
        return w.bleedPrey + amount * w.bleedPerPoint + lethal;
      }
      case "hunt": {
        if (!actor) return 0;
        // A vampire at 0 blood MUST hunt (p. 21) and is offered nothing
        // else, so this is really about the vampire that MAY.
        if (actor.blood === 0) return w.huntWhenEmpty;
        // What the hunt would actually put on them, which the engine now
        // says. A vampire at capacity gains NOTHING — p. 6 sends the
        // excess to the blood bank, not to the Methuselah's pool — so
        // that hunt is a minion phase spent on nothing and should lose to
        // passing. The option stays legal because hunting triggers cards
        // that care (docs/futile-options-design.md).
        const gain = o.gain ?? 1;
        if (gain === 0) return w.huntFutile;
        // Hunting is otherwise a wasted action for a vampire that can act,
        // and worth more the emptier they are.
        return (actor.blood <= 1 ? w.hunt + 2 : w.hunt) + (gain - 1);
      }
      case "leaveTorpor":
        return w.rescue;
      case "rescue":
        return w.rescue;
      case "diablerize": {
        if (isOwnDiablerie(o, view)) return w.selfOustGuard;
        // Diablerising your own vampire destroys one of your own assets and
        // brings a blood hunt back on you — never worth it. The engine
        // allows any torpid vampire as a target (only self is excluded), so
        // the policy must say no here.
        const found = findMinion(view, o.targetMinion ?? "");
        const victim = found?.m;
        if (!victim) return w.diablerize;
        // A bigger vampire is more blood and a bigger trophy; the prey's
        // vampire is worth slightly more still.
        const rel = relationTo(view, me, found.seat);
        const relationBonus = rel === "prey" ? 2 : rel === "predator" ? 1 : 0;
        const reward = w.diablerize + victim.capacity * 0.5 + relationBonus;
        // The blood hunt targets the DIABLERIST, not the victim. Price the
        // chance that hostile table votes burn our acting vampire as an
        // expected loss; a noBloodHunt protection makes this cost zero.
        const bloodHuntShielded =
          actor !== undefined &&
          victim.capacity < actor.capacity &&
          view.seats.some((s) =>
            s.permanents.some(
              (p) =>
                p.statics.barsBloodHuntAboveCounters &&
                actor.capacity > (p.counters ?? 0),
            ),
          );
        const burnChance =
          actor && !bloodHuntShielded
            ? this.estimatedBloodHuntPassChance(view, me, actor, victim.id)
            : 0;
        const burnCost = actor ? 10 + actor.capacity * 2.5 : 0;
        return reward - burnChance * burnCost;
      }
      case "cardEffect":
        // Shuffling equipment between its own minions: legal, never a plan
        // (docs/equip-from-minion-design.md §5). Scored below passing.
        if (o.equipCards) return w.pass - 0.2;
        return w.playCard;
    }
    // A bleed aimed somewhere other than the prey (the option list can
    // carry a chosen target) is money handed to a player you cannot oust.
    return w.bleedNonPrey;
  }

  /**
   * HOW TO VOTE (docs/ai-vote-scoring-design.md).
   *
   * Price the referendum, then take the side of the price. The bots used
   * to vote FOR everything — 70 of 70 over 20 games, including
   * referendums that burned their own pool — because the weights were
   * named for a condition nothing in scope could evaluate.
   *
   * `value` is "how much I want this to pass", so the two sides of the
   * fork are `+value` and `-value` and the argmax picks the side. That is
   * the structural property §8 demands and the reason this is worth
   * building where a pressure gradient was not.
   */
  private scoreVote(
    o: Extract<LegalOption, { kind: "castVote" }>,
    dp: DecisionPoint,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const ref = view.referendum;
    const cost = (o.toll ?? 0) * w.voteTollCost +
      (o.source.startsWith("card:") ? w.voteBurnCardCost : o.source === "edge" ? w.voteBurnEdgeCost : 0);

    // NEVER PAY INTO A SETTLED REFERENDUM. "More for than against passes,
    // ties fail" (p. 28) — and the engine has already worked out that no
    // combination of remaining sources changes it. A blood toll or a
    // bought vote here buys nothing that exists.
    //
    // Gates the COST only, never the direction: a hand nobody can see can
    // still grant votes, so `decided` has a known false-positive mode and
    // must not be trusted with anything but money
    // (docs/ai-vote-economy-design.md §4).
    if (o.decided && cost > 0) return w.pass - 1;

    // No referendum projected (an older view, or a granted referendum
    // that declared nothing): fall back to the old prior rather than to
    // zero, so the bots still take part.
    if (!ref) return (o.inFavor ? w.voteOwn : w.voteAgainstOthers) + o.count * 0.5 - cost;

    const value = this.referendumValue(ref, view, me);

    // A DIRECTED GRANT can only be cast one way — "+N votes AGAINST the
    // referendum" (Protected District) is bucketed by direction and may
    // only be spent that way (docs/polling-votes-design.md §3). So this
    // is not a fork at all: it is cast-or-decline, and scoring it as one
    // half of a fork would compare it against `pass` by accident.
    //
    // Found by a test rather than by reading: 30 of 31 vote decisions on
    // the politics table fork, and the one that does not is a grant
    // (docs/ai-vote-scoring-design.md §2.1).
    const sameSource = dp.options.filter(
      (x): x is Extract<LegalOption, { kind: "castVote" }> =>
        x.kind === "castVote" && x.source === o.source,
    );
    const oneWay = !sameSource.some((x) => x.inFavor !== o.inFavor);
    const wanted = o.inFavor ? value : -value;
    if (oneWay) {
      // Cast it only if it pushes the way we want; otherwise leave the
      // source unspent, which is a real option and costs nothing.
      return wanted > 0 ? wanted + o.count * 0.5 - cost : w.pass - 1;
    }
    return wanted + o.count * 0.5 - cost;
  }

  /**
   * How much this seat wants the referendum to PASS. Positive means yes.
   *
   * Everything here is read off the projection, which carries only what
   * is face up at the table: who called it, what it declared, and which
   * seats its terms named.
   */
  private referendumValue(
    ref: NonNullable<PlayerView["referendum"]>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;

    // A BLOOD HUNT burns a vampire, not pool (p. 35), so `perSeat` is the
    // wrong instrument entirely — the question is whose vampire it is.
    if (ref.variant === "bloodHunt") {
      const target = ref.bloodHuntTarget ? findMinion(view, ref.bloodHuntTarget) : null;
      if (!target) return 0;
      const cap = target.m.capacity ?? 0;
      // Burning an 11-capacity vampire is a bigger deal than burning a
      // 1-capacity one, whichever seat it belongs to — so the urgency to
      // vote one way or the other scales with what would be lost or gained.
      if (referendumBurnsOwnMinion(view)) return w.voteBurnMyMinion - cap;
      if (w.softRules !== 0) return w.voteBurnTheirMinion + cap * 0.5 + w.softRules * this.burnRule(view, me, target.seat, cap);
      return w.voteBurnTheirMinion + cap * 0.5;
    }

    let value = 0;
    const perSeat = ref.perSeat;
    if (perSeat) {
      for (const [seat, delta] of Object.entries(perSeat)) {
        // `delta` is signed: positive means that seat GAINS pool.
        value += delta * this.poolWeight(view, me, seat);
        // The cliff. A seat this would take to zero is ousted, and the
        // seat that profits is their PREDATOR — 1 victory point and 6
        // pool (p. 44, p. 36), whoever caused it.
        if (referendumOustsSeat(view, seat)) {
          value += this.oustWeight(view, me, seat);
          // §7 rule 5: keep the predator short but alive — its oust hands its seat to a stronger player.
          if (w.softRules !== 0 && relationTo(view, me, seat) === "predator") value -= w.softRules * (w.voteOustsPredator + w.ruleNudge);
        }
        // §7 rule 5: table balance. A cross-table seat losing pool is worth more when it leads the table and
        // less (or a loss) when it is the weakest: a lopsided table goes to the leader.
        if (w.softRules !== 0 && relationTo(view, me, seat) === "cross") value += w.softRules * -delta * 0.5 * standing(view, seat);
      }
    }

    // Nothing priceable — a title grant, or a card that charges the table
    // from the board rather than from its terms. Fall back to the prior:
    // mine is probably good for me, theirs is probably good for them.
    if (value === 0) {
      value += ref.caller === me ? w.voteOwn : -w.voteAgainstOthers;
    } else if (ref.caller === me) {
      // A tie-break, not a decision — it must never outweigh the pool
      // arithmetic, which is why it is small and added rather than
      // replacing anything. The bot CAN vote against its own referendum
      // when the terms turned out badly, which is a real VTES play.
      value += w.voteOwn * 0.25;
    }
    return value;
  }

  /**
   * WHERE TO AIM YOUR OWN REFERENDUM
   * (docs/ai-referendum-terms-design.md).
   *
   * Reads the deltas the engine resolved onto the option — no parsing of
   * `params` here, deliberately. The same keys carry opposite signs on
   * different cards, so a scorer that parsed them would aim a burn at its
   * own prey on one card and a gift at it on another.
   *
   * **The whole option list is ONE referendum**, so the polarity, the
   * card and the caller are constant across it — by the
   * `richer-options-design.md` §8 law only what VARIES can change the
   * choice, and what varies is exactly which seats the option names.
   * That is why this term works where a pressure gradient did not.
   *
   * An option the engine could not price (a clan, a location, a minion,
   * a title) scores at the old flat value and falls to the seeded
   * tie-break — which is the previous behaviour, kept on purpose so an
   * unpriceable card is no worse off than it was.
   */
  private scoreTerms(
    o: Extract<LegalOption, { kind: "chooseTerms" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    if (!o.perSeat) return w.answerChoice;
    let value = w.answerChoice;
    for (const [seat, delta] of Object.entries(o.perSeat)) {
      value += delta * this.poolWeight(view, me, seat);
      // Aiming a referendum at a seat it would OUST is the best a
      // political action ever does — and at yourself, the worst.
      const pool = seatOf(view, seat)?.pool ?? 0;
      if (delta < 0 && pool + delta <= 0) value += this.oustWeight(view, me, seat);
    }
    return value;
  }

  /**
   * WHICH RANGE SUITS THIS MINION (docs/ai-combat-range-design.md §5.1).
   *
   * A ranged strike works at any range and a hand strike only at close
   * (p. 30), so the question is not "close is good" but "which of us is
   * armed for the range we would end up at":
   *
   *  - **no reach, and we are at LONG** — our strike does nothing where
   *    we stand. Closing rescues it, and this is the big one.
   *  - **reach, and we are at CLOSE** — opening denies a bare-handed
   *    opponent their strike while ours still works. Smaller, because it
   *    only denies rather than rescues, and because this policy cannot
   *    see whether they are armed too.
   *  - otherwise the range already suits us, and moving is a cost.
   *
   * Below `pass` in that last case rather than merely cheap: "spend the
   * credit because it is there" is how a bot maneuvers itself out of its
   * own combat.
   */
  private scoreManeuver(
    o: Extract<LegalOption, { kind: "useManeuver" }>,
    view: PlayerView,
  ): number {
    const w = this.w;
    const long = view.combat?.range === "long";
    const armed = o.rangedStrikeAvailable === true;
    if (long && !armed) return w.maneuverToClose;
    if (!long && armed) return w.maneuverToOpen;
    return w.pass - 1;
  }

  /** What a point of pool moving onto `seat` is worth to `me`. */
  private poolWeight(view: PlayerView, me: SeatId, seat: SeatId): number {
    const w = this.w;
    switch (relationTo(view, me, seat)) {
      case "me":
        return w.votePoolMe;
      case "prey":
        return w.votePoolPrey;
      case "predator":
        return w.votePoolPredator;
      case "cross":
        return w.votePoolCross;
    }
  }

  /** What ousting `seat` is worth to `me`. */
  private oustWeight(view: PlayerView, me: SeatId, seat: SeatId): number {
    const w = this.w;
    switch (relationTo(view, me, seat)) {
      // Ousting yourself dominates everything, exactly as it does
      // everywhere else in this file.
      case "me":
        return w.selfOustGuard;
      case "prey":
        return w.voteOustsPrey;
      // Good — the pressure on us stops — but their predator takes the
      // victory point, not us.
      case "predator":
        return w.voteOustsPredator;
      case "cross":
        return w.voteOustsCross;
    }
  }

  private scoreBlock(
    o: Extract<LegalOption, { kind: "declareBlock" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const blocker = findMinion(view, o.minion)?.m;
    const act = view.action;
    if (!blocker || !act) return 0;

    // NEVER attempt a block that cannot succeed. p. 25 lets a failed
    // attempt be retried "as often as the blocking Methuselah wishes",
    // so an agent that attempts a hopeless block does not merely waste a
    // decision — it can loop forever, which is exactly what the first
    // batch run did (docs/ai-v1-design.md §3). The termination is a
    // judgement, and this is the judgement.
    //
    // Read off the OPTION, which the engine now fills in: it computed
    // this to build the option in the first place, so asking it is both
    // cheaper and safer than re-deriving from the view
    // (docs/richer-options-design.md §1).
    if (!o.wouldSucceed) return -Infinity;
    // The toll is paid to ATTEMPT, not to succeed — so it is a real cost
    // even on a block that works.
    const toll = o.toll;

    // What is the action worth stopping? A bleed at us is pool; anything
    // else is worth less.
    // The LIVE value, which the view now reports. This read the acting
    // minion's PRINTED `bleedAmount` — the same wrong number the bleed
    // option itself used to carry, surviving one decision along, and in
    // the place it matters most: 236 of 269 block decisions in real games
    // are against a bleed. Falling back to the printed field keeps old
    // fixtures working rather than assuming 1.
    const bleedAtMe =
      act.kind === "bleed" && act.target === me
        ? (act.bleed ?? findMinion(view, act.acting)?.m.bleedAmount ?? 1)
        : 0;
    // What is this action worth stopping? A bleed is pool off our own
    // total; everything else is worth what it would have DONE, which
    // varies enormously — see the weights.
    const worthStopping = (): number => {
      if (bleedAtMe > 0) return w.blockBleed + bleedAtMe * w.blockPerBleedPoint;
      switch (act.kind) {
        case "diablerize":
          return w.blockDiablerize;
        case "hunt":
          return w.blockHunt;
        case "rescue":
        case "leaveTorpor":
          return w.blockRescue;
        case "cardEffect":
          // WHAT THE CARD IS, which the projection now says. Only one
          // distinction is drawn, and only one is safe to draw without a
          // table of card names: a political action's success calls a
          // referendum, and stopping the action is the cheapest way there
          // is to stop the referendum.
          return act.political ? w.blockPolitical : w.blockCardEffect;
        // A bleed aimed at somebody else. Stopping it protects a player
        // we are not trying to protect, and costs us the blocker.
        case "bleed":
          return w.blockOther;
      }
    };
    let score = worthStopping() - toll;

    // WHOSE action it is. At 0 by default — live, unvalidated, and one
    // flag away (see the weight). The actor is the same for every blocker
    // in this decision, so by the §8 law it cannot choose BETWEEN
    // blockers; what it can move is whether to block at all, which is a
    // real fork against `pass`.
    if (w.blockActorRelation !== 0) {
      const byRelation: Record<string, number> = {
        predator: 1,
        prey: 0.4,
        cross: -0.8,
        me: 0,
      };
      score += w.blockActorRelation * (byRelation[relationTo(view, me, act.actingSeat)] ?? 0);
    }

    // A bleed that would oust us must be stopped almost regardless of
    // what the combat costs.
    const myPool = seatOf(view, me)?.pool ?? 0;
    if (bleedAtMe >= myPool) score += 50;
    // Below that cliff there is NO gradient, and that was measured rather
    // than overlooked: a term scaling with "this bleed as a fraction of
    // the pool I have left" flips 0 of 7361 decisions even at 5x
    // strength, because it is identical for every blocker in the
    // decision and blocking already beats passing whenever it is legal
    // (docs/richer-options-design.md §8).

    // Blocking with someone who will be flattened is usually a mistake —
    // unless the bleed is lethal, which the bonus above outweighs.
    const actor = findMinion(view, act.acting)?.m;
    if (actor && power(actor) > power(blocker) + blocker.blood) score += w.blockOutmatched;
    // A nearly-empty blocker cannot pay tolls or mend damage (p. 31).
    if (blocker.kind === "vampire" && blocker.blood <= 1) score += w.blockOutmatched / 2;
    if (w.softRules !== 0) score += w.softRules * this.blockRule(view, me, bleedAtMe, blocker);
    if (w.softRules2 !== 0) score += w.softRules2 * this.escapeBlockRule(view, blocker);
    return score;
  }

  private scoreStrike(
    o: Extract<LegalOption, { kind: "chooseStrike" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    // WHO WE ARE FIGHTING, which the view now says. The policy used to
    // score strikes on kind alone and approximate "are we losing" from our
    // own weakest ready minion — a guess about the wrong minion, since the
    // one in the fight may be neither the weakest nor even in danger.
    const c = view.combat;
    const mine = c?.side ? findMinion(view, c.side === "acting" ? c.acting : c.opposing)?.m : null;
    const foe = c?.opponent ? findMinion(view, c.opponent)?.m : null;
    // "A vampire with no blood left to mend goes to torpor" (p. 31), so a
    // strike that meets their remaining blood is the one that ends it.
    const lethal = foe !== null && foe !== undefined && power(mine ?? foe) >= foe.blood;
    // Losing is about THIS combat: their strength against our blood.
    const losing =
      mine && foe ? power(foe) >= mine.blood : this.fragile(view, me);

    // "A hand strike does not reach at long range" (p. 29) — the engine
    // resolves it to nothing. Only the BARE hand strike is affected: a
    // weapon's strike arrives as a `useAbility` option, never as a
    // `chooseStrike`, so this cannot silently disarm a gun.
    const unreachable = c?.range === "long";

    switch (o.strike) {
      case "hand":
        // Before the `lethal` bonus, not after: a strike that cannot land
        // cannot be the killing blow, and awarding it there made a futile
        // hand strike the best-scoring option on the list.
        return unreachable ? w.strikeUnreachable : w.strikeDamage + (lethal ? w.strikeLethal : 0);
      case "dodge":
        // Dodging is right when the minion in the fight is the one at
        // risk — and pointless when our own strike would end it first.
        return losing && !lethal ? w.dodgeWhenLosing : 0;
      case "combatEnds":
        return losing && !lethal ? w.dodgeWhenLosing + 1 : 1;
      case "burnEquipment":
        return w.strikeDamage + 1;
      case "stealBlood":
        return w.strikeDamage + 1;
    }
    return 0;
  }

  /** Are our minions in poor shape? Used to prefer defensive strikes. */
  private fragile(view: PlayerView, me: SeatId): boolean {
    const mine = seatOf(view, me)?.minions ?? [];
    const ready = mine.filter((m) => !m.inTorpor);
    if (ready.length === 0) return true;
    return ready.some((m) => m.blood <= 1);
  }

  private scorePress(
    o: Extract<LegalOption, { kind: "usePress" }>,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    if (!o.toContinue) return 0;
    // Pressing keeps a combat going, so it is worth it exactly when we
    // are winning THIS one — measured against the minion we are actually
    // fighting rather than against our own weakest vampire elsewhere.
    const c = view.combat;
    const mine = c?.side ? findMinion(view, c.side === "acting" ? c.acting : c.opposing)?.m : null;
    const foe = c?.opponent ? findMinion(view, c.opponent)?.m : null;
    if (!mine || !foe) return this.fragile(view, me) ? w.pressWhenLosing : w.pressToFinish;
    // Close to finishing them, and not close to being finished.
    if (foe.blood <= power(mine)) return w.pressToFinish + 3;
    return power(foe) >= mine.blood ? w.pressWhenLosing : w.pressToFinish;
  }

  private scorePlay(
    o: Extract<LegalOption, { kind: "playCard" }>,
    dp: DecisionPoint,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    if (w.wakeWaste !== 0) {
      const tags = (o.effects ?? []).map((e) => e.tag);
      const onlyBlockHelp = tags.length > 0 && tags.every((t) => t === "wake" || t === "intercept");
      if (onlyBlockHelp && (dp.window === "action.afterResolution" ||
          (tags.includes("wake") && !this.blockFeasible(view, me, o.minion)))) return w.wakeWaste;
    }
    // The AI does not read card TEXT — that would be a second, drifting
    // model of what cards do. It reads what the engine now reports on the
    // option: the LIVE cost, already including every modifier in force
    // (docs/richer-options-design.md §2).
    const pool = seatOf(view, me)?.pool ?? 0;
    const cost = o.cost ?? { blood: 0, pool: 0 };

    // Pool is life. Never spend down to a position an ordinary bleed
    // would oust you from, whatever the card promises.
    //
    // NET of what the play pays back: the cliff used to read the gross
    // cost, so a seat on 4 pool refused the blood-to-pool master that
    // would have put it back on 7 — it refused the cure because it had
    // the disease (docs/ai-pool-preservation-design.md §3).
    const netPool = cost.pool - poolGainOf(o.effects);
    if (netPool > 0 && pool - netPool <= w.poolFloor) return w.selfOustGuard;

    // A blood cost is real but recoverable — a vampire can hunt. Charge
    // it lightly, and refuse a play that would empty the payer, since a
    // vampire at 0 blood must hunt and can do nothing else (p. 21).
    const payer = o.minion === null ? null : findMinion(view, o.minion)?.m;
    if (payer && cost.blood > 0 && payer.blood - cost.blood <= 0) return w.selfOustGuard;

    // NEVER KEEP YOUR OWN PREY IN THE GAME. In the oust window a play saves
    // the Methuselah it names (Life Boon), and when that is our prey it
    // throws away our own victory point and 6 pool. The price is a pool
    // gift the option does not carry as a cost, so a seat near its floor
    // keeps it too. docs/victory-points-design.md §7
    if (dp.window === "oust") {
      const saved = o.params["seat"];
      if (saved === undefined || saved === preyOf(view, me)) return w.selfOustGuard;
      // Saving YOURSELF costs nothing (Extremis Boon asks the table to pay),
      // and a seat on no pool is always under its floor — so the floor
      // prices a gift to someone else, never a rescue of me.
      // docs/boons-design.md §7
      if (saved !== me && pool - 1 <= w.poolFloor) return w.selfOustGuard;
    }

    // AN AUCTION. Selling one of my own cards (Malkavian Time Auction) is a
    // price this policy cannot set, so it never calls one. An auction for
    // control is called only on a rival's vampire worth bidding for, with
    // pool left after the card to open the bidding. docs/auctions-design.md §6
    const auction = o.params["auction"];
    if (auction === "sale") return w.selfOustGuard;
    if (auction === "control") {
      const target = findMinion(view, o.params["target"] ?? "");
      if (!target || target.seat === me) return w.selfOustGuard;
      if (Math.ceil(target.m.capacity / 2) < 2) return w.selfOustGuard;
      if (pool - cost.pool - 1 <= w.poolFloor) return w.selfOustGuard;
    }

    // NEVER UNDO YOUR OWN BLOCK. "The action resolves as if unblocked
    // instead" (Lesser Boon) lets through the very action this seat chose
    // to stop, for a promise this policy cannot price.
    if (o.params["unblock"] !== undefined) return w.selfOustGuard;

    // PAYING SOMEBODY ELSE'S BLEED (Major Boon) is a pool spend the option
    // does not carry as a cost. Only to stop an oust — the bleed takes the
    // target's last pool — never for my prey, whose oust is my point, and
    // never down to the floor.
    const pays = o.params["pays"];
    if (pays !== undefined) {
      const saved = o.params["seat"];
      const amount = Number(pays);
      const savedPool = saved ? (seatOf(view, saved)?.pool ?? 0) : 0;
      if (!saved || saved === preyOf(view, me)) return w.selfOustGuard;
      if (amount < savedPool || pool - amount <= w.poolFloor) return w.selfOustGuard;
    }

    // KEEPING A VAMPIRE OUT OF TORPOR (Minor Boon) is a gift unless the
    // vampire is my predator's: then the card's own clause, "this vampire
    // cannot bleed you", turns it against them.
    if (dp.window === "torpor") {
      const kept = o.params["target"] ? findMinion(view, o.params["target"]) : null;
      if (!kept || kept.seat !== predatorOf(view, me)) return w.selfOustGuard;
    }

    // NEVER CANCEL YOUR OWN CARD. Inside another card's as-played window a
    // "deny" play is a cancel of that card (p. 7), and Direct Intervention
    // or Hide the Mind will happily name one of this seat's own.
    // docs/out-of-turn-cancels-design.md §7
    if (
      dp.window === "card.asPlayed" &&
      view.pendingCard?.seat === me &&
      (o.effects ?? []).some((e) => e.tag === "deny")
    ) {
      return w.selfOustGuard;
    }

    // DO NOT GIVE CARDS AWAY. Several cards read "put this card on a
    // vampire" and enumerate EVERY seat's minions, because the card says
    // "a vampire" and the rules mean it — Vessel is the one that got
    // played on a prey's vampire in a real game (owner report), handing
    // them a blood engine for 1 pool.
    //
    // The test is what the play DOES, not which card it is: a permanent
    // landing on somebody else's minion is fine when it is hostile
    // (a corruption counter, a lock, a burn) and is a gift otherwise. So
    // an option that targets a minion this seat does not control has to
    // carry at least one effect that hurts, or it is not considered.
    //
    // EXCEPT A FIGHT. An action to enter combat also targets a rival's minion and carries no hostile tag
    // (Bum's Rush summarises to `combat`), and was refused here as a gift — so no bot ever rushed. The
    // engine says which plays are rushes; those are priced by the fight instead (docs/ai-rush-design.md).
    const onTarget = o.params["target"];
    const holder = onTarget ? findMinion(view, onTarget) : null;
    const rushActor = w.rush !== 0 && o.entersCombat && o.minion !== null ? findMinion(view, o.minion)?.m : undefined;
    let fight = 0;
    if (holder && rushActor) {
      const v = this.rushValue(view, me, rushActor, holder, cost.blood);
      // Fighting your own minion is never this policy's plan.
      if (v === null) return w.pass - 1;
      fight = w.rush * v;
    } else if (holder && holder.seat !== me) {
      const hostile = (o.effects ?? []).some(
        (e) =>
          e.tag === "deny" ||
          e.tag === "damage" ||
          e.tag === "poolDrain" ||
          e.tag === "steal",
      );
      if (!hostile) return w.selfOustGuard;
    } else if (holder && holder.seat === me && o.kind === "playCard" && o.minion === null) {
      // THE MIRROR: a master put on MY minion that only hurts its holder (Fame's pool burns, Society of
      // Leopold's blood) is a gift to the table. Hurts and helps nothing: refused (owner report, 2026-12-28).
      const tags = new Set((o.effects ?? []).map((e) => e.tag));
      const hurts = tags.has("poolDrain") || tags.has("damage");
      const helps = ["poolGain", "bloodGain", "bleed", "stealth", "intercept", "votes", "prevent", "search", "combat", "unlock", "wake"].some((t) => tags.has(t as never));
      if (hurts && !helps) return w.selfOustGuard;
    }

    // THE GRADIENT, above the cliff. A point of pool is dearer the less
    // of it there is, so a seat under the threshold stops preferring the
    // expensive card in hand and — when the price outweighs what the card
    // does — stops playing it at all, because `pass` is still 0.5.
    //
    // Charged on the GROSS cost, at a multiplier that is 1 unless the
    // seat is under the threshold — so at a comfortable pool this is
    // arithmetically the line it replaced, and every measurement behind
    // `poolCost` and `effectValue` still describes the policy. A play
    // that pays for itself keeps the ordinary price: the bite is a brake
    // on SPENDING pool, and a card that returns more than it takes is not
    // spending it.
    const bite = netPool > 0 ? this.poolBite(view, me) : 1;
    let score = w.playCard + cost.pool * w.poolCost * bite - cost.blood * 0.5;
    // A BLEED ACTION CARD IS A BLEED (owner report, 2026-12-28: Show of Force offered 731 times, chosen 0;
    // Illegalism 706 / 6). In the minion phase a card played by a minion with a bleed in its summary and
    // nothing put in play is an action card that bleeds ("Ⓓ Bleed with +1 bleed"): it was priced as a card
    // play (2 + 3 per point of BONUS) against a plain bleed priced as a bleed (12), so the plain bleed always
    // won and 58 cards of the pool were dead in the bot's hand. Priced now as the plain bleed of the same
    // minion at its bleed plus the card's bonus, plus whatever else the card does, plus a little for cycling
    // a card. Modifiers (+1 bleed during a bleed) are played in other windows and are not touched.
    const bleedCard = w.bleedActionCards !== 0 ? this.bleedActionWorth(o, dp, view, me) : null;
    if (bleedCard !== null) {
      score = bleedCard + cost.pool * w.poolCost * bite - cost.blood * 0.5;
      score += this.effectValue((o.effects ?? []).filter((e) => e.tag !== "bleed"));
      score += fight;
      if (w.softRules !== 0) score += w.softRules * this.playRules(o, dp, view, me);
      if (w.softRules2 !== 0) score += w.softRules2 * this.playRules2(o, dp, view, me);
      return score;
    }
    // What the card actually does. Before this, everything a card did was
    // invisible here and only its price was not — so the policy reliably
    // preferred the cheapest card in hand, which is the opposite of how
    // the game is played.
    score += this.effectValue(o.effects);
    score += fight;
    // Prefer using cards during our own actions over speculative ones.
    if (windowIsOurAction(dp.window)) score += 1;
    if (w.softRules !== 0) score += w.softRules * this.playRules(o, dp, view, me);
    if (w.softRules2 !== 0) score += w.softRules2 * this.playRules2(o, dp, view, me);
    return score;
  }

  /** A bleed action card's worth as a bleed (see the call), or null when the play is not one. */
  private bleedActionWorth(o: Extract<LegalOption, { kind: "playCard" }>, dp: DecisionPoint, view: PlayerView, me: SeatId): number | null {
    if (dp.window !== "turn.minion" || o.minion === null) return null;
    const effects = o.effects ?? [];
    if (effects.some((e) => e.tag === "board")) return null;
    const bleed = effects.find((e) => e.tag === "bleed");
    if (!bleed) return null;
    const plain = dp.options.find((x) => x.kind === "takeAction" && x.action === "bleed" && x.minion === o.minion) as
      | Extract<LegalOption, { kind: "takeAction" }>
      | undefined;
    const actor = findMinion(view, o.minion)?.m;
    const base = plain?.bleed ?? actor?.bleedAmount ?? 1;
    const amount = Math.max(0, base + (bleed.amount ?? 1));
    const prey = preyOf(view, me);
    const target = prey ? seatOf(view, prey) : null;
    const lethal = target && amount >= target.pool ? 25 : 0;
    return this.w.bleedPrey + amount * this.w.bleedPerPoint + lethal + 0.5;
  }

  /**
   * Price a play's effect summary.
   *
   * An ABSENT amount counts as ONE, not as zero: a cancel, a wake or a
   * card put into play has no natural size, and treating "no number" as
   * "no value" would price exactly the cards whose whole point is not
   * numeric — which is the trap the summary's own doc warns about.
   *
   * A negative amount is a REDUCTION (a card that takes a bleed away),
   * and it keeps its sign: taking two bleed off an opponent's action is
   * worth about what adding two to your own is.
   */
  /** §7 rules 1, 3 and 7, on a card play. Each returns a nudge; desperation turns them off. */
  private playRules(
    o: Extract<LegalOption, { kind: "playCard" }>,
    dp: DecisionPoint,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const tags = new Set((o.effects ?? []).map((e) => e.tag));
    if (tags.size === 0 || desperate(view)) return 0;
    let nudge = 0;
    // 1. Hold a wake for a block, unless two or more sit in hand (a quick discard).
    if (tags.has("wake")) {
      const wakes = new Set(
        dp.options
          .filter((x) => x.kind === "playCard" && (x.effects ?? []).some((e) => e.tag === "wake"))
          .map((x) => x.id.split(":").pop()),
      );
      if (wakes.size < 2 && !this.blockFeasible(view, me, o.minion)) nudge -= w.ruleNudge;
    }
    // 3. A pure +bleed card waits until the blocking step is over (FAQ p. 46).
    const act = view.action;
    if (
      act && act.actingSeat === me && act.kind === "bleed" && act.blockedBy === null && act.step === "A" &&
      dp.window === "action.effects" && [...tags].every((t) => t === "bleed") &&
      (o.effects ?? []).some((e) => e.tag === "bleed" && (e.amount ?? 1) > 0)
    ) nudge -= w.ruleNudge;
    // 7. Unlock after an action only with a plan: an action card in hand, or a prey close to ousting.
    if (tags.has("unlock") && dp.window === "action.afterResolution") {
      const prey = preyOf(view, me);
      const preyPool = prey ? (seatOf(view, prey)?.pool ?? 99) : 99;
      if (!handHasType(view, "Action") && preyPool > 5) nudge -= w.ruleNudge;
    }
    return nudge;
  }

  // ---------------------------------------------------------------------------------------------------
  // The second batch (docs/value-search-bot-design.md §9, docs/strategy-rules-candidates.md). Each returns
  // a nudge in policy points. Rules that HOLD a card for later switch off when the seat is desperate;
  // rules that only stop a plain waste (C3) or pick a target (D3) do not.
  // ---------------------------------------------------------------------------------------------------

  /** A1: discard a dead card — one no minion of ours can play — or a third copy of a reaction or combat card. */
  private discardRule(o: Extract<LegalOption, { kind: "discard" }>, view: PlayerView): number {
    const w = this.w;
    const hand = ownHand(view);
    const card = hand.find((c) => c.id === o.card);
    if (!card) return 0;
    const lift = w.pass - w.discard;
    if (o.usable === false) return lift + w.ruleNudge;
    const t = cardTypes(card.name);
    if ((t.includes("Reaction") || t.includes("Combat")) && hand.filter((c) => c.name === card.name).length >= 3) {
      return lift + w.ruleNudge / 2;
    }
    return 0;
  }

  /** B2: until two vampires are out, prefer the uncontrolled vampire closest to coming out (cheaper on ties). */
  private secondVampireRule(view: PlayerView, me: SeatId, target: string): number {
    const seat = seatOf(view, me);
    if (!seat) return 0;
    if (seat.minions.filter((m) => m.kind === "vampire" && !m.inTorpor).length >= 2) return 0;
    let best: { id: string; left: number; cap: number } | null = null;
    for (const u of seat.uncontrolled) {
      if (!u.card) continue;
      const left = Math.max(0, u.card.capacity - u.counters);
      if (!best || left < best.left || (left === best.left && u.card.capacity < best.cap)) {
        best = { id: u.card.id, left, cap: u.card.capacity };
      }
    }
    return best?.id === target ? this.w.ruleNudge / 2 : 0;
  }

  /** Votes a seat's ready vampires hold, as the table can count them (titles and attached votes). */
  private visibleVotes(view: PlayerView, seat: SeatId): number {
    let n = 0;
    for (const m of seatOf(view, seat)?.minions ?? []) {
      if (m.kind !== "vampire" || m.inTorpor) continue;
      n += (m.title ? TITLE_VOTES[m.title] : 0) + m.attached.reduce((k, p) => k + (p.statics.votes ?? 0), 0);
    }
    return n;
  }

  /** C5, C6, C9 on a minion's action. */
  private actionRule(
    o: Extract<LegalOption, { kind: "takeAction" }>,
    dp: DecisionPoint,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const N = w.ruleNudge;
    let nudge = 0;
    // C9. A rescue costs 2 blood (p. 22): worth it for a big or titled vampire, not for a small one.
    if (o.action === "rescue") {
      const t = findMinion(view, o.targetMinion ?? "")?.m;
      if (t) nudge += t.capacity >= 5 || t.title ? N : t.capacity <= 3 ? -N : 0;
    }
    if (desperate(view)) return nudge;
    const seat = seatOf(view, me);
    const type = deckType(seat?.deckList?.library ?? []);
    nudge += this.lastBlockerRule(view, me, o.minion);
    // C5. While the prey has unlocked blockers, lead with the weakest bleed and keep the best for when they
    // are spent (a blocker locks, p. 24). Never hold back a bleed that ousts; a racer with stealth in hand
    // does not need to bait.
    if (o.action === "bleed" && !(type === "racer" && handHasType(view, "Action Modifier"))) {
      const prey = preyOf(view, me);
      const preySeat = prey ? seatOf(view, prey) : undefined;
      const blockers = (preySeat?.minions ?? []).filter((m) => !m.locked && !m.inTorpor).length;
      const bleeds = dp.options.filter(
        (x): x is Extract<LegalOption, { kind: "takeAction" }> => x.kind === "takeAction" && x.action === "bleed",
      );
      const actors = new Set(bleeds.map((x) => x.minion));
      if (preySeat && blockers > 0 && actors.size >= 2) {
        const amounts = bleeds.map((x) => x.bleed ?? 1);
        const hi = Math.max(...amounts), lo = Math.min(...amounts);
        const amt = o.bleed ?? 1;
        if (hi > lo && hi < preySeat.pool) {
          if (amt === hi) nudge -= N / 2;
          else if (amt === lo) nudge += N / 2;
        }
      }
    }
    return nudge;
  }

  /** C6: a combat or wall deck keeps its last unlocked minion home against a predator that can bleed a
   *  third of the pool next turn. Off when desperate (racing is then the way out). */
  private lastBlockerRule(view: PlayerView, me: SeatId, minion: string): number {
    if (desperate(view)) return 0;
    const seat = seatOf(view, me);
    if (!seat) return 0;
    const type = deckType(seat.deckList?.library ?? []);
    if (type !== "fighter" && type !== "wall") return 0;
    const free = seat.minions.filter((m) => !m.locked && !m.inTorpor);
    if (free.length !== 1 || free[0]!.id !== minion) return 0;
    const pred = predatorOf(view, me);
    const threat = (seatOf(view, pred ?? "")?.minions ?? [])
      .filter((m) => !m.inTorpor)
      .reduce((n, m) => n + Math.max(1, m.bleedAmount ?? 1), 0);
    return threat * 3 >= seat.pool ? -this.w.ruleNudge : 0;
  }

  /** H1: with a combat-ends or dodge card the blocker can play, a block is safe — the block itself stops
   *  the action (p. 27), the fight only risks the blocker. */
  private escapeBlockRule(view: PlayerView, blocker: MinionState): number {
    if (desperate(view)) return 0;
    const escape = ownHand(view).some((c) => {
      const roles = cardCombatRoles(c.name);
      return (roles.has("combatEnds") || roles.has("dodge")) && mayPlayByDiscipline(blocker, c.name);
    });
    return escape ? this.w.ruleNudge / 2 : 0;
  }

  /** The fight from the viewer's side, or null when the viewer is not in it. */
  private fight(view: PlayerView) {
    const c = view.combat;
    if (!c?.side || !c.opponent) return null;
    const mine = findMinion(view, c.side === "acting" ? c.acting : c.opposing)?.m;
    const foe = findMinion(view, c.opponent)?.m;
    if (!mine || !foe) return null;
    const foeSide: "acting" | "opposing" = c.side === "acting" ? "opposing" : "acting";
    const myStr = c.strength?.[c.side] ?? power(mine);
    const foeStr = c.strength?.[foeSide] ?? power(foe);
    const close = c.range !== "long";
    const foeStrike = c.strikes?.[foeSide] ?? null;
    // What the foe's strike would take off us: its announced strike if there is one, else its hands.
    const foeHits = foeStrike
      ? foeStrike.combatEnds || foeStrike.dodge || foeStrike.declined ? 0 : foeStrike.damage
      : close ? foeStr : 0;
    return {
      c, mine, foe, myStr, foeStr, close, foeStrike, foeSide,
      // Our hand strike sends the foe to torpor (a vampire) or burns it (an ally).
      canDrop: close && myStr > 0 && myStr >= foe.blood,
      // Its strike would do the same to ours.
      losing: foeHits > 0 && foeHits >= mine.blood,
      side: c.side,
    };
  }

  /** H5 for the built-in strikes: the second chooser reads the first (p. 30). */
  private strikeRule(o: Extract<LegalOption, { kind: "chooseStrike" }>, view: PlayerView): number {
    const f = this.fight(view);
    if (!f || desperate(view) || f.side !== "opposing" || !f.foeStrike) return 0;
    if (f.losing && !f.canDrop && (o.strike === "dodge" || o.strike === "combatEnds")) return this.w.ruleNudge;
    return 0;
  }

  /** C3, C7, D1+, D3 and the combat rules H2–H9 on a card play. */
  private playRules2(
    o: Extract<LegalOption, { kind: "playCard" }>,
    dp: DecisionPoint,
    view: PlayerView,
    me: SeatId,
  ): number {
    const w = this.w;
    const N = w.ruleNudge;
    const tags = new Set((o.effects ?? []).map((e) => e.tag));
    const act = view.action;
    let nudge = 0;
    // D3. A redirect picks the victim: the prey, never an oust that pays somebody else (p. 36).
    const target = o.params["target"];
    if (
      target !== undefined && act && act.kind === "bleed" && act.target === me && act.actingSeat !== me &&
      view.seats.some((s) => s.id === target)
    ) {
      nudge += this.redirectRule(view, me, target, act.bleed ?? 1);
    }
    // C3. No +bleed past the oust: the bleed already takes the target to 0.
    if (
      act && act.actingSeat === me && act.kind === "bleed" && act.target !== null && act.bleed !== undefined &&
      tags.size > 0 && [...tags].every((t) => t === "bleed") &&
      (o.effects ?? []).some((e) => e.tag === "bleed" && (e.amount ?? 1) > 0) &&
      act.bleed >= (seatOf(view, act.target)?.pool ?? Infinity)
    ) nudge -= N;
    if (desperate(view)) return nudge;
    // D1+. An "unlock to block" reaction (Second Tradition: Domain at superior; Forced Awakening is a wake
    // and rule 1 has it) only for a block that can happen — rule 1's test, with the card's +2 intercept.
    if (
      (o.combat ?? []).includes("unlockToBlock") && act && act.actingSeat !== me &&
      !this.blockFeasible(view, me, o.minion, 2)
    ) nudge -= N;
    // C6 for an action played from a card.
    if (dp.window === "turn.minion" && o.minion !== null && cardTypes(o.name).some((t) => t.includes("Action"))) {
      nudge += this.lastBlockerRule(view, me, o.minion);
    }
    // C7. Do not call a referendum the visible votes say you lose.
    if (dp.window === "turn.minion" && o.minion !== null && cardTypes(o.name).includes("Political Action")) {
      const mine = this.visibleVotes(view, me) + 1 + (view.edge === me ? 1 : 0);
      let others = view.edge && view.edge !== me ? 1 : 0;
      for (const s of view.seats) if (s.id !== me && !s.ousted) others += this.visibleVotes(view, s.id);
      if (others > mine + 1) nudge -= N;
    }
    if (dp.window.startsWith("combat.") && (o.combat?.length ?? 0) > 0) nudge += this.combatCardRule(o, dp, view);
    return nudge;
  }

  /** D3: where a redirected bleed should land. */
  private redirectRule(view: PlayerView, me: SeatId, target: SeatId, bleed: number): number {
    const N = this.w.ruleNudge;
    if (target === me) return -2 * N;
    const rel = relationTo(view, me, target);
    if (rel === "prey") return N;
    if (bleed >= (seatOf(view, target)?.pool ?? Infinity)) return -2 * N;
    if (rel === "predator") return -N;
    const prey = preyOf(view, me);
    return prey && standing(view, prey) <= -0.3 && standing(view, target) >= 0.5 ? N / 2 : -N / 2;
  }

  /** H2–H9: a combat card by what it does in the fight (`o.combat`) and the window it is offered in. */
  private combatCardRule(o: Extract<LegalOption, { kind: "playCard" }>, dp: DecisionPoint, view: PlayerView): number {
    const f = this.fight(view);
    if (!f) return 0;
    const N = this.w.ruleNudge;
    const roles = new Set(o.combat ?? []);
    const { mine, foe, myStr, close, canDrop, losing, foeStrike, c } = f;
    const myRanged = dp.options.some((x) => x.kind === "useManeuver" && x.rangedStrikeAvailable === true);
    switch (dp.window) {
      case "combat.beforeRange":
        // H2. A strength boost only where it changes the outcome; a steal only where there is blood to take
        // and room to keep it.
        if (roles.has("strength")) return canDrop || (losing && myStr + 2 < foe.blood) ? -N : 0;
        if (roles.has("steal")) return foe.blood === 0 ? -N : mine.blood >= mine.capacity ? -N / 2 : 0;
        return 0;
      case "combat.range":
        // H3. A manoeuvre only to reach the range that suits us: long with a ranged strike or when losing
        // up close, close otherwise.
        if (roles.has("maneuver") && !roles.has("strike") && !roles.has("combatEnds")) {
          const wantLong = myRanged || (losing && !canDrop);
          return (c.range === "long") === wantLong ? -N : 0;
        }
        return 0;
      case "combat.beforeStrikes":
        // H4. Grapple is for the stronger hand striker.
        if (roles.has("handStrikesOnly")) return !losing && (canDrop || myStr > f.foeStr) ? 0 : -N;
        return 0;
      case "combat.chooseStrike": {
        // H5. Read the first chooser; combat ends to save, not to win; damage cards past a threshold.
        if (f.side === "opposing" && foeStrike) {
          if (foeStrike.combatEnds) return -N;
          if (foeStrike.dodge && (roles.has("strike") || roles.has("steal") || roles.has("dodge"))) return -N;
        }
        if (roles.has("combatEnds") || roles.has("dodge")) return canDrop && !losing ? -N : losing ? N / 2 : 0;
        if (roles.has("steal") && foe.blood === 0) return -N;
        if (roles.has("strike")) {
          if (!close && !roles.has("steal")) return 0;
          const extra = (o.effects ?? []).find((e) => e.tag === "damage")?.amount ?? 1;
          if (roles.has("aggravated") && foe.kind === "vampire" && myStr + extra >= foe.blood) return N / 2;
          if (canDrop) return -N;
          return myStr + extra >= foe.blood ? N / 2 : 0;
        }
        return 0;
      }
      case "combat.grantAdditionalStrikes":
        // H6. An additional strike only if it lands and matters.
        if (roles.has("additionalStrike")) {
          if ((!close && !myRanged) || myStr === 0) return -N;
          if (foe.blood > 2 * myStr) return -N / 2;
        }
        return 0;
      case "combat.damageResolution": {
        // H7. Prevent only damage that matters: torpor, a dead ally, aggravated, or a vampire left too
        // empty to act. Otherwise mend with blood and keep the card.
        if (!roles.has("prevent")) return 0;
        const pend = (c.pendingDamage ?? []).filter((d) => d.minion === mine.id);
        if (pend.length === 0) return 0;
        const aggr = pend.filter((d) => d.aggravated).reduce((n, d) => n + d.amount, 0);
        const norm = pend.filter((d) => !d.aggravated).reduce((n, d) => n + d.amount, 0);
        if (mine.kind !== "vampire") return norm + aggr >= mine.blood ? 0 : -N;
        return aggr > 0 || norm >= mine.blood - 1 ? 0 : -N;
      }
      case "combat.press":
        // H8. A press card only to press a fight we win, or to end one we lose.
        if (roles.has("press")) return canDrop || losing ? 0 : -N;
        return 0;
      case "combat.endOfRound":
        // H9. Taste of Vitae: take the blood when the foe lost some and ours has room.
        if (roles.has("bloodGain")) {
          const lost = c.bloodLost?.[f.foeSide] ?? 0;
          return lost > 0 && mine.blood < mine.capacity ? N / 2 : -N;
        }
        return 0;
    }
    return 0;
  }

  /** May this seat block the action in flight with `minion`, and would its intercept reach (p. 26)? */
  private blockFeasible(view: PlayerView, me: SeatId, minion: string | null, bonus = 0): boolean {
    const act = view.action;
    if (!act || act.actingSeat === me || act.blockedBy !== null || minion === null) return false;
    const mayBlock = act.directed
      ? act.target === me || (act.targetSeats ?? []).includes(me)
      : preyOf(view, act.actingSeat) === me || predatorOf(view, act.actingSeat) === me;
    if (!mayBlock || (act.declinedBlocks ?? []).includes(me)) return false;
    return (act.intercept[minion] ?? 0) + bonus >= act.stealth;
  }

  /** §7 rule 8: a small bleed at us, judged by our deck type and the actor's shown combat. */
  private blockRule(view: PlayerView, me: SeatId, bleedAtMe: number, blocker: MinionState): number {
    const w = this.w;
    const act = view.action;
    const pool = seatOf(view, me)?.pool ?? 0;
    if (!act || bleedAtMe <= 0 || bleedAtMe > 2 || bleedAtMe >= pool) return 0;
    const type = deckType(seatOf(view, me)?.deckList?.library ?? []);
    let nudge = type === "racer" ? -w.ruleNudge : type === "fighter" || type === "wall" ? w.ruleNudge / 2 : 0;
    if (combatShown(view, act.actingSeat) >= 3 && blocker.kind === "vampire" && blocker.blood <= 3 && !handHasType(view, "Combat")) {
      nudge -= w.ruleNudge;
    }
    return nudge;
  }

  /** §7 rule 6: Blood Doll and Vessel move blood only for a reason. Null when the bearer is not found. */
  private bloodMoveRule(o: Extract<LegalOption, { kind: "useAbility" }>, view: PlayerView, me: SeatId): number | null {
    const w = this.w;
    const seat = seatOf(view, me);
    const bearer = seat?.minions.find((m) => m.attached.some((p) => p.card.id === o.source));
    if (!seat || !bearer) return null;
    const despair = desperate(view);
    if (o.params["dir"] === "toPool") {
      const threatened = despair || seat.pool <= w.poolFloor + 1;
      const rich = bearer.blood >= Math.max(4, (bearer.capacity ?? 0) - 1);
      const refill = seat.permanents.some((p) => /Hunting Ground/.test(p.card.name));
      const waiting = seat.uncontrolled.some((u) => u.card !== null && u.counters > 0);
      if (threatened) return 1;
      if (bearer.blood <= 2) return -w.ruleNudge;
      if ((rich && refill) || (waiting && bearer.blood >= 3)) return 1;
      return -(2 / 3) * w.ruleNudge;
    }
    return bearer.blood <= 1 && seat.pool >= w.poolFloor + 4 && !despair ? 1 : -w.ruleNudge;
  }

  /** §7 rule 5: burning another seat's vampire — prey or predator usually yes; a cross seat by standing. */
  private burnRule(view: PlayerView, me: SeatId, seat: SeatId, cap: number): number {
    const w = this.w;
    const rel = relationTo(view, me, seat);
    if (rel === "prey" || rel === "predator") return w.ruleNudge;
    if (rel !== "cross") return 0;
    const st = standing(view, seat);
    if (st >= 0.5) return w.ruleNudge;
    if (st <= -0.3) return -(w.voteBurnTheirMinion + cap * 0.5 + w.ruleNudge);
    return 0;
  }

  private effectValue(effects: PlayEffect[] | undefined): number {
    let total = 0;
    for (const e of effects ?? []) total += (this.w.effectValue[e.tag] ?? 0) * (e.amount ?? 1);
    return total;
  }

  /**
   * WHAT THE FIGHT A RUSH STARTS IS WORTH (docs/ai-rush-design.md §3), or null for a fight with one's own
   * minion.
   *
   * One round at close range, by the rulebook's arithmetic: normal damage beyond a vampire's blood leaves it
   * wounded and in torpor (p. 32 — STRICTLY beyond: mending with the last blood leaves it empty, not torpid);
   * any landed aggravated damage does, and aggravated beyond its blood burns it (p. 33); an ally burns at 0
   * life (p. 33). A press buys a second round of normal damage (p. 33).
   *
   * Read from the view only. My side: the actor's strength and blood, and what MY OWN hand lets this actor
   * bring, by fight role from the public card definitions. Their side: strength, blood, capacity and whose
   * minion it is. Their hand is never guessed — `rushLand` is the discount for what it might hold.
   */
  private rushValue(
    view: PlayerView,
    me: SeatId,
    actor: MinionState,
    target: { m: MinionState; seat: SeatId },
    bloodCost: number,
  ): number | null {
    const w = this.w;
    const rel = relationTo(view, me, target.seat);
    if (rel === "me") return null;
    const relation = rel === "prey" ? w.rushRelationPrey : rel === "predator" ? w.rushRelationPredator : w.rushRelationCross;
    let boost = false;
    let aggravated = false;
    let aggravatedLater = false;
    let secondBlow = false;
    let shield = false;
    for (const c of ownHand(view)) {
      if (!mayPlayByDiscipline(actor, c.name)) continue;
      // The opening round counts only what is usable in it: Walk of Flame is "not usable during the first
      // round" and torpors nobody before a press (§6.3).
      const now = cardCombatRoles(c.name, "firstRound");
      const ever = cardCombatRoles(c.name);
      // One strike a round, so one +1 however many such cards are held.
      if (now.has("strike") || now.has("strength")) boost = true;
      if (now.has("aggravated")) aggravated = true;
      if (ever.has("aggravated")) aggravatedLater = true;
      if (ever.has("press") || ever.has("additionalStrike")) secondBlow = true;
      if (now.has("prevent") || now.has("dodge")) shield = true;
    }
    const foe = target.m;
    const vampire = foe.kind === "vampire";
    const myHit = Math.max(0, power(actor) + (boost ? 1 : 0));
    const theirHit = Math.max(0, power(foe));
    const myBlood = actor.blood - bloodCost;
    const iGoDown = theirHit > 0 && (actor.kind === "vampire" ? theirHit > myBlood : theirHit >= myBlood);
    const downNow = myHit > 0 && (vampire ? aggravated || myHit > foe.blood : myHit >= foe.blood);
    const downLater =
      !downNow && secondBlow && !iGoDown && myHit > 0 &&
      (vampire ? aggravatedLater || 2 * myHit > foe.blood : 2 * myHit >= foe.blood);
    const burned = vampire && aggravated && myHit - 1 > foe.blood;
    const worth = (m: MinionState): number => w.rushTorpor + w.rushPerCapacity * Math.max(0, m.capacity);
    const gain = downNow
      ? w.rushLand * (worth(foe) + (burned ? w.rushBurn : 0)) * relation
      : downLater
        ? w.rushLand * w.rushLand * worth(foe) * relation
        // Nothing goes down: the blood it burns to mend, which is fuel rather than a minion.
        : w.rushLand * Math.min(myHit, foe.blood) * w.rushBloodDamage * relation;
    const lose = iGoDown
      ? w.rushLand * worth(actor)
      : w.rushLand * Math.min(theirHit, Math.max(0, myBlood)) * w.rushBloodDamage;
    return gain - (shield ? lose / 2 : lose);
  }
}

function windowIsOurAction(win: WindowId): boolean {
  return win === "action.announce" || win === "action.effects";
}

/** The controller of the card in play with this instance id, or null if it is not visible. */
function entryController(view: PlayerView, cardId: string): SeatId | null {
  for (const s of view.seats) {
    for (const p of s.permanents) if (p.card.id === cardId) return p.controller ?? s.id;
    for (const m of s.minions) for (const p of m.attached) if (p.card.id === cardId) return p.controller ?? s.id;
  }
  return null;
}
