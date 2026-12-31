/**
 * AI v2 — a SEARCH agent (docs/ai-v2-design.md).
 *
 * Where `HeuristicAgent` prices each option from a table, this one plays
 * the move and looks at what happens: clone, apply, evaluate the position,
 * keep the best. That is the one thing a per-option score structurally
 * cannot do (docs/richer-options-design.md §8) — a plan is about the
 * position a move leads to, not about the move's own label.
 *
 * THE HIDDEN-INFORMATION BOUNDARY IS THE WHOLE DESIGN, and it is the
 * owner's ruling of 2026-09-06: "The AI should work like a player and only
 * work off of the information a normal player would possibly know or can
 * see/read from the table."
 *
 * So this searches on `redactFor(state, seat)` — a real `GameState` with
 * every card this seat may not see already blanked. Three things make that
 * legitimate rather than a loophole:
 *
 *  1. it is **exactly the object multiplayer sends to a remote player**
 *     (`LocalTransport.stateFor`), so everything in it is readable by a
 *     person playing that seat from another machine;
 *  2. it is produced by `redactFor`, which is THE masking rule — there is
 *     no second set of rules here to get wrong;
 *  3. `tests/ai/information-boundary.test.ts` checks it, per card
 *     instance, over whole games.
 *
 * What it therefore CANNOT do, and does not pretend to: it cannot know
 * what an opponent holds, so it cannot search their replies. It looks one
 * ply — its own move — and evaluates. Deeper search needs determinization
 * (guessing the hidden cards), which is a separate piece of work and needs
 * deck knowledge this projection deliberately does not carry (§6).
 */

import { simCopy } from "./sim-copy.ts";
import type { Agent, PlayerView } from "../engine/agent.ts";
import { redactFor, viewFor, viewFromMasked } from "../engine/agent.ts";
import { VtesEngine } from "../engine/engine.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { GameState, SeatId } from "../engine/state.ts";
import { HeuristicAgent, type Weights } from "./heuristic.ts";
import { predatorOf, preyOf } from "./seats.ts";
import { sampleWorld } from "./value/belief.ts";
import type { ValueModel } from "./value/model.ts";

/** How a position is judged. Every term is something a player can see. */
export interface SearchWeights {
  /** Victory points, which are what the game is scored in (p. 43). */
  victoryPoints: number;
  /** Your own pool: it is your life, and the game is won by removing
   *  other people's (p. 4). */
  pool: number;
  /** Your PREY's pool, negatively — the pool you are trying to remove. */
  preyPool: number;
  /** Your predator's pool, negatively and much more weakly: they are a
   *  threat, but not yours to oust. */
  predatorPool: number;
  /** Capacity of your ready minions — the board you act with. */
  board: number;
  /**
   * A counter already moved onto an uncontrolled vampire.
   *
   * WITHOUT THIS THE SEARCH CANNOT INFLUENCE. A transfer moves 1 pool
   * (worth `pool`) onto a card that will not reach play for several more
   * turns, so a one-ply lookahead sees a pure loss and never does it — and
   * influence is 39.6% of every real choice. Pricing a committed counter
   * near `pool` makes a transfer roughly value-neutral in the moment,
   * which is what it actually is: the pool is not gone, it is spent
   * (p. 35–36, and it becomes the vampire's blood on taking control).
   */
  uncontrolled: number;
  /** Blood on your minions: fuel, worth much less than pool. */
  blood: number;
  /** Cards in hand. */
  hand: number;
  /** Being ousted. Dominates everything. */
  ousted: number;
  /**
   * How much of the final score is the LOOKAHEAD, against the tuned
   * policy's own opinion of the option.
   *
   * A blend rather than a replacement, and deliberately: the policy is
   * four rounds of measurement deep (docs/richer-options-design.md §5–§8),
   * and a one-ply search with a crude value function is not automatically
   * better than that. 1 is pure search, 0 is pure policy.
   */
  lookahead: number;
}

export const DEFAULT_SEARCH_WEIGHTS: SearchWeights = {
  victoryPoints: 100,
  pool: 3,
  preyPool: -2,
  predatorPool: -0.3,
  board: 1,
  uncontrolled: 3,
  blood: 0.3,
  hand: 0.5,
  ousted: -500,
  lookahead: 1,
};

