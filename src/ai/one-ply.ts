/**
 * THE ONE-PLY COMPARISON — "would this have changed anything?"
 * (docs/ai-blunder-detection-design.md §4, openspec boty-2-liga D10).
 *
 * Apply an option to a private clone of the seat's MASKED state, run on until
 * the action or combat in flight has resolved with every seat passing, and
 * take a material fingerprint of what is left. Doing it for a play and for
 * passing and comparing the two answers "did the card matter?" on exactly
 * what the seat could see, so the same function serves the bot (do not play
 * a card that changes nothing) and the judge (`card-without-effect`): the two
 * cannot disagree about what "nothing" means.
 *
 * The fingerprint is the WHOLE state, minus what a play always changes:
 *
 *  - the card's own move (it leaves the hand for the ash heap, or burns);
 *  - its cost (pool and blood paid);
 *  - the draw that replaces it;
 *  - bookkeeping about turns and phases (the pass branch moves the turn on
 *    where the play branch stays), and the engine's own counters.
 *
 * A card that enters play (equipment, retainer, location) therefore always
 * counts as a change, and so does anything held in state until the end of the
 * turn, because nothing was whitelisted: what is not known to be bookkeeping
 * is material. A mistake here makes the judge say "it changed something", so
 * the error is a missed blunder, never an invented one.
 *
 * Nothing here draws from the real game: the clone has its own RNG state and
 * the engine under it is deterministic, so running it any number of times
 * leaves the game it was cloned from untouched.
 */

import { VtesEngine } from "../engine/engine.ts";
import type { HandlerRegistry } from "../engine/handlers.ts";
import type { DecisionPoint, LegalOption } from "../engine/options.ts";
import type { GameEvent, GameState } from "../engine/state.ts";
import { effectEventsOf } from "./event-class.ts";

type Play = Extract<LegalOption, { kind: "playCard" }>;

/** A state after one option and the settle that followed it. */
export interface Simulated {
  state: GameState;
  /** The events the option and its settle produced. */
  events: GameEvent[];
}

/**
 * Effects that only matter if another seat answers: they change what a block
 * or a strike could do. The one-ply settle has every seat pass, so a card
 * whose only visible effects are these cannot be judged by it — the stealth
 * that stopped a block and the stealth that was never needed look the same
 * when nobody blocks. Such a card is not reported, and the bot does not
 * throw it away as "no effect".
 */
export const ANSWER_DEPENDENT: ReadonlySet<string> = new Set([
  "StealthModified",
  "TurnStealthGained",
  "InterceptModified",
  "ActionInterceptModified",
  "BlockCostImposed",
  "DamagePrevented",
]);

/**
 * Effect families the one-ply comparison cannot weigh: a wake, intercept,
 * stealth, prevention or "cannot block" matters only to a blocker, striker or
 * opponent's card that may never come, and "board" and "search" are the
 * engine's catch-all tags: what such a card does may live in a hidden zone
 * (Family Gathering peeks at the crypt), which the masked state shows as a
 * size. Not judged, rather than guessed.
 */
export const UNJUDGED_TAGS: ReadonlySet<string> = new Set([
  "wake", "intercept", "stealth", "prevent", "deny", "board", "search",
]);

/** True when the play carries an effect family the comparison cannot weigh. */
export function isUnjudgeable(play: Play): boolean {
  return (play.effects ?? []).some((e) => UNJUDGED_TAGS.has(e.tag));
}

export interface OnePlyResult {
  /** `null` when the comparison could not be made (no pass to compare with,
   *  a simulation that failed): "unknown" is never "nothing". */
  same: boolean | null;
  /** With `same` true: every effect the play had was answer-dependent, so
   *  "the same as passing" only means nobody answered in a settle where every
   *  seat passes. The bot must not call such a card useless. */
  answerDependent?: boolean;
  /** What differed, as paths into the state (at most a handful). */
  diff: string[];
  /** Why the comparison could not be made, when `same` is null. */
  why?: string;
}

/**
 * Keys that are bookkeeping, wherever they occur. Anything not named here
 * counts. The turn-frame keys are the phase machinery: passing in a turn
 * window moves the turn on, playing a card does not.
 */
const IGNORED_KEYS = new Set([
  "eventLog",
  "commandLog",
  "decisionSeq",
  "rngState",
  "idSeq",
  "knowledge",
  // The replacement draw, when the card draws it later.
  "delayedDraws",
  "delayedDrawsDiscard",
  "delayedDrawsMaster",
  "replacingCard",
  // What a play records about itself.
  "playedSinceUnlock",
  "playedMasterFromHand",
  "oncePerTurnCards",
  "eventsPlayed",
  "masterActionsLeft",
  "nonMandatoryActions",
  "outOfTurnMasterUsed",
  // What an open action frame records about the passing and the playing of
  // cards in it: the near horizon sees the frame before it has moved on.
  "played",
  "cycle",
  "step",
  "announcementWindowClosed",
  "modifierDisciplines",
  // Phase machinery.
  "phase",
  "transfersLeft",
  "unlockDone",
  "edgeDone",
  "threatDone",
  "unlockAbilitiesDone",
  "unlockEndDone",
  "unlockOthersDone",
  "contestsDone",
  "contestsHandled",
  "skipAsked",
  "lastMinionPhaseEndedAt",
]);

