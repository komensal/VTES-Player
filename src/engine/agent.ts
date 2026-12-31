/**
 * The Agent interface (architecture principle 5): humans and AI implement
 * the same contract. `view` is a masked projection of the state — the
 * hidden-information boundary. Other players' hands and everyone's
 * libraries (including your own — the deck is face down) are counts only.
 */

import type { DecisionPoint, LegalOption } from "./options.ts";
import type { ActionKind, CardInstance, CardInstanceId, CombatStep, GameState, MinionId, MinionState, PermanentInPlay, Range, SeatId, Strike } from "./state.ts";
import { combatStrikeStrength, currentBleed, currentIntercept, currentStealth, openHandsFor } from "./derived.ts";
import { currentAction, resolvePerSeat } from "./state.ts";

/** One announced strike, as the table sees it (docs/value-search-bot-design.md §9). */
export interface StrikeView {
  combatEnds: boolean;
  dodge: boolean;
  damage: number;
  ranged: boolean;
  aggravated: boolean;
  stealBlood: number;
  declined: boolean;
}

export interface PlayerView {
  you: SeatId;
  edge: SeatId | null;
  seats: Array<{
    id: SeatId;
    pool: number;
    ousted: boolean;
    victoryPoints: number;
    /** Ready and torpor minions — face up, so public (p. 14, p. 36). */
    minions: MinionState[];
    /** Cards in play are face up and public: locations, equipment on other
     *  minions, and anything else a Methuselah controls. */
    permanents: PermanentInPlay[];
    /**
     * Your own hand is visible; another seat's is a count — plus any
     * cards you have been SHOWN and therefore still know.
     *
     * `known` is the memory half of the hidden-information boundary, and
     * it is normally empty: only a card that reveals a hand puts anything
     * in it (Revelations). It is a SUBSET of `count`, never the whole
     * hand — the owner may have drawn since you looked
     * (docs/knowledge-design.md).
     */
    hand: CardInstance[] | { count: number; known: CardInstance[] };
    /** The uncontrolled region is dealt FACE DOWN and only its owner may
     *  look at it (p. 14: "deal the top four crypt cards face down into
     *  your uncontrolled region … you can look at the cards in your hand
     *  and in your uncontrolled region"); a vampire turns face up only when
     *  it moves to the ready region (p. 36). So `card` is null for another
     *  Methuselah's entries — but the blood counters stacked on a face-down
     *  card are still visible on the table, so `counters` always shows. */
    uncontrolled: Array<{ card: MinionState | null; counters: number }>;
    libraryCount: number;
    /** The crypt draw pile is face down — a count only, for everyone. */
    cryptCount: number;
    /** The discard pile, IN FULL for every seat: p. 16 says the ash heap
     *  "can be examined by any Methuselah at any time", so it is the one
     *  zone this projection never masks.
     *  docs/ash-heap-design.md */
    ashHeap: CardInstance[];
    /**
     * The deck this Methuselah brought, one entry per copy — present ONLY
     * for the viewer's own seat, because deck lists are private in VTES —
     * unless the table plays with the open-decklists rule
     * (`GameState.openDecklists`), when every seat carries its list.
     *
     * Owner ruling, 2026-09-06: the AI should know what is in its own
     * deck. That is what a player knows, having built it, and it is the
     * half of the information model that was missing — masking could say
     * what you may not SEE and had no way to say what you already KNOW.
     *
     * Composition, never order: the library is still face down to
     * everyone including its owner (p. 14). Subtract what you have drawn
     * and played, and what is left is what remains in the deck — which is
     * arithmetic a player at a table does all the time.
     */
    deckList?: { crypt: string[]; library: string[] };
  }>;
  /**
   * The action in progress, if any — its PUBLIC facts.
   *
   * Added in phase 5, and the reason is worth recording: an agent could
   * not make a blocking decision without it. The rulebook is explicit
   * that a failed block may be retried "as often as the blocking
   * Methuselah wishes" (p. 25), so nothing stops a seat attempting the
   * same hopeless block forever — the termination is a JUDGEMENT, and a
   * judgement needs the numbers. A human reads them off the table;
   * `PlayerView` did not carry them at all.
   *
   * All of it is open information: the acting minion is face up, and
   * stealth and intercept are sums of cards played face up, which is why
   * exposing them is not a leak. Phase 6's remote seat needs exactly the
   * same. docs/ai-v1-design.md §3
   */
  action?: {
    actionId: string;
    kind: ActionKind;
    acting: MinionId;
    actingSeat: SeatId;
    /** The primary seat the action is directed at, if any (p. 25). */
    target: SeatId | null;
    /** The complete public target set for a multi-target action. */
    targetSeats?: SeatId[];
    directed: boolean;
    /** The acting minion's stealth as it stands. */
    stealth: number;
    /**
     * A BLEED's live value, if this action is one — every static, aura,
     * conditional and modifier already played folded in.
     *
     * The same gap the option's own `bleed` closed one decision earlier
     * (docs/richer-options-design.md §4), and it survived there: a seat
     * deciding whether to BLOCK was reading the acting minion's PRINTED
     * `bleedAmount`, so a card in play or a modifier that made the bleed
     * worth three looked like a bleed worth one — and blocking is exactly
     * where that number decides whether pool is defended. Measured, 236 of
     * 269 block decisions in real games are against a bleed.
     *
     * Open information like the stealth beside it: the amount is a fold
     * over face-up cards, and it is what every seat at the table can see
     * they are about to lose.
     */
    bleed?: number;
    /**
     * The card this action was announced with, or null for a built-in
     * (a bleed, a hunt, a rescue).
     *
     * It is announced FACE UP and its text is public (p. 25) — every
     * other seat at the table is reading it right now — and the
     * projection was dropping it, so `ActionKind` was all a blocker had.
     * Six kinds, one of which is `"cardEffect"`, meaning **every action
     * card in the game**: a Govern, an Embrace and a referendum about to
     * burn six pool all looked identical to the seat deciding whether to
     * stop them (docs/ai-block-action-value-design.md §2).
     */
    cardName: string | null;
    /**
     * That card is a POLITICAL ACTION, so success calls a referendum.
     *
     * A flag rather than a card type, and deliberately the ONLY thing
     * this projection says about what the card is: blocking the action is
     * the cheapest answer to politics in VTES, and it is the one
     * distinction that can be drawn without teaching the AI a table of
     * card names — the failure mode every doc in this set refuses.
     */
    political: boolean;
    /** Intercept each of the VIEWER's own minions currently has against
     *  this action — what a block attempt would be worth right now. */
    intercept: Record<MinionId, number>;
    /** Set once a block has succeeded. */
    blockedBy: MinionId | null;
    /** Where the action stands (A: blocks may still be declared; C: every seat has passed; p. 27). Public:
     *  every seat watched the blockers decline. */
    step?: string;
    /** The seats that have declined to block, as everyone at the table saw them pass (p. 27 A.3). */
    declinedBlocks?: SeatId[];
  };
  /**
   * The combat in progress, if there is one.
   *
   * THE SAME GAP THE BLOCKING NUMBERS FILLED, one frame along. `action`
   * exists because a seat asked to block was given no numbers to judge it
   * with; a seat asked to choose a strike, press, or spend a prevention
   * credit was given nothing at all — not who it was fighting, not their
   * blood, not the range, not the round. The policy compensated by
   * scoring strikes on kind alone and approximating "are we losing" from
   * its own weakest minion, which is a guess about the wrong minion.
   *
   * Every field is OPEN INFORMATION: both combatants are face up, the
   * range is known to the table (p. 29), and the round is something
   * everyone has been watching. Exposing it leaks nothing, and phase 6's
   * remote seat needs exactly the same to play its own combats.
   */
  combat?: {
    round: number;
    step: CombatStep;
    range: Range;
    /** The two combatants, and which side the VIEWER is on. `null` when
     *  the viewer controls neither — a bystander may still act (p. 28). */
    acting: MinionId;
    actingSeat: SeatId;
    opposing: MinionId;
    opposingSeat: SeatId;
    side: "acting" | "opposing" | null;
    /** The minion opposing the VIEWER, when they are in this combat —
     *  the one their strike would land on. */
    opponent: MinionId | null;
    /** True when this combat came from a successful block. */
    fromBlock: boolean;
    /** Each combatant's strength as a hand strike reads it this round (`combatStrikeStrength`, the engine's
     *  own number). Face up: the cards that set it were played face up. */
    strength?: { acting: number; opposing: number };
    /** The strikes announced in the current pair, null where none is chosen yet. Strikes are chosen in
     *  turn, the acting minion first (p. 30), so the opposing minion sees the acting minion's choice
     *  before making its own. `damage` is the strike's damage as it stands (a hand strike: strength plus
     *  its bonus). docs/value-search-bot-design.md §9 */
    strikes?: { acting: StrikeView | null; opposing: StrikeView | null };
    /** Damage awaiting prevention and mending (p. 31), acting minion's first. */
    pendingDamage?: Array<{ minion: MinionId; amount: number; aggravated: boolean; fromStrike: boolean }>;
    /** Blood each combatant has lost to damage this round (what Taste of Vitae reads). */
    bloodLost?: { acting: number; opposing: number };
  };
  /**
   * The referendum in progress, if there is one.
   *
   * THE THIRD TIME THIS GAP HAS BEEN FOUND, and the last frame that was
   * being dropped. `action` exists because a seat asked to block was
   * given no numbers; `combat` exists because a seat asked to strike was
   * given nothing at all; and a seat asked to VOTE was given the option's
   * `source`, `count` and `inFavor` and nothing else — not who called it,
   * not what it does, not who it hits.
   *
   * The cost was measured before this was written: the policy voted **FOR
   * 70, AGAINST 0** over 20 games, because `voteOwn` and
   * `voteAgainstOthers` are named for a condition — "is this MY
   * referendum" — that nothing in scope could evaluate
   * (docs/ai-decision-profile-2026-09-18.md).
   *
   * Every field is OPEN INFORMATION, which is the same test `action` and
   * `combat` were held to: the calling card is announced face up and its
   * text is public (p. 25), the terms are declared aloud on success
   * (p. 27), and the running tally is what the table has been watching —
   * `src/ui/render.ts` already draws it for the human sitting there. The
   * bot was strictly worse informed than the person beside it.
   */
  /**
   * The card being played right now, while its as-played window is open
   * (p. 7) — what a cancel would cancel. Open information: the card is
   * face up on the table as it is played. Without it nothing in the policy
   * could tell whose card was on the stack, so a bot could cancel its own.
   * docs/out-of-turn-cancels-design.md §7
   */
  pendingCard?: {
    name: string;
    seat: SeatId;
    minion: MinionId | null;
    isMaster: boolean;
    isEvent: boolean;
  };
  referendum?: {
    /** Who called it — the question the vote weights are named for. */
    caller: SeatId;
    /** Handler key of the calling card; "" for a blood hunt (p. 35). */
    cardName: string;
    variant: "political" | "bloodHunt";
    /** The calling vampire, for the p. 28 modifier/reaction split. Null
     *  for a blood hunt, which has no calling minion. */
    callingMinion: MinionId | null;
    step: "terms" | "polling" | "afterResolution" | "afterEffects";
    /**
     * The caller's declared choices — structured params, not prose, so a
     * scorer never has to parse card text. Empty until the terms step has
     * been answered (they are chosen on success only: p. 25's one
     * exception, p. 27).
     *
     * **THE SAME KEY MEANS OPPOSITE THINGS ON DIFFERENT CARDS**, and this
     * was found the hard way while building this projection. A first cut
     * folded these keys into a signed per-seat pool delta on the
     * assumption that `alloc` names the seats that LOSE and `chosen`
     * names the beneficiary. Parity Shift is the other way round: "choose
     * a Methuselah who has more pool than you do and allocate 3 of THEIR
     * pool among 1 or more other Methuselahs" — the chosen seat loses and
     * the allocated seats gain.
     *
     * So a generic parse over these keys **cannot sign the pool**, and a
     * wrong sign is worse than no rule: it would aim a burn at the
     * voter's own prey believing it a gift. Signing belongs with the card
     * that knows, and is specified per card by the consumer that needs it
     * (docs/ai-vote-scoring-design.md).
     */
    terms: Record<string, string>;
    /** The running tally, as the table can count it. */
    votesFor: number;
    votesAgainst: number;
    /** Vote sources already spent, so an agent can price what is LEFT. */
    usedSources: string[];
    /** The vampire a blood hunt would burn (p. 35), null otherwise. */
    bloodHuntTarget: MinionId | null;
    /**
     * WHICH WAY THIS REFERENDUM MOVES POOL — declared by the calling
     * card, not inferred (owner ruling, 2026-09-18).
     *
     * ABSENT means UNKNOWN — a blood hunt (p. 35 — no card at all), or a
     * handler that declares nothing — and must never be read as "no pool
     * moves". That is what `"other"` says, and it is a different claim.
     *
     * WHICH SEATS, and by how much, is `perSeat` — present only when the
     * card's terms name seats at all.
     */
    effectKind?: "burn" | "gain" | "other";
    /**
     * Signed pool deltas by seat, resolved from the declared terms:
     * **positive means that seat GAINS pool, negative means it LOSES it.**
     *
     * Empty during the terms step (nothing chosen yet), and **absent
     * where the card's terms name no seats** — which is most pool-moving
     * referendums, because they charge the whole table from the BOARD
     * (Anarch Salon per Sabbat vampire, Tithings per seat with more pool,
     * Diversity per distinct clan) rather than from anything the caller
     * declared. Absent is "I cannot say", never "nothing happens".
     *
     * The MAGNITUDE can be a floor: a conditional extra that depends on
     * what a seat controls is not counted (Empires Fall's +3). The SIGN
     * is exact, which is the right way round — a scorer that under-rates
     * a burn still votes for it, where a wrong sign votes backwards.
     */
    perSeat?: Record<SeatId, number>;
  };
  /**
   * Card instances this seat has looked at (e.g. Revelations' peek of the
   * prey's hand). Keyed by card instance ID; never expires while the card
   * stays where it was. A hotseat human simply remembers; without this the
   * AI seat forgets between turns.
   * docs/knowledge-design.md
   */
  knowledge?: CardInstanceId[];
}