export interface SearchOptions {
  registry: HandlerRegistry;
  seed?: number;
  weights?: Partial<SearchWeights>;
  /** Weights for the fallback policy, which also supplies the blended
   *  per-option opinion. */
  policyWeights?: Partial<Weights>;
  /** Options to look at, most promising first. A cap, because the cost is
   *  linear in it and one decision in this game can offer 2168 legal
   *  terms (Revolutionary Council). */
  maxOptions?: number;
  /**
   * A learned value model (openspec siec-wartosci, D8). When set, `evaluate()`
   * returns `VALUE_SCALE` times its expected final victory points for the seat,
   * read from the position AS THE SEAT SEES IT, instead of the `SearchWeights`
   * sum. The policy blend, the candidate order and the `lookahead: 0` control
   * are unchanged.
   */
  valueModel?: ValueModel;
  /**
   * Decision windows the search leaves to its policy (a diagnostic, docs/value-search-bot-design.md §4): when it
   * returns true the policy's choice is played as is, with no lookahead. Default: none.
   */
  policyWindow?: (dp: DecisionPoint) => boolean;
  /** Policy choices the search keeps as they are (a diagnostic, §4): when the policy's own choice satisfies it, it is played. */
  keepPolicyChoice?: (choice: LegalOption, dp: DecisionPoint) => boolean;
  /** Determinizations each candidate is valued over, averaged (§8). Default 1. */
  samples?: number;
  /** How the simulated table answers inside `settle` (§8): `pass` (default: everyone passes, votes modelled) or
   *  `model` (blocks and pass-less decisions such as strikes answered by the deciding seat's policy too). */
  replies?: "pass" | "model";
  /** Decisions where the search passes outright (a diagnostic, §6): when it returns true and pass is offered. */
  forcePass?: (dp: DecisionPoint, masked: GameState) => boolean;
  /**
   * The policy whose choice is the fallback and whose score is blended and orders candidates (§5): an
   * `IntentTactician` carries a round intent into the search. Default: Balanced with `policyWeights`. It is asked
   * with the masked state. Modelled opponents' votes never use it (they use a plain Balanced policy).
   */
  policy?: HeuristicAgent;
  /**
   * How far each candidate is played out before it is valued (the "slow teacher", docs/value-search-bot-design.md
   * §10). `action` (default): until the action in flight resolves (`settle`). `turn`: on to the end of the turn
   * in progress. `round`: on until this seat's next turn begins. Past `action` the game is played on a WORLD from
   * `belief.ts` (the other seats' hands and libraries guessed from what this seat may know); this seat's own
   * decisions are made by its policy and every other seat's by a plain Balanced policy reading that world.
   */
  horizon?: SearchHorizon;
  /** Engine decisions a `turn` or `round` playout may spend per candidate. Default `ROLLOUT_LIMIT`. */
  rolloutLimit?: number;
  /**
   * PASS MARGIN (docs/value-search-bot-design.md §11): when pass is offered, the search passes unless its best
   * candidate beats pass by more than this, in score units (`VALUE_SCALE` = one expected VP). A free card that
   * changes nothing on the board (a wake after the action resolved) values about the same as passing, and noise
   * then decided; Helium passed where gen-7 played 412 such cards in 7 games. Default 0: off, the plain argmax.
   */
  passMargin?: number;
  /**
   * OWN-TURN TREE (stage B, docs/deep-search-design.md §5): simulations per decision in this seat's own turn.
   * 0 (default): off. Each simulation opens one node; a budget up to the number of options is one-ply.
   */
  treeSims?: number;
  /** The tree's exploration bonus in score units (`VALUE_SCALE` = one VP), divided by 1 + visits. Default 30. */
  treeC?: number;
  /** The tree is run on this many worlds, `treeSims` each, and every root option's gain is averaged over them
   *  (docs/deep-search-design.md §6). 1 (default): the single determinized world. */
  treeWorlds?: number;
  /** The tree's worlds name the other seats' face-down cards from the belief (`sampleWorld`), so the table can
   *  answer with cards in the simulation; off, only this seat's own library is shuffled and other hands stay
   *  masked. */
  treeBelief?: boolean;
  /** In `settle`, this seat casts its own votes with its policy, as the modelled table does (owner review,
   *  2026-12-28: the searching seat abstained in its own referendums, so a political action always failed). */
  ownVotes?: boolean;
  /** A live seat is never valued below the victory points it has banked: VP never decrease (2026-12-28). */
  vpFloor?: boolean;
  /** The candidate cap keeps the best option of every card and built-in action before filling up by policy
   *  score, so a card the policy rates low is still simulated (2026-12-28). */
  coverCards?: boolean;
}

/** A node of the own-turn tree: a decision of the searching seat, or a leaf (`dp` null). */
interface TreeNode {
  state: GameState;
  dp: DecisionPoint | null;
  /** Score units: the network's value here, then the best child's. */
  value: number;
  done: boolean;
  visits: number;
  kids: Array<{ id: string; node: TreeNode }>;
  /** Option ids in policy order; `opened` of them have children. */
  order: string[];
  opened: number;
}

/** How far a candidate is played out before it is valued (see `SearchOptions.horizon`). */
export type SearchHorizon = "action" | "turn" | "round";
/** Default engine decisions per `turn`/`round` playout. */
export const ROLLOUT_LIMIT = 800;

/** Search values are on the heuristic's scale: one expected VP is worth this much. */
export const VALUE_SCALE = 100;