function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Paths at which `a` and `b` differ, ignoring bookkeeping keys. */
export function diffPaths(a: unknown, b: unknown, limit = 8): string[] {
  const out: string[] = [];
  const walk = (x: unknown, y: unknown, path: string): void => {
    if (out.length >= limit) return;
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) {
        out.push(`${path}.length ${x.length} vs ${y.length}`);
        return;
      }
      for (let i = 0; i < x.length; i++) walk(x[i], y[i], `${path}[${i}]`);
      return;
    }
    if (isPlain(x) && isPlain(y)) {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      for (const k of keys) {
        if (IGNORED_KEYS.has(k)) continue;
        if (!(k in x) || !(k in y)) {
          // An absent key and an explicit undefined are the same fact.
          if (x[k] === undefined && y[k] === undefined) continue;
          out.push(`${path}.${k} ${k in x ? "present" : "absent"} vs ${k in y ? "present" : "absent"}`);
          if (out.length >= limit) return;
          continue;
        }
        walk(x[k], y[k], `${path}.${k}`);
      }
      return;
    }
    if (x !== y) out.push(`${path} ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
  };
  walk(a, b, "");
  return out;
}

/**
 * Run on until the action or combat in flight has resolved, every seat
 * passing, or until a seat is asked something it cannot pass on. Returns
 * false only when the limit ran out: the simulation is then unknown.
 */
function settleAllPass(sim: VtesEngine, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = sim.decision();
    if (!dp) return true;
    const busy = sim.state.frames.some(
      (f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay" || f.kind === "referendum",
    );
    if (!busy) return true;
    const pass = dp.options.find((o) => o.kind === "pass");
    // A question that needs an answer (which strike, which terms): the
    // simulation stops here, for the play and for the pass alike. The two are
    // then compared at the same kind of point, and a difference found there
    // counts as a change, which is the safe direction.
    if (!pass) return true;
    sim.choose(pass.id);
  }
  return false;
}

/**
 * How far a simulation runs on after the move.
 *  - `end`: until the action or combat in flight has resolved.
 *  - `card`: only until the card has finished being played, so that what it
 *    left on the action or combat in flight (a vampire that cannot block, a
 *    wake, a stealth bonus) is still there to be seen. The `end` horizon
 *    cannot see those: they are gone with the frame they lived in.
 */
export type Horizon = "end" | "card";

/** Pass the card's own window out, then stop with the action still open. */
function settleCard(sim: VtesEngine, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = sim.decision();
    if (!dp) return true;
    if (!sim.state.frames.some((f) => f.kind === "cardPlay")) return true;
    const pass = dp.options.find((o) => o.kind === "pass");
    if (!pass) return true;
    sim.choose(pass.id);
  }
  return false;
}

/**
 * Apply `optionId` to a clone of `masked` and settle. `null` when the clone is
 * not offering the decision the option belongs to, the engine threw, or the
 * settle needed an answer it could not give.
 */
export function simulateOption(
  masked: GameState,
  dp: DecisionPoint,
  optionId: string,
  registry: HandlerRegistry,
  horizon: Horizon = "end",
): Simulated | null {
  try {
    const clone = structuredClone(masked);
    const sim = new VtesEngine(clone, registry);
    const seen = sim.decision();
    if (!seen || seen.seq !== dp.seq || !seen.options.some((o) => o.id === optionId)) return null;
    const from = clone.eventLog.length;
    sim.choose(optionId);
    if (!(horizon === "card" ? settleCard(sim) : settleAllPass(sim))) return null;
    return { state: clone, events: clone.eventLog.slice(from) };
  } catch {
    return null;
  }
}

/**
 * The play branch with the play's own footprint taken out, so it can be laid
 * beside the pass branch: the card back in hand, its replacement draw back in
 * the library, its cost back in the pool or the minion's blood.
 */
export function withoutFootprint(sim: Simulated, play: Play, seat: string): GameState {
  const s = structuredClone(sim.state);
  const mine = s.seats.find((x) => x.id === seat);
  if (!mine) return s;
  // The cost.
  mine.pool += play.cost?.pool ?? 0;
  const payer = play.minion ? mine.minions.find((m) => m.id === play.minion) : undefined;
  if (payer) payer.blood += play.cost?.blood ?? 0;
  // The card's own move, and the draw that replaced it.
  const life: GameEvent[] = [];
  let started = false;
  for (const e of sim.events) {
    if (e.type === "CardPlayed" && e.cardId === play.card) started = true;
    if (started) life.push(e);
  }
  const effects = new Set<GameEvent>(effectEventsOf(life, { cardId: play.card, name: play.name, seat }));
  const replaced = life.filter(
    (e) => e.type === "CardDrawn" && e.seat === seat && !effects.has(e),
  ) as Array<Extract<GameEvent, { type: "CardDrawn" }>>;
  for (const d of replaced) {
    const i = mine.hand.findIndex((c) => c.id === d.cardId);
    if (i >= 0) mine.hand.splice(i, 1);
    mine.library.push({ id: d.cardId, name: "" });
  }
  const ash = mine.ashHeap ?? [];
  const j = ash.findIndex((c) => c.id === play.card);
  if (j >= 0) {
    const [card] = ash.splice(j, 1);
    mine.hand.push(card!);
  }
  return s;
}

/** The state as the comparison reads it: hand as a set of ids, library and
 *  every hidden zone as a size, nothing else hidden. */
function comparable(s: GameState): unknown {
  const c = structuredClone(s) as GameState;
  for (const seat of c.seats) {
    (seat as { hand: unknown }).hand = seat.hand.map((card) => card.id).sort();
    (seat as { library: unknown }).library = seat.library.length;
    (seat as { crypt: unknown }).crypt = seat.crypt.length;
    delete (seat as { deckList?: unknown }).deckList;
    delete (seat as { ownPiles?: unknown }).ownPiles;
  }
  return c;
}

/**
 * Compare playing `play` with passing, one ply ahead, on the masked state.
 *
 * `same === true` means: nothing the seat can see differs once the card's own
 * footprint is taken out. The caller decides what else a hit needs (that the
 * card resolved, that nobody responded).
 */
export function comparePlayWithPass(
  masked: GameState,
  dp: DecisionPoint,
  play: Play,
  registry: HandlerRegistry,
  passes?: Map<Horizon, Simulated>,
): OnePlyResult {
  const pass = dp.options.find((o) => o.kind === "pass");
  if (!pass) return { same: null, diff: [], why: "no pass offered" };
  // Two horizons, and the card is "the same as passing" only when BOTH say
  // so: the far one sees what lasts past the action, the near one what lived
  // only inside it.
  let answerDependent = false;
  for (const horizon of ["card", "end"] as const) {
    const played = simulateOption(masked, dp, play.id, registry, horizon);
    if (!played) return { same: null, diff: [], why: "the play could not be simulated" };
    const passed = passes?.get(horizon) ?? simulateOption(masked, dp, pass.id, registry, horizon);
    if (!passed) return { same: null, diff: [], why: "passing could not be simulated" };
    passes?.set(horizon, passed);
    const diff = diffPaths(comparable(withoutFootprint(played, play, dp.seat)), comparable(passed.state));
    if (diff.length > 0) return { same: false, diff };
    if (horizon === "end") answerDependent = onlyAnswerDependent(played, play, dp.seat);
  }
  return answerDependent ? { same: true, diff: [], answerDependent } : { same: true, diff: [] };
}

/** The play's own effect events were all ones that matter only if answered. */
function onlyAnswerDependent(sim: Simulated, play: Play, seat: string): boolean {
  const life: GameEvent[] = [];
  let started = false;
  for (const e of sim.events) {
    if (e.type === "CardPlayed" && e.cardId === play.card) started = true;
    if (started) life.push(e);
  }
  const effects = effectEventsOf(life, { cardId: play.card, name: play.name, seat });
  return effects.length > 0 && effects.every((e) => ANSWER_DEPENDENT.has(e.type));
}

/**
 * The bot's verdict on a play: does it change nothing a seat could see?
 * `"unknown"` for a play the comparison cannot weigh (UNJUDGED_TAGS), a card
 * whose effects only matter if answered, and a simulation that failed: only
 * `"nothing"` allows passing it by, so a doubt always keeps the card.
 * `passes` lets one decision share its pass simulations between its plays.
 */
export function judgePlay(
  masked: GameState,
  dp: DecisionPoint,
  play: Play,
  registry: HandlerRegistry,
  passes?: Map<Horizon, Simulated>,
): "nothing" | "changed" | "unknown" {
  if (isUnjudgeable(play)) return "unknown";
  const r = comparePlayWithPass(masked, dp, play, registry, passes);
  if (r.same === null) return "unknown";
  if (r.same === false) return "changed";
  return r.answerDependent ? "unknown" : "nothing";
}

/** True when the simulated play started an action of the seat's own. */
export function startedAnAction(sim: Simulated, play: Play): boolean {
  return sim.events.some((e) => e.type === "ActionAnnounced" && e.cardName === play.name);
}