/**
 * A card the viewer may not see: the name is blanked and every printed
 * trait stripped, so nothing about it can be read off the object. Its `id`
 * survives — an opaque handle the viewer can already see on the table
 * (a face-down card occupies a position), and one that resolves to nothing
 * without the name.
 */
export const FACE_DOWN = "";

/** Is this a card the viewer cannot see? */
export function isFaceDown(m: { name: string }): boolean {
  return m.name === FACE_DOWN;
}

function faceDownMinion(m: MinionState): MinionState {
  // Whitelist public information instead of copying the real card: new
  // optional crypt traits (Blood Cursed, Sterile, non-unique, title city,
  // path, etc.) must not leak through a spread as the model grows. Visible
  // counters in the uncontrolled region live on the enclosing entry.
  return {
    id: m.id,
    controller: m.controller,
    name: FACE_DOWN,
    kind: "vampire",
    blood: 0,
    capacity: 0,
    strength: 0,
    bleedAmount: 0,
    locked: false,
    awake: false,
    inTorpor: false,
    disciplines: {},
    bledThisTurn: false,
    calledPoliticalThisTurn: false,
    clan: null,
    sect: null,
    title: null,
    cannotActThisTurn: false,
    playedSinceUnlock: [],
    attached: [],
  };
}

/**
 * THE hidden-information boundary (architecture principle 5): the state as
 * one seat may legitimately see it, as a `GameState` — so it can be
 * rendered by the same code as the real thing, and sent to a peer as-is in
 * phase 6.
 *
 * What is hidden, with citations:
 *  - other Methuselahs' HANDS (p. 7 — cards in hand are yours to see);
 *  - every CRYPT and LIBRARY pile including your own, which are face down
 *    (you may not read your own deck);
 *  - other Methuselahs' UNCONTROLLED regions — dealt face down, and "you
 *    can look at the cards in your hand and in your uncontrolled region"
 *    is written about your own (p. 14). A vampire turns face up only when
 *    it moves to the ready region (p. 36). The blood counters stacked on a
 *    face-down card ARE visible, so counts survive.
 *
 * What stays visible: minions in the ready and torpor regions, every
 * Methuselah's cards in play, pools, victory points, the Edge — all face
 * up on the table.
 *
 * Deliberately NOT modelled yet: "who has looked at this card". An effect
 * that reveals a hand or the top of a library means that player keeps
 * knowing those cards afterwards, which structural masking cannot express
 * (docs/cockatrice-lessons.md §3). No implemented card reveals hidden
 * information yet, so nothing is wrong today — but it must be built before
 * phase 6 ships, not after.
 */