export class SearchAgent implements Agent {
  private readonly policy: HeuristicAgent;
  /** Scores a MODELLED OPPONENT's vote: plain Balanced, never our own intent (§5). */
  private readonly opponentPolicy: HeuristicAgent;
  private readonly w: SearchWeights;
  private readonly registry: HandlerRegistry;
  private readonly maxOptions: number;
  private readonly valueModel: ValueModel | undefined;
  private readonly policyWindow: ((dp: DecisionPoint) => boolean) | undefined;
  private readonly keepPolicyChoice: ((choice: LegalOption, dp: DecisionPoint) => boolean) | undefined;
  private readonly forcePass: ((dp: DecisionPoint, masked: GameState) => boolean) | undefined;
  private readonly samples: number;
  private readonly replies: "pass" | "model";
  private readonly horizon: SearchHorizon;
  private readonly rolloutLimit: number;
  private readonly passMargin: number;
  /** Stage B: simulations per own-turn decision (0 = off, one-ply everywhere) and the exploration bonus (score units). */
  private readonly treeSims: number;
  private readonly treeC: number;
  private readonly treeWorlds: number;
  private readonly treeBelief: boolean;
  private readonly ownVotes: boolean;
  private readonly vpFloor: boolean;
  private readonly coverCards: boolean;
  /** Tree simulations run (each opens one node). */
  public treeSimulations = 0;
  /** Decisions where the pass margin turned the search's choice into a pass. */
  public passMarginTaken = 0;
  /** Engine decisions played past `settle` by `turn`/`round` playouts, and playouts that hit `rolloutLimit`. */
  public rolloutDecisions = 0;
  public rolloutsCut = 0;
  /** Counted, not logged: a simulation that throws is a fact about the
   *  engine worth reporting, and silently falling back would hide it. */
  public simulationFailures = 0;
  public simulationsRun = 0;
  /**
   * Votes the OPPONENT MODEL cast inside a simulation.
   *
   * Public for the same reason the two counters above are: a model that
   * never ran would look exactly like one that ran and changed nothing,
   * and the difference is the whole feature. A test that asserts the
   * agent's final CHOICE cannot tell them apart — the policy votes
   * correctly on its own since item 3, so the argmax agrees either way.
   */
  public modelledVotes = 0;
  /** Blocks the simulated table declared under `replies: "model"` (§8). */
  public modelledBlocks = 0;
  private rng: number;

  constructor(opts: SearchOptions) {
    this.registry = opts.registry;
    this.w = { ...DEFAULT_SEARCH_WEIGHTS, ...opts.weights };
    this.maxOptions = opts.maxOptions ?? 24;
    this.valueModel = opts.valueModel;
    this.policyWindow = opts.policyWindow;
    this.keepPolicyChoice = opts.keepPolicyChoice;
    this.forcePass = opts.forcePass;
    this.samples = Math.max(1, Math.floor(opts.samples ?? 1));
    this.replies = opts.replies ?? "pass";
    this.horizon = opts.horizon ?? "action";
    this.rolloutLimit = Math.max(1, Math.floor(opts.rolloutLimit ?? ROLLOUT_LIMIT));
    this.passMargin = Math.max(0, opts.passMargin ?? 0);
    this.treeSims = Math.max(0, Math.floor(opts.treeSims ?? 0));
    this.treeC = opts.treeC ?? 30;
    this.treeWorlds = Math.max(1, Math.floor(opts.treeWorlds ?? 1));
    this.treeBelief = opts.treeBelief ?? false;
    this.ownVotes = opts.ownVotes ?? false;
    this.vpFloor = opts.vpFloor ?? false;
    this.coverCards = opts.coverCards ?? false;
    this.rng = (opts.seed ?? 1) >>> 0;
    const balanced = new HeuristicAgent({
      seed: opts.seed ?? 1,
      ...(opts.policyWeights ? { weights: opts.policyWeights } : {}),
    });
    this.policy = opts.policy ?? balanced;
    this.opponentPolicy = opts.policy ? new HeuristicAgent({ seed: opts.seed ?? 1 }) : balanced;
  }