/**
 * The canonical order of the sorted redactions (`ownPiles`, the open crypt
 * list). One shared collator: the same order as `a.localeCompare(b)` (both use
 * the default locale and options), without building the comparison per call —
 * the sorts run on every decision of every seat (openspec siec-wartosci-v2, V1).
 */
const CANONICAL = new Intl.Collator();
const canonical = (a: string, b: string): number => CANONICAL.compare(a, b);

/**
 * THE MASKED LOGS, BUILT ONCE. Both logs only grow during a game, and masking
 * an entry depends on the entry and the viewer alone, so the masked prefix of
 * a log for a seat is the same at every later decision. Recomputing it made
 * `redactFor` O(log length) per decision and O(N²) per game. The cache is keyed
 * by the log array itself (a replay or a clone is a different array) and
 * re-derived when the array shrank or the last entry it saw is no longer in
 * its place. A COPY is returned, so no caller can write into the cache.
 */
interface MaskedPrefix<T> {
  len: number;
  last: T | undefined;
  out: T[];
}
const eventMasks = new WeakMap<object, Map<SeatId, MaskedPrefix<GameState["eventLog"][number]>>>();
const commandMasks = new WeakMap<object, Map<SeatId, MaskedPrefix<GameState["commandLog"][number]>>>();

function maskedLog<T>(log: T[], seat: SeatId, cache: WeakMap<object, Map<SeatId, MaskedPrefix<T>>>, mask: (entry: T) => T): T[] {
  let bySeat = cache.get(log);
  if (!bySeat) {
    bySeat = new Map();
    cache.set(log, bySeat);
  }
  let c = bySeat.get(seat);
  if (!c || c.len > log.length || (c.len > 0 && log[c.len - 1] !== c.last)) {
    c = { len: 0, last: undefined, out: [] };
    bySeat.set(seat, c);
  }
  for (let i = c.len; i < log.length; i++) c.out.push(mask(log[i]!));
  c.len = log.length;
  c.last = log[log.length - 1];
  return c.out.slice();
}