  decide(
    dp: DecisionPoint,
    options: LegalOption[],
    view: PlayerView,
    masked?: GameState,
  ): string {
    // Through the Agent interface: an intent policy reads the masked state, while Balanced's own signature takes
    // only the view (the hidden-information boundary, tests/ai/heuristic.test.ts).
    const fallback = (this.policy as Agent).decide(dp, options, view, masked);
    // No state to search, nothing to choose between, or a window left to the policy.
    if (!masked || options.length < 2 || this.policyWindow?.(dp)) return fallback;
    if (this.forcePass?.(dp, masked)) {
      const pass = options.find((o) => o.kind === "pass");
      if (pass) return pass.id;
    }
    if (this.keepPolicyChoice) {
      const chosen = options.find((o) => o.id === fallback);
      if (chosen && this.keepPolicyChoice(chosen, dp)) return fallback;
    }

    // The policy's opinion does two jobs: it is half the score, and it
    // ORDERS the candidates so a cap keeps the ones worth looking at.
    const scored = options
      .map((o) => ({ o, policy: this.policy.score(o, dp, view) }))
      .sort((a, b) => b.policy - a.policy);
    const shortlist = this.coverCards ? coverShortlist(scored, this.maxOptions) : scored.slice(0, this.maxOptions);

    // Stage B (docs/deep-search-design.md §5): in this seat's own turn, a tree over its own decisions to the end
    // of the turn. Anywhere else, or when the tree cannot run, the one-ply search below.
    if (this.treeSims > 0 && this.horizon === "action" && this.samples === 1 && turnOf(masked)?.seat === dp.seat) {
      const picked = this.treeDecide(dp, masked, shortlist, fallback);
      if (picked !== null) return picked;
    }

    // ONCE per decision, not once per option: every candidate must be
    // judged against the same deck, or the comparison measures the
    // shuffle instead of the move.
    // With `samples` > 1 (§8), K decks, the same K for every candidate, and the gains averaged.
    // A deeper horizon plays other seats' turns, so their face-down cards are guessed too (belief.ts).
    const worlds = Array.from({ length: this.samples }, () =>
      this.horizon === "action" ? this.determinize(masked, dp.seat) : sampleWorld(masked, dp.seat, Math.floor(this.random() * 0x7fffffff)).state,
    );
    const befores = worlds.map((world) => this.evaluate(world, dp.seat));
    /** Policy opinion plus the lookahead. A move that could not be
     *  simulated keeps its policy score and loses the lookahead term
     *  rather than being dropped: an option that cannot be searched is
     *  not an illegal one. */
    const total = (o: LegalOption, policy: number): number => {
      let sum = 0;
      let n = 0;
      for (let k = 0; k < worlds.length; k++) {
        const gain = this.simulate(worlds[k]!, dp, o);
        if (gain === null) continue;
        sum += gain - befores[k]!;
        n++;
      }
      return policy + (n === 0 ? 0 : this.w.lookahead * (sum / n));
    };

    // SEEDED WITH THE POLICY'S OWN CHOICE, so the search must strictly
    // BEAT it to override it. Without this the two agents disagree on
    // every tie — the policy breaks ties on its seeded stream, this one
    // would break them by candidate order — and then `lookahead: 0` is
    // not the policy, which is the control every measurement here rests
    // on. Its own test caught exactly that.
    const totals = new Map<string, number>();
    let bestId = fallback;
    const seed = shortlist.find((x) => x.o.id === fallback);
    let best = seed ? total(seed.o, seed.policy) : -Infinity;
    if (seed) totals.set(seed.o.id, best);
    for (const { o, policy } of shortlist) {
      if (o.id === fallback) continue;
      const t = total(o, policy);
      totals.set(o.id, t);
      if (t > best) {
        best = t;
        bestId = o.id;
      }
    }
    if (this.passMargin > 0) {
      const pass = options.find((o) => o.kind === "pass");
      if (pass && pass.id !== bestId) {
        const passTotal = totals.get(pass.id) ?? total(pass, this.policy.score(pass, dp, view));
        if (best - passTotal <= this.passMargin) {
          this.passMarginTaken++;
          return pass.id;
        }
      }
    }
    return bestId;
  }

  /**
   * Fill in this seat's OWN library with the cards it knows are in there.
   *
   * Owner ruling, 2026-09-06: "The AI should know what cards they have in
   * their deck." A player built their deck, so a simulated draw should
   * produce a card they might actually draw — not the blank the masking
   * leaves behind, which makes every simulated replacement draw worthless.
   *
   * It is a DETERMINIZATION, not knowledge: the library's ORDER is still
   * hidden (p. 14), so this assigns the remaining cards in a seeded
   * arbitrary order and any one simulation sees one plausible deck rather
   * than the real one. The remainder is the deck minus everything the
   * owner can see has left it — hand, ash heap, and cards in play.
   *
   * Nobody else's library is touched. Deck lists are private in VTES, so
   * an opponent's deck is exactly the thing this agent may not guess from
   * (docs/ai-v2-design.md §6).
   */
  /** PUBLIC so its effect can be asserted directly: a determinization
   *  that silently did nothing would look exactly like one that did
   *  nothing useful. */
  determinize(masked: GameState, seat: SeatId): GameState {
    const s = masked.seats.find((x) => x.id === seat);
    // ALWAYS a fresh world, never `masked` itself: a `redactFor` result is a
    // shallow projection that shares `frames` and nested objects with the
    // live game, so an engine run on it moves the real game on. A seat with
    // no deck list (a snapshot deck) used to get `masked` back, and the
    // planner advanced live self-play games by whole turns
    // (openspec siec-wartosci-v2, V0).
    if (!s?.deckList) return simCopy(masked);
    const left = new Map<string, number>();
    for (const name of s.deckList.library) left.set(name, (left.get(name) ?? 0) + 1);
    const spend = (name: string): void => {
      const n = left.get(name);
      if (n === undefined) return;
      if (n <= 1) left.delete(name);
      else left.set(name, n - 1);
    };
    for (const c of s.hand) spend(c.name);
    for (const c of s.ashHeap ?? []) spend(c.name);
    for (const p of s.permanents) spend(p.card.name);
    for (const m of s.minions) for (const p of m.attached) spend(p.card.name);

    const pool: string[] = [];
    for (const [name, n] of left) for (let i = 0; i < n; i++) pool.push(name);
    // Seeded, so a decision is reproducible: architecture principle 2
    // applies to the agent's own dice as much as to the engine's.
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const out = simCopy(masked);
    const mine = out.seats.find((x) => x.id === seat);
    if (!mine) return out;
    mine.library = mine.library.map((c, i) => ({ ...c, name: pool[i] ?? c.name }));
    return out;
  }