const HIDDEN_SELECTIONS = [
  /^ability:Nehemiah \(G4\):.*:bury:/,
  /^choice:(?:Nehemiah \(G4\)|Heart of Nizchetus):.*:bury:/,
  /^choice:Hourglass of the Mind:.*:top:/,
  /^choice:Game of Malkav:.*:malkavPick:/,
  /^choice:.*:redraw:bury:/,
];

export function redactFor(state: GameState, seat: SeatId): GameState {
  // "While the employer is in combat, the opposing minion's controller
  // plays with an OPEN HAND" (Owl Companion) — derived from the live
  // combat, so it lifts by itself (docs/retainer-wave-design.md §1).
  const openHands = openHandsFor(state, seat);
  const known = new Set(state.knowledge?.[seat] ?? []);
  return {
    ...state,
    // Game of Malkav's numbers are held out SECRETLY and revealed together:
    // the picks already made ride in the open choice frame's params.
    // A redraw offer names the card just drawn — its drawer's secret.
    frames: state.frames.map((f) =>
      f.kind === "choice" && f.cardName === "Game of Malkav" && f.params["picks"]
        ? { ...f, params: { ...f.params, picks: f.params["picks"].split(",").map(() => "?").join(",") } }
        : f.kind === "choice" && f.key === "redraw" && f.seat !== seat
          ? { ...f, params: { ...f.params, drawn: "" } }
          : f,
    ),
    // Mask private selections in the logs. Face-down-zone instance IDs
    // remain visible in the projection, a separate existing tracking issue.
    // The live state retains complete logs for replay.
    eventLog: maskedLog(state.eventLog, seat, eventMasks, (ev) =>
      ev.type === "CardBuried" && ev.seat !== seat
        ? { ...ev, cardId: "", name: FACE_DOWN }
        : ev.type === "CardPlacedOnLibraryTop" && ev.seat !== seat
          ? { ...ev, cardId: "" }
          : ev,
    ),
    commandLog: maskedLog(state.commandLog, seat, commandMasks, (cmd) =>
      cmd.seat !== seat && HIDDEN_SELECTIONS.some((re) => re.test(cmd.option))
        ? { ...cmd, option: "[hidden card selection]" }
        : cmd,
    ),
    seats: state.seats.map((seatState) => {
      const mine = seatState.id === seat;
      // Taken OUT of the spread rather than overwritten with undefined:
      // `exactOptionalPropertyTypes` makes those different things, and
      // the field must be genuinely absent for another Methuselah — a
      // present-but-undefined key would still say "this seat has a deck
      // list" to anything walking the object.
      const { deckList, ...s } = seatState;
      const handOpen = mine || openHands.includes(s.id);
      return {
        ...s,
        // The ash heap passes through the spread UNMASKED, and that is
        // deliberate: p. 16 says it "can be examined by any Methuselah at
        // any time", which makes it the one fully public zone in the
        // game. Do not add it to the masked list below.
        // docs/ash-heap-design.md §8.1
        // Face-down piles: length is public, contents are not — including
        // your own, since you may not read your own deck.
        library: s.library.map((c) => ({ ...c, name: FACE_DOWN })),
        crypt: s.crypt.map(faceDownMinion),
        // YOUR OWN deck list is yours to know — you built it (owner
        // ruling 2026-09-06). Another Methuselah's is not: deck lists are
        // private in VTES, which is the whole reason a search agent has
        // to GUESS at their hand rather than deduce it.
        //
        // Note this does not weaken the line above. The library stays
        // face down for everyone including its owner (p. 14), so what the
        // owner gains is the COMPOSITION and never the order.
        //
        // TABLE RULE `openDecklists`: with it on, EVERY seat's list is
        // kept for every viewer, as at a tournament that publishes them.
        // Still composition only — `library` and `crypt` above stay face
        // down, hands stay masked, and a list names no card instance, so
        // it says nothing about order or which vampire is face down.
        //
        // THE CRYPT HALF IS SORTED when the rule is on. The real list is
        // written in dealt order — the first four names are this seat's
        // face-down uncontrolled region and the rest is its draw order —
        // so publishing it as it stands would name the hidden vampires.
        // Sorting here, like `ownPiles`, is the redaction itself.
        ...((mine || state.openDecklists === true) && deckList
          ? {
              deckList:
                state.openDecklists === true
                  ? {
                      ...deckList,
                      crypt: [...deckList.crypt].sort(canonical),
                    }
                  : deckList,
            }
          : {}),
        // …and what is STILL in them, sorted. Same ruling, one step on:
        // the composition of your own piles is yours to know, the order
        // is not, and sorting HERE is what makes that true on the wire
        // rather than only on the screen.
        ...(mine
          ? {
              ownPiles: {
                library: s.library.map((c) => c.name).sort(canonical),
                crypt: s.crypt.map((c) => c.name).sort(canonical),
              },
            }
          : {}),
        // A card this viewer has been SHOWN stays readable even in
        // somebody else's hand — they saw it, and a rule that made them
        // forget would be modelling a worse memory than a person has
        // (docs/knowledge-design.md). Cheap: `known` is empty in every
        // game where no card has revealed anything.
        hand: handOpen
          ? s.hand.map((c) => ({ ...c }))
          : s.hand.map((c) => (known.has(c.id) ? { ...c } : { ...c, name: FACE_DOWN })),
        uncontrolled: s.uncontrolled.map((u) => ({
          card: mine ? { ...u.card } : faceDownMinion(u.card),
          counters: u.counters,
        })),
        // Attached cards are copied properly rather than shared, because
        // an EQUIPMENT can carry a face-down store (Shilmulo Tarot) and
        // redaction had never reached inside a minion before.
        minions: s.minions.map((m) => ({
          ...m,
          ...(m.stored && !mine ? { stored: m.stored.map((c) => ({ ...c, name: FACE_DOWN })) } : {}),
          attached: m.attached.map((p) => maskStore(p, mine)),
        })),
        permanents: s.permanents.map((p) => maskStore(p, mine)),
      };
    }),
  };
}

/**
 * A card in play may hold cards OUT OF PLAY on it (§5 of
 * docs/library-search-design.md). Face up, they are public; face down,
 * only the owner may look — so the count survives and the names do not.
 */
function maskStore(p: PermanentInPlay, mine: boolean): PermanentInPlay {
  if (!p.stored || p.storedFaceUp || mine) return { ...p };
  return { ...p, stored: p.stored.map((c) => ({ ...c, name: FACE_DOWN })) };
}

/**
 * The Agent-facing projection. Defined in terms of `redactFor` so there is
 * exactly ONE set of masking rules to get right — a second implementation
 * would be a second chance to leak.
 */
export function viewFor(state: GameState, seat: SeatId): PlayerView {
  return viewFromMasked(state, redactFor(state, seat), seat);
}

/** The innermost open frame of a kind, scanning from the top without copying the stack. */
function innermostFrame<K extends GameState["frames"][number]["kind"]>(state: GameState, kind: K): Extract<GameState["frames"][number], { kind: K }> | undefined {
  for (let i = state.frames.length - 1; i >= 0; i--) {
    const f = state.frames[i]!;
    if (f.kind === kind) return f as Extract<GameState["frames"][number], { kind: K }>;
  }
  return undefined;
}

/**
 * The view built from a masked state the caller already holds — which MUST be
 * `redactFor(state, seat)` for the same `state` and `seat`. The game loops need
 * both the view and the masked state at every decision; building the view from
 * the one masked state they pass on, instead of redacting twice, halves the
 * projection's cost without a second set of rules (openspec siec-wartosci-v2, V1).
 */