  /** The agent's own seeded stream — never `Math.random`, which would
   *  make a replay a lie (principle 2). */
  private random(): number {
    this.rng = (this.rng * 1664525 + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }

  /** Apply one option to a private clone and value the result. `null` if
   *  the simulation could not be run. */
  /**
   * THE OWN-TURN TREE (stage B, docs/deep-search-design.md §5).
   *
   * One-ply values a move where its action resolves, so a turn's PLAN — a cheap action that sets up a better
   * one, a card held for the second action — is invisible to it. This searches the seat's own decisions to the
   * END OF ITS TURN on one world (its own library determinized, as one-ply does):
   *
   *  - a node is a decision of this seat with two or more options; between nodes the table plays on as it does
   *    inside one-ply's `settle` (other seats answered by `settleChoice`, single-option decisions taken);
   *  - a leaf is the end of the turn (or of the game), or a node not yet expanded, valued by the network;
   *  - the world is deterministic (the engine's dice live in the state, the table's replies are policies), so a
   *    node's value is the BEST of its children (max backup), and a subtree with nothing left to open is done;
   *  - every root option is tried once first, in the policy's order — with a budget no larger than the root's
   *    options this IS one-ply, the control. Then each simulation walks down to the most promising open node
   *    (value plus an exploration bonus `treeC / (1 + visits)`) and opens its next option in policy order.
   *
   * The choice is made as one-ply makes it: policy score plus the subtree's value, the policy's own choice
   * kept unless another strictly beats it. Returns null when the world is not offering this decision.
   */
  private treeDecide(dp: DecisionPoint, masked: GameState, scored: Array<{ o: LegalOption; policy: number }>, fallback: string): string | null {
    const policyOf = new Map(scored.map((x) => [x.o.id, x.policy]));
    // Each world gives every root option it opened a GAIN over that world's root; the gains are averaged over the
    // worlds that opened the option (docs/deep-search-design.md §6). One world: exactly the earlier single tree.
    const gains = new Map<string, { sum: number; n: number }>();
    for (let k = 0; k < this.treeWorlds; k++) {
      const world = this.treeBelief
        ? sampleWorld(masked, dp.seat, Math.floor(this.random() * 0x7fffffff)).state
        : this.determinize(masked, dp.seat);
      const root = this.treeOnWorld(dp, world, scored, policyOf);
      if (!root) {
        if (k === 0) return null;
        continue;
      }
      for (const kid of root.kids) {
        const g = gains.get(kid.id) ?? { sum: 0, n: 0 };
        g.sum += kid.node.value - root.value;
        g.n++;
        gains.set(kid.id, g);
      }
    }
    // One-ply's rule: the policy's choice stands unless another option strictly beats it.
    const total = (id: string): number => {
      const g = gains.get(id)!;
      return (policyOf.get(id) ?? 0) + this.w.lookahead * (g.sum / g.n);
    };
    if (gains.size === 0) return null;
    let bestId = fallback;
    let best = gains.has(fallback) ? total(fallback) : -Infinity;
    for (const id of gains.keys()) {
      if (id === fallback) continue;
      const t = total(id);
      if (t > best) {
        best = t;
        bestId = id;
      }
    }
    return bestId;
  }

  /** The own-turn tree on one world; null when that world is not offering this decision. */
  private treeOnWorld(dp: DecisionPoint, world: GameState, scored: Array<{ o: LegalOption; policy: number }>, policyOf: Map<string, number>): TreeNode | null {
    const me = dp.seat;
    const first = new VtesEngine(simCopy(world), this.registry);
    const seen = first.decision();
    if (!seen || seen.seq !== dp.seq) return null;
    const start = turnOf(first.state);
    if (!start) return null;
    const root: TreeNode = { state: first.state, dp: seen, value: this.evaluate(first.state, me), done: false, visits: 0, kids: [], order: scored.map((x) => x.o.id).filter((id) => seen.options.some((o) => o.id === id)), opened: 0 };
    for (let sim = 0; sim < this.treeSims && !root.done; sim++) {
      this.treeSimulations++;
      // Walk down: open the next option of the first node that still has one unopened and is worth it.
      const path: TreeNode[] = [root];
      let node = root;
      for (;;) {
        node.visits++;
        if (node.opened < node.order.length) {
          // At the root every option is opened before any is deepened (the one-ply control).
          if (node === root || node.kids.every((k) => k.node.done) || this.openBeats(node)) break;
        }
        const next = this.bestOpenKid(node, node === root ? policyOf : null);
        if (!next) break;
        node = next;
        path.push(node);
      }
      if (node.opened < node.order.length) {
        const id = node.order[node.opened++]!;
        const child = this.expandTree(node, id, me, start);
        node.kids.push({ id, node: child });
      }
      // Back up: a node is worth its best child; it is done when every option is opened and every child is done.
      for (let i = path.length - 1; i >= 0; i--) {
        const n = path[i]!;
        if (n.kids.length > 0) n.value = Math.max(...n.kids.map((k) => k.node.value));
        n.done = n.opened >= n.order.length && n.kids.every((k) => k.node.done);
      }
    }
    return root;
  }

  /**
   * Below the root: open a new option here when the node has fewer children than the square root of its visits
   * (progressive widening). The first rule compared the node's value with its best child's, but a node's value IS
   * its best child's under max backup, so it reduced to "visits of the best child >= number of children" and a
   * node needed O(m^2) visits to open m options (2026-12-28 review).
   */
  private openBeats(node: TreeNode): boolean {
    if (node.kids.every((k) => k.node.done)) return true;
    return node.kids.length < Math.ceil(Math.sqrt(node.visits));
  }

  /** The child to walk into: the best value plus exploration bonus among children not done (root: plus the policy score). */
  private bestOpenKid(node: TreeNode, policyOf: Map<string, number> | null): TreeNode | null {
    let best: TreeNode | null = null;
    let bestScore = -Infinity;
    for (const k of node.kids) {
      if (k.node.done) continue;
      const sc = k.node.value + (policyOf ? (policyOf.get(k.id) ?? 0) / Math.max(1e-9, this.w.lookahead) : 0) + this.treeC / (1 + k.node.visits);
      if (sc > bestScore) {
        bestScore = sc;
        best = k.node;
      }
    }
    return best;
  }

  /** Play option `id` at `parent` on a copy and run the table on to this seat's next real decision or the end of the turn. */
  private expandTree(parent: TreeNode, id: string, me: SeatId, start: { seat: SeatId; turn: number }): TreeNode {
    const leaf = (state: GameState, value: number): TreeNode => ({ state, dp: null, value, done: true, visits: 1, kids: [], order: [], opened: 0 });
    try {
      const sim = new VtesEngine(simCopy(parent.state), this.registry);
      sim.chooseKnown(parent.dp!, id);
      for (let i = 0; i < 400; i++) {
        const dp = sim.decision();
        if (!dp) return leaf(sim.state, this.evaluate(sim.state, me));
        const now = turnOf(sim.state);
        if (!now || now.seat !== start.seat || now.turn !== start.turn) return leaf(sim.state, this.evaluate(sim.state, me));
        // A node only where nothing is in flight: valuing a half-resolved action (minion locked, cost paid,
        // nothing gained yet) priced every action with a follow-up below ending the phase (2026-12-28 review).
        // Inside an action this seat answers as one-ply's `settle` does; the live game asks it again there.
        if (dp.seat === me && dp.options.length >= 2 && !inFlight(sim.state)) {
          const m = redactFor(sim.state, me);
          const view = viewFromMasked(sim.state, m, me);
          const order0 = dp.options
            .map((o) => ({ o, id: o.id, p: this.policy.score(o, dp, view) }))
            .sort((a, b) => b.p - a.p);
          const kept = this.coverCards ? coverShortlist(order0.map((x) => ({ o: x.o, policy: x.p })), this.maxOptions).map((x) => x.o.id) : order0.slice(0, this.maxOptions).map((x) => x.id);
          return { state: sim.state, dp, value: this.evaluate(sim.state, me), done: false, visits: 1, kids: [], order: kept, opened: 0 };
        }
        let choice: string | null = dp.options.length === 1 ? dp.options[0]!.id : this.settleChoice(sim, dp, me);
        if (choice === null) choice = ((dp.seat === me ? this.policy : this.opponentPolicy) as Agent).decide(dp, dp.options, viewFor(sim.state, dp.seat));
        sim.choose(dp.options.some((o) => o.id === choice) ? choice : dp.options[0]!.id);
      }
      return leaf(sim.state, this.evaluate(sim.state, me));
    } catch {
      this.simulationFailures++;
      return leaf(parent.state, -Infinity);
    }
  }

  /** Each world's own decision, enumerated once (a world is never changed after it is made). */
  private readonly worldDecisions = new WeakMap<GameState, { dp: DecisionPoint | null; start: ReturnType<typeof turnOf> }>();

  private simulate(masked: GameState, dp: DecisionPoint, o: LegalOption): number | null {
    this.simulationsRun++;
    try {
      // The world's decision is enumerated ONCE and shared by every candidate
      // played on it (each on its own identical copy): enumerating it again
      // per candidate was a fifth of a decision (docs/deep-search-design.md §3).
      let known = this.worldDecisions.get(masked);
      if (known === undefined) {
        const first = new VtesEngine(simCopy(masked), this.registry);
        // The turn read AFTER the decision settled the state, as before.
        known = { dp: first.decision(), start: turnOf(first.state) };
        this.worldDecisions.set(masked, known);
      }
      const seen = known.dp;
      // The masked state must be offering the same decision, or we would
      // be searching a different game than the one being played.
      if (!seen || seen.seq !== dp.seq || !seen.options.some((x) => x.id === o.id)) return null;
      const sim = new VtesEngine(simCopy(masked), this.registry);
      const start = known.start;
      sim.chooseKnown(seen, o.id);
      this.settle(sim, dp.seat);
      if (this.horizon !== "action") this.playOut(sim, dp.seat, start);
      return this.evaluate(sim.state, dp.seat);
    } catch {
      this.simulationFailures++;
      return null;
    }
  }

  /**
   * Run the simulated game on until the action in flight has RESOLVED,
   * with every seat passing.
   *
   * WITHOUT THIS THE SEARCH SEES COSTS AND NOT BENEFITS, which is not a
   * tuning problem but the shape of the game: almost nothing in VTES pays
   * off at the moment it is chosen. Announcing a bleed transfers no pool
   * and locks the actor; playing a master spends the pool immediately and
   * returns its value over the next several turns. Evaluated one step
   * after the choice, every constructive move looks like a loss and
   * passing looks free.
   *
   * "Everyone passes" is a stated approximation, not a model of the
   * opponents: it is the branch where nobody reacts. It is also the only
   * branch this agent may legitimately explore, since it cannot see their
   * hands and so cannot know what they would answer with (§6).
   *
   * **WITH ONE EXCEPTION, and it is the one place in VTES where it is
   * legitimate: POLLING** (owner ruling, 2026-09-19;
   * docs/ai-vote-search-horizon-design.md §4). See `settleChoice`.
   */
  private settle(sim: VtesEngine, me: SeatId, limit = 60): void {
    for (let i = 0; i < limit; i++) {
      const dp = sim.decision();
      if (!dp) return;
      // Stop as soon as nothing is in flight: the action has resolved and
      // anything further is the next decision, not this one's consequence.
      //
      // A REFERENDUM COUNTS AS IN FLIGHT, and it did not before — which
      // is why a cast vote used to be evaluated at the cast rather than
      // at the tally, leaving both directions identical and the whole
      // lookahead contributing nothing to a vote (§1). It is the same
      // argument as the rest of this comment: almost nothing in VTES pays
      // off at the moment it is chosen.
      if (!inFlight(sim.state)) return;
      const choice = this.settleChoice(sim, dp, me);
      if (choice === null) return;
      sim.choose(choice);
    }
  }

  /**
   * The slow teacher's playout (docs/value-search-bot-design.md §10): after `settle`, play the simulated game on
   * to the end of the turn that was in progress (`turn`) or until this seat's next turn begins (`round`).
   *
   * Every seat plays: this seat by its own policy, from its own redacted view; every other seat by a plain
   * Balanced policy reading the WORLD, whose face-down cards `belief.ts` guessed. That is a model of the table,
   * not a look at it: the world was built from `masked`, so nothing in it is more than this seat may know or
   * guess. Stops at the end of the game or after `rolloutLimit` decisions (counted in `rolloutsCut`).
   */
  private playOut(sim: VtesEngine, me: SeatId, start: { seat: SeatId; turn: number } | null): void {
    const startTurn = start?.turn ?? 0;
    for (let i = 0; i < this.rolloutLimit; i++) {
      const dp = sim.decision();
      if (!dp) return;
      const now = turnOf(sim.state);
      if (now && now.turn > startTurn && (this.horizon === "turn" || now.seat === me)) return;
      let id: string;
      if (dp.options.length === 1) id = dp.options[0]!.id;
      else if (dp.seat === me) {
        const m = redactFor(sim.state, me);
        id = (this.policy as Agent).decide(dp, dp.options, viewFromMasked(sim.state, m, me), m);
      } else id = (this.opponentPolicy as Agent).decide(dp, dp.options, viewFor(sim.state, dp.seat));
      sim.choose(dp.options.some((o) => o.id === id) ? id : dp.options[0]!.id);
      this.rolloutDecisions++;
    }
    this.rolloutsCut++;
  }

  /**
   * What the simulated table does at one decision: pass, except at
   * another seat's POLLING decision, where it votes.
   *
   * THIS IS THE PROJECT'S FIRST OPPONENT MODEL, and it is narrow on
   * purpose. `ai-v2-design.md` §6 called modelling a reply unsolved
   * because a reply normally depends on a hidden hand. **Polling is the
   * exception**: a vote is decided from the referendum's declared terms,
   * the seating, and pool totals — all of it face up — so computing what
   * another seat would do is a model of a rational player rather than a
   * peek at their cards.
   *
   * Three properties keep it honest:
   *
   *  - it runs the SAME policy formula the seat itself would use, from
   *    `viewFor(sim.state, thatSeat)` — one formula, one place;
   *  - the state it reads is **already redacted for the SEARCHER**, so a
   *    modelled opponent is given no more than the searcher can see and
   *    usually less (their own hand is blanked to them). The model can
   *    only ever be more ignorant than the real player, never better
   *    informed, which is the safe direction;
   *  - it models only VOTES. The modelled seat never plays a card, so
   *    nothing here can invent a reaction out of a hand nobody can see.
   *
   * Known false-positive mode, stated rather than hidden: a vote-granting
   * card played later from a hand nobody can see can change an outcome
   * this model called. That is the same limit `castVote.decided` carries
   * (docs/ai-vote-economy-design.md §4), and the same reason this drives
   * an evaluation rather than a rule.
   */
  private settleChoice(sim: VtesEngine, dp: DecisionPoint, me: SeatId): string | null {
    const pass = dp.options.find((o) => o.kind === "pass");
    if (this.replies === "model") {
      // §8: a block is decided from face-up facts (the blocker's seat, its unlocked minions, their intercept),
      // like a vote, so another seat's block is answered by its policy, seeded with passing.
      const blocks = dp.options.filter((o) => o.kind === "declareBlock");
      if (dp.seat !== me && blocks.length > 0) {
        const view = viewFor(sim.state, dp.seat);
        let bestId: string | null = pass?.id ?? null;
        let best = pass ? this.opponentPolicy.score(pass, dp, view) : -Infinity;
        for (const o of blocks) {
          const s = this.opponentPolicy.score(o, dp, view);
          if (s > best) {
            best = s;
            bestId = o.id;
          }
        }
        if (bestId !== null) {
          if (bestId !== pass?.id) this.modelledBlocks++;
          return bestId;
        }
      }
      // A decision with no pass (a strike) is answered rather than ending the simulation mid-combat.
      if (!pass && dp.options.length > 0) {
        const agent: Agent = dp.seat === me ? this.policy : this.opponentPolicy;
        return agent.decide(dp, dp.options, viewFor(sim.state, dp.seat));
      }
    }
    if ((dp.seat !== me || this.ownVotes) && dp.window === "referendum.polling") {
      const votes = dp.options.filter((o) => o.kind === "castVote");
      if (votes.length > 0) {
        const view = viewFor(sim.state, dp.seat);
        // This seat votes with its own policy (`ownVotes`), every other seat with the plain Balanced one.
        const voter = dp.seat === me ? this.policy : this.opponentPolicy;
        // Seeded with PASSING, so a vote has to beat declining to be
        // cast — the same shape as the search's own fallback seeding.
        let bestId: string | null = pass?.id ?? null;
        let best = pass ? voter.score(pass, dp, view) : -Infinity;
        for (const o of votes) {
          const s = voter.score(o, dp, view);
          if (s > best) {
            best = s;
            bestId = o.id;
          }
        }
        if (bestId !== null) {
          if (bestId !== pass?.id) this.modelledVotes++;
          return bestId;
        }
      }
    }
    return pass?.id ?? null;
  }

  /** What this position is worth to `me`. */
  private evaluate(state: GameState, me: SeatId): number {
    // The learned value: of the position as `me` sees it (re-masked, so nothing a
    // simulation filled in for another seat can reach the model), on the policy's scale.
    if (this.valueModel) {
      const vp = this.valueModel.evaluate(redactFor(state, me), me).vp;
      if (!this.vpFloor) return VALUE_SCALE * vp;
      const seat = state.seats.find((s) => s.id === me);
      return VALUE_SCALE * (seat && !seat.ousted ? Math.max(vp, seat.victoryPoints) : vp);
    }
    const w = this.w;
    const mine = state.seats.find((s) => s.id === me);
    if (!mine) return w.ousted;
    let v = mine.victoryPoints * w.victoryPoints + mine.pool * w.pool + mine.hand.length * w.hand;
    if (mine.ousted) v += w.ousted;
    for (const m of mine.minions) {
      if (m.inTorpor) continue;
      v += m.capacity * w.board + m.blood * w.blood;
    }
    for (const u of mine.uncontrolled) v += u.counters * w.uncontrolled;
    // The SAME ring walk the policy uses (src/ai/seats.ts). These were
    // two implementations of one question until 2026-09-18.
    const prey = preyOf(state, me);
    const predator = predatorOf(state, me);
    if (prey && prey !== me) {
      v += (state.seats.find((s) => s.id === prey)?.pool ?? 0) * w.preyPool;
    }
    if (predator && predator !== me && predator !== prey) {
      v += (state.seats.find((s) => s.id === predator)?.pool ?? 0) * w.predatorPool;
    }
    return v;
  }
}

/** The turn in progress: its seat and number (the outermost turn frame), or null between turns. */
function turnOf(state: GameState): { seat: SeatId; turn: number } | null {
  for (const f of state.frames) if (f.kind === "turn") return { seat: f.seat, turn: f.turnNumber };
  return null;
}

/**
 * The candidate cap with COVERAGE (`coverCards`): first the best-scored option of every card (play, ability,
 * entry action, by card name) and of every built-in action kind, in policy order, then the rest by policy score.
 * `scored` must be sorted best first; the result is too. Under the cap this is the plain slice.
 */
export function coverShortlist<T extends { o: LegalOption; policy: number }>(scored: T[], max: number): T[] {
  if (scored.length <= max) return scored;
  const familyOf = (o: LegalOption): string => {
    const named = (o as { name?: string }).name;
    if (o.kind === "playCard" && named) return `play:${named}`;
    if (o.kind === "useAbility" || o.kind === "useEntryAction") return `${o.kind}:${o.id.split(":")[1] ?? o.id}`;
    if (o.kind === "takeAction") return `act:${(o as { action?: string }).action ?? o.id.split(":")[0]}`;
    return o.kind;
  };
  const keep = new Set<T>();
  const seen = new Set<string>();
  for (const x of scored) {
    if (keep.size >= max) break;
    const f = familyOf(x.o);
    if (seen.has(f)) continue;
    seen.add(f);
    keep.add(x);
  }
  for (const x of scored) {
    if (keep.size >= max) break;
    keep.add(x);
  }
  return scored.filter((x) => keep.has(x));
}

/** An action, combat, card play or referendum is still resolving: its consequence has not happened yet. A
 *  referendum counts, so a vote is valued at the tally, not at the cast (docs/ai-vote-search-horizon-design.md). */
function inFlight(state: GameState): boolean {
  return state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay" || f.kind === "referendum");
}