export function viewFromMasked(state: GameState, redacted: GameState, seat: SeatId): PlayerView {
  // The innermost action, and the numbers that decide a block. Read off
  // the REAL state rather than the redacted copy: these are derived sums
  // over the event log, and every term in them was played face up.
  const af = currentAction(state) ?? undefined;
  const action =
    af && af.kind === "action"
      ? {
          actionId: af.actionId,
          kind: af.actionKind,
          acting: af.acting,
          actingSeat: af.actingSeat,
          target: af.target,
          ...(af.targetSeats ? { targetSeats: [...af.targetSeats] } : {}),
          directed: af.directed,
          stealth: currentStealth(state, af.actionId),
          cardName: af.card?.instance.name ?? null,
          political: af.political === true,
          // Only for a bleed: every other action kind has no such number,
          // and reporting a 0 would read as "a bleed worth nothing".
          ...(af.actionKind === "bleed" ? { bleed: currentBleed(state, af) } : {}),
          intercept: Object.fromEntries(
            (state.seats.find((s) => s.id === seat)?.minions ?? []).map((m) => [
              m.id,
              currentIntercept(state, af.actionId, m.id),
            ]),
          ),
          blockedBy: af.blockedBy,
          ...(af.step !== undefined ? { step: af.step } : {}),
          ...(af.declinedBlocks ? { declinedBlocks: [...af.declinedBlocks] } : {}),
        }
      : null;
  // The combat in progress, same treatment and the same argument: every
  // field is face up at a real table, so none of it is a leak.
  const cf = innermostFrame(state, "combat");
  const combat =
    cf && cf.kind === "combat"
      ? {
          round: cf.round,
          step: cf.step,
          range: cf.range,
          acting: cf.acting,
          actingSeat: cf.actingSeat,
          opposing: cf.opposing,
          opposingSeat: cf.opposingSeat,
          // Which side the viewer is on, and null for a BYSTANDER — who
          // is not a mistake to handle: p. 28 lets a minion controlled by
          // any Methuselah play into a combat it is not in.
          side:
            cf.actingSeat === seat
              ? ("acting" as const)
              : cf.opposingSeat === seat
                ? ("opposing" as const)
                : null,
          opponent:
            cf.actingSeat === seat ? cf.opposing : cf.opposingSeat === seat ? cf.acting : null,
          fromBlock: cf.fromBlock,
          strength: { acting: combatStrikeStrength(state, cf, "acting"), opposing: combatStrikeStrength(state, cf, "opposing") },
          strikes: {
            acting: strikeView(cf.strikes?.acting ?? null, combatStrikeStrength(state, cf, "acting")),
            opposing: strikeView(cf.strikes?.opposing ?? null, combatStrikeStrength(state, cf, "opposing")),
          },
          pendingDamage: (cf.pendingDamage ?? []).map((d) => ({
            minion: d.minion,
            amount: d.amount,
            aggravated: d.aggravated,
            fromStrike: d.fromStrike === true,
          })),
          bloodLost: { acting: cf.bloodLostThisRound?.acting ?? 0, opposing: cf.bloodLostThisRound?.opposing ?? 0 },
        }
      : null;
  // The referendum, same treatment and the same argument: a card
  // announced face up, terms declared aloud, and a tally the table has
  // been counting. Innermost first, like the two above — a referendum can
  // sit under another frame, and the one being voted on is the live one.
  const rf = innermostFrame(state, "referendum");
  const referendum =
    rf && rf.kind === "referendum"
      ? {
          caller: rf.caller,
          cardName: rf.cardName,
          variant: rf.variant,
          callingMinion: rf.callingMinion,
          step: rf.step,
          terms: { ...rf.terms },
          // Counted from the cast votes rather than read from `votesFor`,
          // which the frame only fills in AT THE TALLY — so a seat
          // deciding mid-polling would otherwise be told 0 to 0 while
          // votes were plainly on the table.
          votesFor: rf.votes.filter((v) => v.inFavor).reduce((n, v) => n + v.count, 0),
          votesAgainst: rf.votes.filter((v) => !v.inFavor).reduce((n, v) => n + v.count, 0),
          usedSources: [...rf.usedSources],
          bloodHuntTarget: rf.bloodHuntTarget,
          ...(rf.effectKind ? { effectKind: rf.effectKind } : {}),
          ...(rf.seatMap ? { perSeat: resolvePerSeat(rf.terms, rf.seatMap) } : {}),
        }
      : null;
  // The count/array split has to agree with the masking above, so it asks
  // the same helper rather than deriving the answer a second time.
  const openHands = openHandsFor(state, seat);
  const top = state.frames[state.frames.length - 1];
  const pendingCard =
    top?.kind === "cardPlay" && !top.canceled
      ? {
          name: top.card.name,
          seat: top.seat,
          minion: top.minion,
          isMaster: top.isMaster,
          isEvent: top.isEvent === true,
        }
      : null;
  return {
    you: seat,
    edge: redacted.edge,
    seats: redacted.seats.map((s) => ({
      id: s.id,
      pool: s.pool,
      ousted: s.ousted,
      victoryPoints: s.victoryPoints,
      minions: s.minions,
      permanents: s.permanents,
      hand:
        s.id === seat || openHands.includes(s.id)
          ? s.hand
          : {
              count: s.hand.length,
              // `redacted` has already unmasked what this viewer knows, so
              // the readable ones ARE the remembered ones — no second set
              // of rules, which is why `viewFor` is defined in terms of
              // `redactFor` in the first place.
              known: s.hand.filter((c) => !isFaceDown(c)),
            },
      uncontrolled: s.uncontrolled.map((u) => ({
        card: isFaceDown(u.card) ? null : u.card,
        counters: u.counters,
      })),
      libraryCount: s.library.length,
      cryptCount: s.crypt.length,
      ashHeap: [...(s.ashHeap ?? [])],
      // `redacted` has already stripped this from every seat but the
      // viewer's, so this carries no rule of its own — the same reason
      // `viewFor` is defined in terms of `redactFor` at all.
      ...(s.deckList ? { deckList: s.deckList } : {}),
    })),
    ...(action ? { action } : {}),
    ...(combat ? { combat } : {}),
    ...(pendingCard ? { pendingCard } : {}),
    ...(referendum ? { referendum } : {}),
    // What this seat has LOOKED AT (Revelations peek etc.) — only its own
    // knowledge, never another seat's. `redactFor` already uses `knowledge`
    // to unmask cards in other hands; here we expose the raw list so the
    // AI can remember what it saw between turns.
    ...(state.knowledge?.[seat] ? { knowledge: [...state.knowledge[seat]] } : {}),
  };
}

export interface Agent {
  /**
   * `masked` is the SAME information as `view`, in the form the engine
   * itself uses — `redactFor(state, seat)`, which is a real `GameState`
   * with everything this seat may not see already blanked.
   *
   * It exists for a SEARCH agent, which needs to apply a candidate move
   * and look at the result, and cannot do that with a `PlayerView`
   * (a projection, not a game). It is not extra knowledge: it is exactly
   * the object multiplayer already sends to a remote player, so anything
   * readable in it is readable by a person playing that seat from another
   * machine (docs/ai-v2-design.md §2).
   *
   * Optional, so every existing agent, test and fixture is unchanged, and
   * so an agent that does not want it cannot accidentally depend on it.
   */
  decide(
    dp: DecisionPoint,
    options: LegalOption[],
    view: PlayerView,
    masked?: GameState,
  ): string;
  /**
   * Optional remote decision; synchronous agents remain unchanged.
   * `masked` is the same object `decide` gets, on every path that asks
   * (docs/ai-safety-guards-design.md §3); optional so old agents compile.
   */
  decideAsync?:
    | ((
        dp: DecisionPoint,
        options: LegalOption[],
        view: PlayerView,
        signal: AbortSignal,
        masked?: GameState,
      ) => Promise<string>)
    | undefined;
  /**
   * The agent wants `decideAsync` even for a single option (an LLM bot
   * that answers every decision). An explicit flag, so the table never
   * guesses it from which telemetry fields an agent happens to carry.
   */
  readonly asyncAlways?: boolean;
  /**
   * The agent draws no randomness and keeps no state when it is offered a
   * single option, and answers with that option — so a game loop may take it
   * without building the view and the masked state at all. Absent means the
   * agent wants every decision (a tactician that tracks the round, a
   * strategist that watches for re-plan triggers). openspec siec-wartosci-v2, V1.
   */
  readonly singleOptionPure?: boolean;
  /**
   * Forget everything remembered from the game as it was. Called on every
   * path that replaces the engine under the agent (undo, rewind to an
   * action's start, restart, load): a bot must not act on an abandoned
   * future.
   */
  reset?(): void;
}

/** Always passes when possible; otherwise takes the first option. Useful
 *  as a filler seat and for termination checks. */
/**
 * The only option, when the agent may be skipped for it (`singleOptionPure`),
 * else null. The game loops call this before building any projection.
 */
export function forcedChoice(agent: Agent, options: readonly LegalOption[]): string | null {
  return options.length === 1 && agent.singleOptionPure === true ? options[0]!.id : null;
}

export class PassAgent implements Agent {
  decide(_dp: DecisionPoint, options: LegalOption[], _view: PlayerView): string {
    const pass = options.find((o) => o.kind === "pass");
    const first = options[0];
    if (pass) return pass.id;
    if (!first) throw new Error("no options offered");
    return first.id;
  }
}

/** One announced strike as the table sees it; null when none is chosen. */
export function strikeView(st: Strike | null, strength: number): StrikeView | null {
  if (!st) return null;
  const hand = st.source === "hand" || st.handStrike === true;
  return {
    combatEnds: st.combatEnds,
    dodge: st.dodge,
    damage: st.damage ?? (hand ? strength + st.handBonus : 0),
    ranged: st.ranged,
    aggravated: st.aggravated,
    stealBlood: st.stealBlood ?? 0,
    declined: st.declined === true,
  };
}
