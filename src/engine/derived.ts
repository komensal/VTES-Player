/**
 * Derived values — never stored, always recomputed (design §7, §9.5).
 * Stealth, bleed, intercept, block eligibility, and sequencing order are
 * pure functions of the event log and current frame data, so effects like
 * Deflection's target change compose with zero bookkeeping.
 */

import type {
  ActionFrame,
  ActionId,
  ActionKind,
  CombatFoe,
  CombatFrame,
  ConditionalStatic,
  DisciplineLevel,
  GameEvent,
  GameState,
  MinionId,
  MinionState,
  PermanentInPlay,
  PermanentStatics,
  PlayCostCardType,
  PlayCostMod,
  ReferendumFrame,
  SeatId,
} from "./state.ts";
import type { HandlerRegistry, PlayContext } from "./handlers.ts";
import type { LegalOption } from "./options.ts";
// No `getMinion` here on purpose: a derived read must be TOTAL. Everything
// in this module is asked about a minion that may have left play mid-action
// or mid-combat, and a throw from here surfaces as a game that cannot be
// answered rather than as an error anyone can act on.
import { TITLE_VOTES, canUseCombatManeuver, findMinion, getSeat, isBlackHand, isInfernal, isReady, mustHunt, vampirePath } from "./state.ts";

/** Printed named Blood Brother circles in the card database. A named circle
 * is distinct from a singleton even if a singleton vampire has that name. */
export const BLOOD_BROTHER_CIRCLES = ["Budapest", "Chicago", "Kiev", "Mexico City", "Torrance"] as const;

/** Every vampire without a printed circle has its own distinct circle.
 * The special choice on New Blood only applies while controlled/in play. */
/** The ways `minion` could play a combat card out of `source`'s ash heap as
 *  if from hand (Spiritual Guidance, Reality Mirror). `anyDiscipline`: a
 *  missing required Discipline counts as held at basic, one at a time. */
export function ashCombatOptions(ctx: PlayContext, source: SeatId, minion: MinionId, anyDiscipline: boolean): LegalOption[] {
  const m = findMinion(ctx.state, minion);
  if (!m) return [];
  const out = new Map<string, LegalOption>();
  for (const c of getSeat(ctx.state, source).ashHeap ?? []) {
    const h = ctx.registry[c.name];
    if (!h?.isCombatCard || c.name === "Spiritual Guidance" || c.name === "Reality Mirror") continue;
    const add = () => {
      for (const o of h.options(c, ctx)) {
        if (o.kind === "playCard" && o.minion === minion) out.set(o.id, o);
      }
    };
    add();
    if (!anyDiscipline) continue;
    const needed = new Set([...(h.requiresDisciplines?.("basic") ?? []), ...(h.requiresDisciplines?.("superior") ?? [])]);
    const own = m.disciplines;
    for (const d of needed) {
      if (!own || own[d] !== undefined) continue;
      m.disciplines = { ...own, [d]: "basic" };
      try { add(); } finally { m.disciplines = own; }
    }
  }
  return [...out.values()];
}

export function vampireCircle(m: MinionState, inPlay = true): string {
  return (inPlay ? m.chosenCircle : undefined) ??
    (m.printedCircle ? `named:${m.printedCircle}` : `individual:${m.id}`);
}

/** Scarce penalty on moving this vampire out during its controller's
 * influence phase. Controlled vampires in torpor count; allies and cards
 * out of play (including contested minions) do not. */
export function scarcePenalty(state: GameState, seat: SeatId, m: MinionState): number {
  if (!m.scarce || m.kind !== "vampire" || m.clan === null) return 0;
  const controller = state.seats.find((s) => s.id === seat);
  return 3 * (controller?.minions.filter((other) => other.kind === "vampire" && other.clan === m.clan).length ?? 0);
}

/** Expected pool burn for a move out during the controller's influence phase. */
export function influenceMovePoolBurn(state: GameState, seat: SeatId, m: MinionState): number {
  return scarcePenalty(state, seat, m) + state.seats.reduce(
    (total, s) => total + s.permanents.reduce((sum, p) => sum + (p.statics.influenceOutPoolTax ?? 0), 0), 0,
  );
}

/**
 * A vampire's capacity, including cards that raise it (the Discipline
 * master cards: "+1 level of Celerity and +1 capacity").
 *
 * Capacity is three things at once (p. 11): the blood maximum, the pool a
 * Methuselah must invest to gain control, and the older/younger comparison.
 * Every one of those must read THIS, not the printed `capacity` field —
 * which stays as the printed value, like `MinionState.strength` does.
 */
export function capacityOf(m: MinionState): number {
  let capacity = Math.max(1, m.capacity + (m.permanentCapacityDelta ?? 0) - (m.capacityDrain ?? 0));
  // Banishment/Lay Low: "Cards on the banished vampire that change their
  // capacity do not apply while uncontrolled" (PIB 20140122 / TOM 19951209).
  if (!m.attachmentsOutOfPlay) {
    for (const p of m.attached) {
      capacity += p.statics.capacityBonus ?? 0;
      // "If the prince is Tremere, his or her capacity increases by 1" (the
      // Praxis Seizure riders) — conditional on the BEARER, so it is read here
      // where the bearer is in hand, never folded at entry. A contested title
      // card leaves `attached` entirely (p. 17), so a contest switches this off
      // with no code of its own. docs/title-riders-design.md §2
      const ifClan = p.statics.capacityBonusIfClan;
      if (ifClan !== undefined && m.clan === ifClan.clan) capacity += ifClan.amount;
    }
  }
  // Orun: considered larger only while ANOTHER Methuselah's card is in play.
  capacity += m.orunBoost ?? 0;
  capacity += m.actionCapacityBonus ?? 0;
  if (m.capacityCeiling !== undefined) capacity = Math.min(capacity, m.capacityCeiling);
  // "…decreases by 2 (to a minimum of 1)" (Barrenness): additions and
  // subtractions are all applied BEFORE the minimum [ANK 20180719-1].
  return Math.max(1, capacity);
}

/** Printed sterile, or a card on the vampire that makes it so (Barrenness)
 *  — derived on every read, so burning the card lifts it. */
export function isSterile(m: MinionState): boolean {
  if (m.sterile === true) return true;
  return !m.attachmentsOutOfPlay && m.attached.some((p) => p.statics.makesBearerSterile === true);
}

/**
 * Can this minion actually gain blood (or, for an ally, life)?
 *
 * p. 6: "A vampire cannot have more blood than their capacity; **if an
 * effect puts more blood on them than their capacity allows, the excess
 * is always moved to the blood bank immediately.**" So blood added to a
 * full minion is not stored anywhere — it is simply gone.
 *
 * THE POINT OF THE HELPER IS THE OPTION LIST. An effect whose whole
 * content is "gain N blood" does nothing at all for a full minion, and
 * offering it invites a player to spend a transfer, a lock, or a pool
 * counter for nothing — which is exactly what an owner playtest found
 * (docs/futile-options-design.md). Asked in one place so a seventh site
 * cannot quietly disagree with the other six.
 *
 * Deliberately NOT used to gate an action that merely *includes* a blood
 * gain (a hunt still triggers `onHuntSuccess` cards, so a full vampire
 * hunting is a legal if unusual play).
 */
export function canGainBlood(m: MinionState): boolean {
  return m.blood < capacityOf(m);
}

/**
 * "While \<this vampire\> is ready, zombies (allies and retainers) you
 * recruit or employ get +1 starting life" (Ashur-uballit).
 *
 * Read at the entry path from the tags of the card ARRIVING, because the
 * minion does not exist yet — its own self-attached entry, which is where
 * a printed sub-type lives, is emitted after `AllyEnteredPlay`.
 * docs/crypt-wave-6.md §4
 */
export function startingLifeBonus(
  state: GameState,
  seat: SeatId,
  tags: readonly string[],
): number {
  let bonus = 0;
  for (const m of getSeat(state, seat).minions) {
    if (!isReady(m)) continue;
    for (const p of m.attached) {
      const r = p.statics.recruitLifeBonus;
      // "…YOU recruit or employ": the card's controller, who is not
      // always the bearer's controller (p. 16).
      if (!r || (p.controller ?? m.controller) !== seat) continue;
      if (tags.includes(r.tag)) bonus += r.amount;
    }
  }
  return bonus;
}

/**
 * The same question for an UNCONTROLLED vampire, whose counters are
 * invested pool rather than blood (p. 6). Once the stack reaches capacity
 * the vampire can be influenced out, and every further counter "drains
 * back to the blood bank" the moment they enter play — so a transfer past
 * this point burns a pool counter for nothing.
 */
export function uncontrolledCanTakeCounters(u: {
  card: MinionState;
  counters: number;
}): boolean {
  return u.counters < capacityOf(u.card);
}

/**
 * A vampire's Disciplines, including cards that grant levels ("+1 level of
 * Celerity"): none → basic → superior, and superior is the ceiling.
 *
 * Returns the printed record untouched when nothing modifies it, so the
 * common case allocates nothing.
 */
export function disciplinesOf(m: MinionState): Record<string, DisciplineLevel> {
  return underTreaty(m, ownDisciplines(m));
}

/** Ian Forestal: may meet a Discipline requirement at basic without having it.
 *  docs/play-as-though-design.md */
export function playsMissingDisciplines(m: MinionState): boolean {
  return m.attached.some((p) => p.statics.playsMissingDisciplines === true);
}

/** The level `m` may PLAY CARDS with: its own, or basic "as though" (Ian
 *  Forestal). For requirement checks only, never for "does it have it". */
export function playLevelOf(m: MinionState, discipline: string): DisciplineLevel | undefined {
  return disciplinesOf(m)[discipline] ??
    (discipline !== "flight" && playsMissingDisciplines(m) ? "basic" : undefined);
}

/** Disciplines a minion actually HAS, rather than merely meets while
 *  playing cards as a vampire [LSJ 19980303]. AllyEntry.disciplines is the
 *  play-as-a-vampire permission used by requirement checks; stripping that
 *  record leaves real Disciplines granted by other cards in place. */
export function actualDisciplinesOf(m: MinionState): Record<string, DisciplineLevel> {
  const own: MinionState = { ...(m.kind === "ally" ? { ...m, disciplines: {} } : m) };
  delete own.asIfDisciplinesThisAction;
  return underTreaty(m, ownDisciplines(own, false));
}

/** Disciplines the minion has or may play cards as if it had, WITHOUT the
 *  borrowed basic level of Bestow Vigor-style cards — the baseline the
 *  engine compares against to see which requirement a borrow is meeting
 *  (docs/borrowed-combat-discipline-design.md). */
export function unborrowedDisciplinesOf(m: MinionState): Record<string, DisciplineLevel> {
  return underTreaty(m, ownDisciplines(m, false));
}

/** The disciplines this minion's cards let it borrow at basic. */
export function borrowedDisciplinesOf(m: MinionState): string[] {
  const barred = m.barredEquipment;
  return m.attached
    .filter((p) => !barred?.includes(p.card.id))
    .flatMap((p) => [p.statics.borrowedCombatDiscipline, p.statics.ghoulStrikeDiscipline]
      .filter((d): d is string => d !== undefined));
}

/** "Each Follower of Set is considered to have a level of Blood Sorcery
 *  equal to their level of Serpentis. Each Tremere … Serpentis equal to
 *  their level of Blood Sorcery" — lowering too [LSJ 20080205]. */
function underTreaty(m: MinionState, d: Record<string, DisciplineLevel>): Record<string, DisciplineLevel> {
  if (!m.treaty) return d;
  const pair = m.clan === "Ministry" ? ["ser", "tha"] : m.clan === "Tremere" ? ["tha", "ser"] : null;
  if (!pair) return d;
  const out = { ...d };
  const level = out[pair[0]!];
  if (level === undefined) delete out[pair[1]!];
  else out[pair[1]!] = level;
  return out;
}

function ownDisciplines(m: MinionState, withBorrowed = true): Record<string, DisciplineLevel> {
  // A vampire treated as a mortal ally cannot use Disciplines, granted
  // levels included; "as if it had" permissions still count [LSJ 20070301].
  if (m.asAlly) return { ...m.disciplines, ...(m.asIfDisciplinesThisAction ?? {}) };
  // Equipment the minion may not use right now gives nothing [RTR 20010710].
  const barred = m.barredEquipment;
  const attached = barred ? m.attached.filter((p) => !barred.includes(p.card.id)) : m.attached;
  const boosts = attached.flatMap((p) =>
    p.statics.disciplineBoost && (p.statics.boostOnlyClan === undefined || p.statics.boostOnlyClan === m.clan)
      ? [p.statics.disciplineBoost] : [],
  );
  // The same +1 level, bought with a card that is now burnt, so it sits on
  // the minion until the controller's unlock sweep clears it
  // (docs/burn-the-equipment-design.md §3).
  if (m.disciplineBoostUntilUnlock) boosts.push(m.disciplineBoostUntilUnlock);
  if (m.disciplineBoostUntilMaster) boosts.push(m.disciplineBoostUntilMaster.discipline);
  for (const p of attached) boosts.push(...(p.statics.disciplineBoosts ?? []));
  for (const p of attached) {
    if (p.statics.counterDisciplines) boosts.push(...p.statics.counterDisciplines.slice(0, p.counters ?? 0));
  }
  // "…HAS superior Celerity [CEL]" — a grant at a level, not a step up
  // (docs/discipline-granting-equipment-design.md §1).
  const grants = attached.flatMap((p) => [
    ...(p.statics.disciplineGrant ? [p.statics.disciplineGrant] : []),
    ...(p.statics.disciplineGrants ?? []),
  ]);
  for (const d of m.superiorUntilEndOfTurn ?? []) grants.push({ discipline: d, level: "superior" });
  for (const d of m.tableSuperior ?? []) grants.push({ discipline: d, level: "superior" });
  for (const [discipline, level] of Object.entries(m.asIfDisciplinesThisAction ?? {})) {
    grants.push({ discipline, level });
  }
  const raises = attached.flatMap((p) => (p.statics.disciplineRaise ? [p.statics.disciplineRaise] : []));
  // Ian Forestal: a Master: Discipline card gives him the SUPERIOR level.
  if (playsMissingDisciplines(m)) {
    for (const p of attached) {
      if (!p.tags.includes("discipline")) continue;
      for (const d of [p.statics.disciplineBoost, ...(p.statics.disciplineBoosts ?? [])]) {
        if (d) raises.push(d);
      }
    }
  }
  const borrows = withBorrowed ? borrowedDisciplinesOf(m) : [];
  if (boosts.length === 0 && grants.length === 0 && raises.length === 0 && borrows.length === 0) return m.disciplines;
  const out: Record<string, DisciplineLevel> = { ...m.disciplines };
  for (const d of boosts) {
    out[d] = out[d] === undefined ? "basic" : "superior";
  }
  // Grants apply AFTER boosts and as a floor: "+1 level" on top of a
  // granted superior has nowhere to go, and a printed superior is never
  // pushed down to a granted basic.
  for (const g of grants) {
    if (out[g.discipline] !== "superior") out[g.discipline] = g.level;
  }
  for (const d of raises) if (out[d] !== undefined) out[d] = "superior";
  // A borrowed level is BASIC and only fills a gap: it never stacks to
  // superior and never lowers a real level [ANK 20180111].
  for (const d of borrows) if (out[d] === undefined) out[d] = "basic";
  return out;
}

export function seatIndex(state: GameState, seat: SeatId): number {
  const i = state.seats.findIndex((s) => s.id === seat);
  if (i < 0) throw new Error(`unknown seat: ${seat}`);
  return i;
}

/**
 * "A Methuselah who has received a victory point since your last turn"
 * (Lextalionis). "Since your last turn means between the end of your last
 * turn and now. Your last turn does not qualify, your current turn does"
 * [LSJ 20020429] — so a point stamped on a turn later than `since`'s last
 * ENDED turn counts, and before `since` has finished a turn, any point does.
 * One helper for the terms and the play gate. docs/victory-points-design.md §6
 */
export function receivedVictoryPointSinceLastTurn(
  state: GameState,
  seat: SeatId,
  since: SeatId,
): boolean {
  const got = getSeat(state, seat).lastVictoryPointTurn;
  if (got === undefined) return false;
  const last = getSeat(state, since).lastTurnEnded;
  return last === undefined || got > last;
}

/** "A vampire who has committed diablerie since your last turn" (Rogue):
 *  the same window as the victory-point test above — "your last turn does
 *  not qualify, your current turn does" [LSJ 20020429].
 *  docs/marked-vampires-design.md §3 */
export function committedDiablerieSinceLastTurn(
  state: GameState,
  m: MinionState,
  since: SeatId,
): boolean {
  const got = m.lastDiablerieTurn;
  if (got === undefined) return false;
  const last = getSeat(state, since).lastTurnEnded;
  return last === undefined || got > last;
}

/** Next standing seat clockwise — "when your prey is ousted, the next
 *  Methuselah to your left becomes your new prey" (p. 15). */
export function preyOf(state: GameState, seat: SeatId): SeatId {
  const n = state.seats.length;
  const start = seatIndex(state, seat);
  for (let k = 1; k <= n; k++) {
    const s = state.seats[(start + k) % n];
    if (s && !s.ousted) return s.id;
  }
  return seat;
}

export function predatorOf(state: GameState, seat: SeatId): SeatId {
  const n = state.seats.length;
  const start = seatIndex(state, seat);
  for (let k = 1; k <= n; k++) {
    const s = state.seats[(start - k + n * n) % n];
    if (s && !s.ousted) return s.id;
  }
  return seat;
}

/**
 * The universal sequencing order (rulebook p. 8, design §2.1): the acting
 * Methuselah first, then the defender(s) in the given order, then every
 * other standing Methuselah clockwise from the acting seat.
 */
export function sequencingOrder(
  state: GameState,
  actingSeat: SeatId,
  defenders: SeatId[],
): SeatId[] {
  const order: SeatId[] = [actingSeat];
  for (const d of defenders) {
    if (!order.includes(d) && !getSeat(state, d).ousted) order.push(d);
  }
  const n = state.seats.length;
  const start = seatIndex(state, actingSeat);
  for (let k = 1; k < n; k++) {
    const seat = state.seats[(start + k) % n];
    if (seat && !seat.ousted && !order.includes(seat.id)) order.push(seat.id);
  }
  return order;
}

/** Every Methuselah targeted by an announced action. New multi-target frames
 *  carry the complete set; singleton frames and old saved logs fall back to
 *  their primary target. The acting seat is deliberately retained here —
 *  cards such as Vaticination target it too; block eligibility removes it.
 *  docs/directed-target-sets-design.md §2 */
export function actionTargetSeats(
  action: { target: SeatId | null; targetSeats?: SeatId[] },
): SeatId[] {
  return action.targetSeats !== undefined
    ? [...new Set(action.targetSeats)]
    : action.target === null
      ? []
      : [action.target];
}

/** Directed: only the targeted Methuselah(s) may block; undirected: prey
 *  first, then predator (rulebook p. 25). */
export function defendersFor(state: GameState, af: ActionFrame): SeatId[] {
  if (af.directed) return actionTargetSeats(af).filter((seat) => seat !== af.actingSeat);
  const base = [preyOf(state, af.actingSeat), predatorOf(state, af.actingSeat)];
  if (!burnsMadnessNetwork(state, af)) return base;
  // "…that any unlocked Malkavian (in addition to the normally eligible
  // blockers) can attempt to block."
  const extra = state.seats.filter((s) => !s.ousted && !base.includes(s.id) && s.minions.some(isNetworkBlocker));
  return [...base, ...extra.map((s) => s.id)];
}

const isNetworkBlocker = (m: MinionState): boolean => m.kind === "vampire" && m.clan === "Malkavian" && !m.locked;

/** The action burns the Madness Network (the only card a Malkavian may
 *  block "in addition"). */
export function burnsMadnessNetwork(state: GameState, af: ActionFrame): boolean {
  if (!af.targetPermanent) return false;
  const all = state.seats.flatMap((s) => [...s.permanents, ...s.minions.flatMap((m) => m.attached)]);
  return all.some((p) => p.card.id === af.targetPermanent && p.statics.madnessNetwork === true);
}

export function blockEligibleSeats(state: GameState, af: ActionFrame): SeatId[] {
  return defendersFor(state, af).filter(
    (s) => s !== af.actingSeat && !getSeat(state, s).ousted,
  );
}

/** The live contribution of one bleed-modifier event. Most events are fixed
 *  snapshots; Foreshadowing Destruction's conditional component is derived
 *  again from the current target and pool [RTR 20191031]. The limited-slot
 *  gate uses this same read, so a lost bonus stops occupying that slot. */
export function effectiveBleedModifierDelta(
  state: GameState,
  af: Pick<ActionFrame, "target">,
  event: Extract<GameEvent, { type: "BleedAmountModified" }>,
): number {
  let delta = event.delta;
  const conditional = event.conditional;
  if (conditional && af.target !== null &&
      getSeat(state, af.target).pool <= conditional.when.value) {
    delta += conditional.amount;
  }
  return delta;
}

/** Base bleed = acting minion's bleed amount, plus modifier events for
 *  this action ("all modifications … remain in effect for the duration of
 *  the action", p. 26). */
export function currentBleed(state: GameState, af: ActionFrame): number {
  // THE ACTING MINION CAN BE GONE. An ally's life is its blood (p. 11), so
  // one at 1 life that pays a card's blood cost pays with the last of
  // itself and `burnDepleted` removes it — in the middle of its own
  // action. Every other reader of `af.acting` in the engine already uses
  // `findMinion` for exactly this ("a minion can leave play at any point,
  // so read it with findMinion, not getMinion" — the lesson the combat
  // sweeps learned); this was the one that did not, and it threw out of
  // `settle`, which surfaced as a table with no buttons on it.
  //
  // A bleed with nobody doing the bleeding is worth NOTHING. The event-log
  // fold below is deliberately skipped with it: those modifiers are
  // bonuses TO a bleed, and there is no longer a bleed to add them to.
  const acting = findMinion(state, af.acting);
  if (!acting) return 0;
  const link = af.actionKind === "bleed" && af.target && acting.linkedSeats?.includes(af.target) ? 1 : 0;
  return bleedOf(state, acting, af.actionKind, af.target, af.actionId) + link;
}

/**
 * What a bleed by this minion WOULD be worth, announced right now.
 *
 * The same computation as `currentBleed`, against an announcement that has
 * not happened yet — so the option list can say what a bleed is actually
 * worth instead of leaving every reader to guess from the minion's printed
 * `bleedAmount` (docs/richer-options-design.md). The AI was doing exactly
 * that guessing, and a bleed is its most common real decision.
 *
 * Everything the calculation needs is fixed at announcement anyway (p. 25)
 * — the kind, the target, the actor — so synthesizing it is not a second
 * model. `actionId` is null, which correctly contributes nothing from the
 * event-log fold: no modifier has been played on an action that does not
 * exist.
 */
export function prospectiveBleed(
  state: GameState,
  minion: MinionState,
  target: SeatId | null,
): number {
  return bleedOf(state, minion, "bleed", target, null);
}

function bleedOf(
  state: GameState,
  acting: MinionState,
  actionKind: ActionKind,
  target: SeatId | null,
  actionId: ActionId | null,
): number {
  const af = { actionKind, target } as const;
  let bleed = acting.bleedAmount;
  const turn = state.frames.find(f => f.kind === "turn");
  if (turn?.kind === "turn") {
    bleed += (turn.bleedBonuses ?? []).filter(b => b.minion === acting.id).reduce((sum, b) => sum + b.amount, 0);
  }
  // "The chosen minion also gets +1 bleed" (Anima Gathering superior).
  bleed += chosenBonus(state, acting.id, "chosenBleed");
  // Persistent +bleed statics from attached cards (Heart of the City).
  const liveAction = actionId === null ? undefined : state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
  const noEquipment = liveAction?.kind === "action" && liveAction.noEquipmentBleed === true;
  for (const p of acting.attached) {
    if (noEquipment && p.tags.includes("equipment")) continue;
    bleed += p.statics.bleed ?? 0;
    if (p.statics.bleedPerLifeAbove !== undefined) bleed += Math.max(0, acting.blood - p.statics.bleedPerLifeAbove);
    if (p.statics.bleedPerCounter) bleed += p.counters ?? 0;
  }
  // "…this striking vampire gets +1 bleed when bleeding this minion's
  // controller" (Creeping Infection superior).
  if (actionKind === "bleed" && target) {
    for (const host of state.seats.find((s) => s.id === target)?.minions ?? []) {
      for (const p of host.attached) if (p.playedBy === acting.id && p.statics.creeping === "superior") bleed += 1;
    }
  }
  // "If you control a locked minion, Elen must bleed WITH +1 BLEED" — the
  // compulsion and the bonus are one sentence, so this reads the same
  // condition the mandatory-action gate does. Applying it while she is
  // free would be inventing text.
  if (af.actionKind === "bleed") {
    // "If you control a LOCKED MINION" — never counting HERSELF. She
    // locked at announcement (p. 25), so a check that included her would
    // be true of every bleed she ever makes, and the condition would be
    // no condition at all. The gate in `minionPhaseOptions` reads the
    // board before she locks and so agrees by construction.
    const controlsLocked = getSeat(state, acting.controller).minions.some(
      (m) => m.id !== acting.id && isReady(m) && m.locked,
    );
    for (const p of acting.attached) {
      const mb = p.statics.mustBleed;
      if (!mb) continue;
      if (mb.whileControlsLocked && !controlsLocked) continue;
      bleed += mb.bonus;
    }
  }
  // "+1 bleed for each unique equipment attached to him" (Hesha) — a
  // count over the bearer's OTHER attachments, matched by tag.
  for (const p of acting.attached) {
    const per = p.statics.bleedPerAttached;
    if (!per) continue;
    const n = acting.attached.filter(
      (q) => q.card.id !== p.card.id && per.tags.every((t) => q.tags.includes(t)),
    ).length;
    bleed += per.amount * n;
  }
  // "+N bleed AGAINST YOUR PREY" (Tier of Souls) — "your" is the card's
  // controller, which is not always the bearer's
  // (docs/action-attachments-design.md §3).
  if (af.actionKind === "bleed" && af.target !== null) {
    for (const p of acting.attached) {
      const n = p.statics.bleedAgainstPrey;
      if (!n) continue;
      if (af.target === preyOf(state, p.controller ?? acting.controller)) bleed += n;
    }
  }
  // "+1 bleed against the burned vampire's controller" (Draught of the Soul)
  // — the Methuselah was recorded on the entry when the card went on.
  if (af.actionKind === "bleed" && af.target !== null) {
    for (const p of acting.attached) {
      const n = p.statics.bleedAgainstRecordedSeat;
      if (n && p.againstSeat === af.target) bleed += n;
    }
  }
  // "…+1 bleed against your prey for each vampire in torpor they control"
  // (Blessings of the Loa).
  if (af.actionKind === "bleed" && af.target !== null && af.target === preyOf(state, acting.controller)) {
    const torpid = getSeat(state, af.target).minions.filter((m) => m.kind === "vampire" && m.inTorpor).length;
    for (const p of getSeat(state, acting.controller).permanents) {
      const q = p.statics.preyTorporBleed;
      if (q && acting.clan === q.clan && capacityOf(acting) >= q.minCapacity) bleed += torpid;
    }
  }
  // "Ravnos get +1 bleed" — a clan-wide aura from a card in play.
  bleed += auraBonus(state, acting, "bleed");
  // "While your prey has 10 or fewer pool, Üresség gets +1 bleed" — a
  // crypt card's own conditional static, read against this action.
  //
  // For a PROSPECTIVE bleed there is no announcement to look up, so one is
  // synthesized from what announcing would fix (p. 25). A built-in bleed
  // plays no card, so it requires no card types, and a bleed is directed.
  const announced: Extract<GameEvent, { type: "ActionAnnounced" }> = actionId === null
    ? {
        type: "ActionAnnounced",
        actionId: "",
        seat: acting.controller,
        acting: acting.id,
        actionKind,
        target,
        directed: true,
      }
    : {
        ...((state.eventLog.find(
          (ev) => ev.type === "ActionAnnounced" && ev.actionId === actionId,
        ) as Extract<GameEvent, { type: "ActionAnnounced" }> | undefined) ?? {
          type: "ActionAnnounced" as const,
          actionId,
          seat: acting.controller,
          acting: acting.id,
          actionKind,
          directed: target !== null,
        }),
        // Redirects change the live action target, not its announcement.
        target,
      };
  bleed += conditionalStaticFor(state, announced, acting, "bleed");
  // Achilles' Heel sits on a minion controlled by the bleed's TARGET, not
  // on the actor. Only statics explicitly marked for that side are read
  // here; the target's own conditional bleed must never help its attacker.
  if (actionKind === "bleed" && target !== null) {
    for (const bearer of getSeat(state, target).minions) {
      bleed += conditionalStaticFor(state, announced, bearer, "bleed", true);
      // "The striking vampire gets +1 bleed against this minion's
      // controller" (Unholy Penance).
      for (const p of bearer.attached) {
        if (p.statics.bleedForPlayedBy && p.playedBy === acting.id) bleed += p.statics.bleedForPlayedBy;
      }
    }
  }
  // Only a real action has modifiers played on it.
  if (actionId !== null) {
    for (const ev of state.eventLog) {
      if (ev.type === "BleedAmountModified" && ev.actionId === actionId) {
        bleed += effectiveBleedModifierDelta(state, af, ev);
      }
    }
  }
  // "Vampires with capacity 4 or less get -1 bleed against you".
  if (af.actionKind === "bleed" && af.target !== null && acting.kind === "vampire") {
    bleed += bleedAuraAgainst(state, acting, af.target);
  }
  return bleed;
}

/** "Vampires with capacity 4 or less get -1 bleed against you"
 *  (Aranthebes) — an aura on the bleed TARGET's cards in play, so it is
 *  resolved here rather than through auraBonus (which keys off the acting
 *  minion alone). */
export function bleedAuraAgainst(
  state: GameState,
  acting: MinionState,
  target: SeatId,
): number {
  let total = 0;
  for (const p of getSeat(state, target).permanents) {
    const aura = p.aura;
    if (!aura?.bleedAgainstController) continue;
    if (aura.requiresUnlocked && p.locked) continue;
    if ((p.controller ?? target) !== target) continue;
    if (aura.clan !== undefined && acting.clan !== aura.clan) continue;
    if (aura.sect !== undefined && acting.sect !== aura.sect) continue;
    if (aura.maxCapacity !== undefined && capacityOf(acting) > aura.maxCapacity) continue;
    total += aura.bleedAgainstController;
  }
  // "Assamites get +1 bleed against you" (Hafsa) — on the ready vampire
  // herself rather than on a card in play.
  for (const m of getSeat(state, target).minions) {
    if (!isReady(m)) continue;
    for (const p of m.attached) {
      const c = p.statics.clanBleedsController;
      if (c && acting.clan === c.clan) total += c.amount;
    }
  }
  return total;
}

/**
 * Physical hand cards plus replacements still waiting to be drawn. ANK
 * 20180318: both occupy hand-size slots, cumulatively with every hand-size
 * bonus or penalty; pending replacements do NOT change `handSizeOf` itself.
 */
export function cardsTowardHandSize(state: GameState, seatId: SeatId): number {
  const seat = getSeat(state, seatId);
  let count = seat.hand.length + seat.delayedDraws +
    (seat.delayedDrawsDiscard ?? 0) + (seat.delayedDrawsMaster ?? 0) +
    (seat.heldMinionDraws ?? 0);
  count += (state.drawWhenLeavesPlay ?? []).filter((draw) => draw.seat === seatId).length;
  count += (state.drawWhenCondition ?? []).filter((draw) => draw.seat === seatId).length;
  for (const frame of state.frames) {
    if (frame.kind === "turn") {
      count += (frame.drawAfterTurn ?? []).filter((seat) => seat === seatId).length;
    } else if (frame.kind === "action") {
      count += frame.drawAfter.filter((seat) => seat === seatId).length;
      count += (frame.drawAfterWeakened ?? []).filter((seat) => seat === seatId).length;
    } else if (frame.kind === "combat") {
      count += (frame.drawAfterCombat ?? []).filter((seat) => seat === seatId).length;
    } else if (frame.kind === "cardPlay") {
      // The other held kinds are already represented by a seat/game/frame
      // queue above. These three exist only on the card-play frame.
      if (frame.seat === seatId &&
          (frame.heldReplacement?.kind === "afterResolve" ||
           frame.heldReplacement?.kind === "asPlayedReveal" ||
           frame.heldReplacement?.kind === "ownAction")) count++;
    } else if (frame.kind === "choice" && frame.seat === seatId &&
        (frame.key === "drawFrom" || frame.key === "selfRedraw")) {
      // A redirected replacement is still pending until its source is chosen.
      count++;
    }
  }
  return count;
}

/** Hand size = 7 + statics from cards in play (p. 7). */
export function handSizeOf(state: GameState, seatId: SeatId): number {
  let size = 7 - (getSeat(state, seatId).handSizeUntilUnlock ?? 0) + (getSeat(state, seatId).handSizeGained ?? 0);
  for (const p of getSeat(state, seatId).permanents) {
    size += p.statics.handSize ?? 0;
    // "+1 hand size for each counter on this card" (Visit from the
    // Capuchin) — moves with the counters (docs/counter-sinks-design.md).
    if (p.statics.handSizePerCounter) size += p.counters ?? 0;
  }
  // "EACH Methuselah gets +2 hand size for each victory point he or she
  // has" (The Bitter and Sweet Story) — one card in play, read by every
  // seat, against THEIR OWN victory points. The loop above sees only this
  // seat's own permanents, which is right for every other hand-size
  // static and wrong for this one (docs/events-design.md §2).
  for (const s of state.seats) {
    if (s.ousted) continue;
    for (const m of s.minions) {
      for (const p of m.attached) {
        const above = p.statics.tableHandSizeAboveCapacity;
        if (above !== undefined) {
          size += getSeat(state, seatId).minions.filter((x) => isReady(x) && x.kind === "vampire" && capacityOf(x) > above).length;
        }
        const prey = p.statics.preyHandSizeIfSect;
        if (prey && s.id !== seatId && isReady(m) && preyOf(state, s.id) === seatId &&
            getSeat(state, seatId).minions.some((x) => isReady(x) && x.kind === "vampire" && x.sect === prey.sect)) {
          size += prey.amount;
        }
      }
    }
  }
  for (const s of state.seats) {
    for (const p of s.permanents) {
      if (p.statics.handSizeFor?.seats.includes(seatId)) size += p.statics.handSizeFor.amount;
    }
  }
  const vps = getSeat(state, seatId).victoryPoints;
  if (vps > 0) {
    for (const s of state.seats) {
      for (const p of s.permanents) {
        size += (p.statics.handSizePerVictoryPointAll ?? 0) * vps;
      }
    }
  }
  // "While Carmelita is ready, you get +1 hand size" — a crypt card's own
  // text, which rides on the MINION rather than at seat level, and is
  // conditional on board state that moves under it (Khin Aye's compares
  // the predator's ready minions to yours). Asked with no action, so a
  // static carrying an action condition correctly contributes nothing
  // (docs/crypt-wave-1.md §2).
  for (const m of getSeat(state, seatId).minions) {
    // A flat "+N hand size" printed on a vampire or its equipment (The
    // Capuchin, Shaal Fragment) — printed without "while ready".
    for (const p of m.attached) {
      size += p.statics.handSize ?? 0;
      if (p.statics.handSizePerOwnCounter) size += p.counters ?? 0;
    }
    if (!isReady(m)) {
      // Printed without "while ready": the passive works in torpor too.
      for (const p of m.attached) {
        for (const c of p.statics.conditional ?? []) {
          if (c.activeInTorpor && c.handSize !== undefined && conditionHolds(c, null, m, state)) {
            size += c.handSize;
          }
        }
      }
      continue;
    }
    size += conditionalStaticNoAction(state, m, "handSize");
    // "+1 hand size for each counter on this card, while this vampire is
    // ready" (Hourglass of the Mind [TEM]) — attached to the minion, so it
    // is not a seat permanent, and gated on the bearer being ready.
    for (const p of m.attached) {
      if (p.statics.handSizePerCounter) size += p.counters ?? 0;
      if (p.statics.handSizePerLocation) {
        size += p.statics.handSizePerLocation *
          getSeat(state, seatId).permanents.filter((x) => x.tags.includes("location")).length;
      }
    }
  }
  // "While the employer is in combat, the opposing minion's controller
  // gets −1 hand size" (Raptor superior) — DERIVED from the live combat,
  // never stored, so it lifts by itself whichever way the combat ended
  // (docs/retainer-wave-design.md §1).
  for (const s of opposingCombatStatics(state, seatId)) {
    size -= s.opposingHandSizePenalty ?? 0;
  }
  // "+2 hand size until the end of the turn" (Dreams of the Sphinx) and
  // "this combat, you get +1 hand size" (Rage of Apedemak): a bonus held
  // on the frame whose lifetime it shares, so the frame going away IS the
  // expiry — the same derivation, for the same reason
  // (docs/temporary-hand-size-design.md §2).
  for (const f of state.frames) {
    if (f.kind !== "turn" && f.kind !== "combat" && f.kind !== "action") continue;
    for (const g of f.handSizeBonus ?? []) {
      if (g.seat === seatId) size += g.amount;
    }
  }
  return size;
}

/**
 * Statics radiated at `seatId` by a retainer on the OTHER combatant of a
 * live combat — the derivation both of §1's cards share.
 *
 * Nothing is stored and nothing is cleared: a combat can end by a strike,
 * by a card, by a combatant leaving play or by the frame popping from
 * three sites, and a flag that has to be cleaned up at all of them is a
 * flag that will one day survive one of them.
 */
/**
 * The minion on the other side of the live combat from `minionId`, or
 * null when they are not fighting.
 *
 * Read on demand rather than stored, for the reason
 * `docs/retainer-wave-design.md` §1 gives: a combat ends four different
 * ways, and anything that has to be cleaned up at all of them will one
 * day survive one of them.
 */
export function opposingCombatantOf(
  state: GameState,
  minionId: MinionId,
): MinionState | null {
  for (const f of state.frames) {
    if (f.kind !== "combat") continue;
    if (f.acting === minionId) return findMinion(state, f.opposing);
    if (f.opposing === minionId) return findMinion(state, f.acting);
  }
  return null;
}

/** Does `foe` satisfy a vampire ability's filter, read against `bearer`? */
export function foeMatches(bearer: MinionState, foe: MinionState, f: CombatFoe): boolean {
  if (f.kind !== undefined && foe.kind !== f.kind) return false;
  if (f.clans !== undefined && (foe.clan === null || !f.clans.includes(foe.clan))) return false;
  if (f.tag !== undefined && !minionHasTag(foe, f.tag)) return false;
  if (f.titled === true && foe.title === null) return false;
  if (f.sect !== undefined && (foe.kind !== "vampire" || foe.sect !== f.sect)) return false;
  if (f.maxCapacity !== undefined && capacityOf(foe) > f.maxCapacity) return false;
  // Age compares vampires only (p. 5): an ally is neither older nor younger.
  if (f.younger === true && !(foe.kind === "vampire" && capacityOf(foe) < capacityOf(bearer))) return false;
  if (f.older === true && !(foe.kind === "vampire" && capacityOf(foe) > capacityOf(bearer))) return false;
  return true;
}

/** "The opposing minion cannot strike: dodge / combat ends this round",
 *  and the first-round bar a combatant's own text sets (Gabi). */
export function strikeBarredThisRound(
  cf: CombatFrame, side: "acting" | "opposing", kind: "dodge" | "combatEnds", foe: MinionState | null,
): boolean {
  if (cf.roundStrikeBar?.[side].includes(kind)) return true;
  if (kind === "dodge" && cf.round === 1 && cf.noDodgeFirstRound?.[side]) return true;
  return kind === "dodge" && cf.round === 1 &&
    !!foe?.attached.some((p) => p.statics.opposingNoDodgeFirstRound);
}

/** "Cannot strike: combat ends" — from either combatant's cards in play. */
export function combatEndsBarred(me: MinionState, opponent: MinionState): boolean {
  if (me.attached.some((p) => p.statics.cannotStrikeCombatEnds)) return true;
  return opponent.attached.some((p) => {
    const bar = p.statics.opposingCannotCombatEnds;
    if (bar === undefined || bar === false) return false;
    if (bar === true) return true;
    if ("clans" in bar) return me.clan !== null && bar.clans.includes(me.clan);
    // "YOUR corruption counters" is the CARD's controller (p. 16).
    return p.controller !== undefined && (me.corruption?.[p.controller] ?? 0) > 0;
  });
}

/**
 * "\<Clan\> get +N strength in combat with \<this vampire\>" (Kevin
 * Jackson's second half) — a bonus a combatant grants to whoever is
 * fighting them, which is the mirror of every other static here.
 */
export function opposingGrantedStrength(state: GameState, m: MinionState): number {
  const foe = opposingCombatantOf(state, m.id);
  if (!foe) return 0;
  let total = 0;
  for (const p of foe.attached) {
    const g = p.statics.opposingStrengthBonus;
    if (!g) continue;
    if (g.clan !== undefined && m.clan !== g.clan) continue;
    // "OLDER vampires get +1 strength in combat with Basil".
    if (g.older && (m.kind !== "vampire" || capacityOf(m) <= capacityOf(foe))) continue;
    if (g.titled && (m.kind !== "vampire" || m.title === null)) continue;
    if (g.notSect !== undefined && (m.kind !== "vampire" || m.sect === g.notSect)) continue;
    total += g.amount;
  }
  return total;
}

/**
 * A combatant's strength as a hand strike reads it this round — printed
 * strength plus everything that moves it. ONE place, read by the engine when
 * a strike resolves AND by the screen, so the number a player sees is the
 * number the damage is dealt with.
 */
export function combatStrikeStrength(state: GameState, cf: CombatFrame, side: "acting" | "opposing"): number {
  const minion = findMinion(state, side === "acting" ? cf.acting : cf.opposing);
  if (!minion) return 0;
  // Torn Signpost sets BASE strength (it can reduce Rock Cat's 3 to 2
  // [PIB 20130303]); every separate +X strength effect then adds to it
  // [LSJ 20100813]. Keep those two layers separate: an override must not
  // erase attached, aura, conditional or opposing-minion bonuses.
  let base = minion.strength;
  // Erosion: "gets a strength of 0" resets the base [LSJ 19971211-2].
  for (const p of minion.attached) if (p.statics.baseStrengthReset !== undefined) base = p.statics.baseStrengthReset;
  if (minion.attached.some((p) => p.statics.strengthPerLife)) base += minion.blood;
  let additive = 0;
  for (const p of minion.attached) additive += p.statics.strength ?? 0;
  // Cards in play that radiate strength onto a clan (Gangrel Revel).
  additive += auraBonus(state, minion, "strength");
  // "While you have the Edge, Anxo gets +1 strength" — a crypt card's
  // conditional static. Read with NO action: a combat can outlive the
  // action that started it (a rush pushes it after the frame pops),
  // so only board conditions are meaningful here.
  additive += conditionalStaticNoAction(state, minion, "strength");
  // "Brujah get +1 strength in combat with him" (Kevin Jackson) — a
  // bonus granted by the OTHER combatant, read off the live frame.
  additive += opposingGrantedStrength(state, minion);
  additive += minion.strengthUntilUnlock ?? 0;
  return (
    (cf.strengthOverride?.[side] ?? base) +
    additive +
    (cf.strengthBonus?.[side] ?? 0) +
    (cf.strengthBonusRound?.[side] ?? 0) +
    (minion.attached.some((p) => p.statics.strengthFromPrevRoundDamage) ? cf.damagePrevRound?.[side] ?? 0 : 0) +
    (cf.strikeRound === "normal" ? cf.strengthBonusInitial?.[side] ?? 0 : 0) +
    (cf.strengthBonusStrike?.[side] ?? 0) +
    (cf.strengthBonusPerRound ?? [])
      .filter((rider) => rider.side === side)
      .reduce((sum, rider) => sum + rider.amount * Math.max(0, cf.round - rider.startRound + 1), 0)
  );
}

export function opposingCombatStatics(
  state: GameState,
  seatId: SeatId,
): PermanentStatics[] {
  const out: PermanentStatics[] = [];
  for (const f of state.frames) {
    if (f.kind !== "combat") continue;
    for (const [me, foe] of [
      [f.acting, f.opposing],
      [f.opposing, f.acting],
    ] as const) {
      const victim = findMinion(state, me);
      const bearer = findMinion(state, foe);
      // "The OPPOSING minion's controller" — the seat, not the minion.
      if (!victim || !bearer || victim.controller !== seatId) continue;
      if (bearer.controller === seatId) continue; // both sides one seat: vacuous
      for (const p of bearer.attached) {
        if (p.statics.revealsOpposingHand || p.statics.opposingHandSizePenalty) {
          out.push(p.statics);
        }
      }
    }
  }
  return out;
}

/**
 * Whose hands `viewer` may read, beyond their own — "the opposing
 * minion's controller plays with an OPEN HAND" (Owl Companion).
 * docs/retainer-wave-design.md §1
 */
export function openHandsFor(state: GameState, viewer: SeatId): SeatId[] {
  const out: SeatId[] = [];
  // A viewer who holds no seat sees nobody's hand — which is not an edge
  // case but the SPECTATOR view (docs/lobby-design.md §10): `redactFor` is
  // asked to mask to nobody, and both rules below are keyed on the viewer
  // controlling something. Without this, masking to nobody throws in
  // `getSeat`, and "mask to nobody" is the one call that has to be total.
  if (!state.seats.some((s) => s.id === viewer)) return out;
  // "Your prey plays with an open hand" (Revelations superior) — a card in
  // play rather than a combat, so it is not bounded by a frame; but "prey"
  // is derived on every read, so an oust that changes who your prey is
  // moves the effect with no bookkeeping.
  // docs/last-buildable-design.md §2
  for (const p of getSeat(state, viewer).permanents) {
    if (p.statics.opensPreyHand) out.push(preyOf(state, viewer));
  }
  // "…plays with an open hand for the remainder of combat" (Aura Reading) —
  // open to the whole table, for as long as the combat frame lives.
  for (const f of state.frames) {
    if (f.kind !== "combat") continue;
    for (const open of f.openHandSeats ?? []) {
      if (open !== viewer && !out.includes(open)) out.push(open);
    }
  }
  // "If this minion blocks the chosen minion, their controller plays with an
  // open hand during the resulting combat" (Divine Sign [NEC]): the BLOCKED
  // (chosen) minion's controller, open to the table (rules-judge: whose hand
  // SURE; table-wide rests on LSJ 20090713 Owl Companion, UNSURE).
  for (const f of state.frames) {
    if (f.kind !== "combat" || !f.fromBlock) continue;
    const base = f.roleBase ?? f;
    const blocker = findMinion(state, base.opposing);
    const blocked = findMinion(state, base.acting);
    if (!blocker || !blocked) continue;
    if (blocker.attached.some((p) => p.statics.openHandWhenBlockingChosen && p.chosenMinion === blocked.id) &&
        blocked.controller !== viewer && !out.includes(blocked.controller)) {
      out.push(blocked.controller);
    }
  }
  for (const s of state.seats) {
    if (s.id === viewer || s.ousted) continue;
    const open = opposingCombatStatics(state, s.id).some(
      (st) => st.revealsOpposingHand,
    );
    if (!open) continue;
    // …and it is open to the RETAINER's controller, not to the table.
    for (const f of state.frames) {
      if (f.kind !== "combat") continue;
      for (const [me, foe] of [
        [f.acting, f.opposing],
        [f.opposing, f.acting],
      ] as const) {
        const victim = findMinion(state, me);
        const bearer = findMinion(state, foe);
        if (!victim || !bearer || victim.controller !== s.id) continue;
        if (bearer.controller !== viewer) continue;
        if (bearer.attached.some((p) => p.statics.revealsOpposingHand)) {
          out.push(s.id);
        }
      }
    }
  }
  return out;
}

/**
 * Bonus a minion picks up from *other* cards in play that radiate onto it
 * ("Gangrel you control get +1 strength", "Assamites get +1 stealth when
 * bleeding") — as opposed to statics on cards attached to the minion
 * itself. Every seat's cards in play are scanned; a "controller"-scoped
 * aura only reaches minions of the seat controlling that card.
 */
export function auraBonus(
  state: GameState,
  minion: MinionState,
  key:
    | "strength"
    | "stealth"
    | "bleedStealth"
    | "huntStealth"
    | "defaultHuntStealth"
    | "maneuverPerCombat"
    | "politicalStealth"
    | "bleed"
    | "hunt"
    | "votes",
): number {
  let total = 0;
  const apply = (entry: PermanentInPlay, holder: SeatId, bearer?: MinionState): void => {
    const controller = entry.controller ?? holder;
    // A card may print more than one aura clause with different filters
    // (New Carthage) — `auras` is additive with the singular `aura`, so
    // every existing card reads exactly as before.
    for (const aura of [...(entry.aura ? [entry.aura] : []), ...(entry.auras ?? [])]) {
      if (aura.scope === "controller" && minion.controller !== controller) continue;
      if (aura.tag !== undefined && !minionHasTag(minion, aura.tag)) continue;
      if (aura.whileBearerReady && !(bearer && isReady(bearer))) continue;
      if (aura.clan !== undefined && minion.clan !== aura.clan &&
          !(aura.orAllyTag !== undefined && minion.kind === "ally" &&
            minion.attached.some((p) => p.tags.includes(aura.orAllyTag!)))) continue;
      if (aura.sect !== undefined && minion.sect !== aura.sect) continue;
      if (aura.blackHand && !isBlackHand(minion)) continue;
      if (aura.titledOnly && minion.title === null) continue;
      if (aura.untitledOnly && minion.title !== null) continue;
      // "PRIMOGEN … get one less vote" — one named title.
      if (aura.title !== undefined && minion.title !== aura.title) continue;
      // "WHILE your prey controls a vampire in torpor" (Raising the
      // Portcullis) — the first aura condition that reads another seat's
      // board, derived on every read so nothing has to notice when it
      // stops holding (docs/opposing-statics-design.md §3).
      if (aura.whilePreyHasTorporVampire) {
        const prey = getSeat(state, preyOf(state, controller));
        if (!prey.minions.some((m) => m.kind === "vampire" && m.inTorpor)) continue;
      }
      const times = aura.perAttached === undefined ? 1 : minion.attached.filter((p) => p.card.name === aura.perAttached).length;
      total += (aura[key] ?? 0) * times;
    }
  };
  for (const seat of state.seats) {
    for (const p of seat.permanents) apply(p, seat.id);
    for (const m of seat.minions) {
      for (const p of m.attached) apply(p, m.controller, m);
    }
  }
  return total;
}

/**
 * Blood gained by a successful hunt: 1 by default (p. 21), plus any
 * "+N hunt" aura ("Sabbat vampires you control get +1 hunt", The Hungry
 * Coyote). The bonus is a TRAIT of the minion, not of the action, so it
 * applies to every hunt they make. docs/blood-locations-design.md §4
 */
/**
 * How much a cost source can pay right now: its counters, or — for a FLAT
 * source (The Line) — its fixed amount, which no counter count limits.
 *
 * ONE read for the OFFER (`paymentSplits`) and the SPEND
 * (`spendCostCounters`): the two used to read `entry.counters` separately, and
 * a flat source makes that a question with two answers.
 * docs/stealable-locations-design.md §2
 */
export function costSourceAvailable(entry: PermanentInPlay): number {
  const src = entry.costSource;
  if (!src) return 0;
  return src.flat ?? entry.counters ?? 0;
}

/** The cards on a minion whose counters may pay for a card requiring one of
 *  these Disciplines (Fatuus Mastery, docs/fatuus-mastery-design.md). */
export function counterFunds(
  minion: MinionState,
  requires: readonly string[],
): Array<{ cardId: string; counters: number }> {
  return minion.attached
    .filter((e) => e.statics.countersPayRequiring !== undefined &&
      requires.includes(e.statics.countersPayRequiring) && (e.counters ?? 0) > 0)
    .map((e) => ({ cardId: e.card.id, counters: e.counters ?? 0 }));
}

export function huntAmountFor(state: GameState, minion: MinionState): number {
  // "A vampire with a disease counter cannot gain blood by hunting"
  // (Vampiric Disease, 102088).
  if ((minion.counters?.["disease"] ?? 0) > 0) return 0;
  // "…gain enough blood from the blood bank to reach FULL CAPACITY" (Festivo
  // dello Estinto). It answers the same question with a different shape, so
  // it is folded HERE rather than bolted onto the hunt payout: every reader
  // of the hunt amount — the option label, `huntGain`, the AI — gets the
  // right number without knowing this card exists.
  // docs/hunt-payouts-design.md §3
  //
  // Two sources for the BONUS, and they are different questions: an AURA
  // radiates onto other minions ("Sabbat vampires you control get +1 hunt"),
  // while a STATIC sits on a card attached to this minion and applies to it
  // alone (Aaron's Feeding Razor). Equipment cannot use the aura — an
  // unfiltered one would feed every minion at the table.
  const base = 1 + huntBonusOf(state, minion);
  // The fill and a "+N hunt" are two effects both saying "gains blood", so
  // the LARGER wins rather than one silently replacing the other.
  if (auraFillsHunt(state, minion)) {
    return Math.max(base, capacityOf(minion) - minion.blood);
  }
  return base;
}

/**
 * The minion's own "+N hunt" — aura plus attached statics — WITHOUT the
 * printed 1 and without Festivo's fill. `payHunt` adds it to whatever the
 * hunt prints (1 for the basic hunt, 3 for Psychophagia), because "the hunt
 * bonus applies to non-standard hunt actions" [RTR 20030519].
 * docs/hunt-success-design.md §1
 */
export function huntBonusOf(state: GameState, minion: MinionState): number {
  const attached = minion.attached.reduce((n, p) => n + (p.statics.hunt ?? 0), 0);
  return auraBonus(state, minion, "hunt") + attached;
}

/** Gehenna cards in play, anywhere at the table (seat permanents and
 *  attached cards both — `seat.permanents` alone misses the attached). */
export function gehennaCardsInPlayCount(state: GameState): number {
  let n = 0;
  for (const s of state.seats) {
    for (const p of s.permanents) if (p.tags.includes("gehenna")) n++;
    for (const m of s.minions) for (const p of m.attached) if (p.tags.includes("gehenna")) n++;
  }
  return n;
}

/** "Vampires cannot hunt unless they must hunt" (Restricted Vitae) is in
 *  force — one Gehenna event, any play area. docs/hunt-success-design.md §5 */
export function huntingRestricted(state: GameState): boolean {
  return state.seats.some((s) => s.permanents.some((p) => p.statics.huntingRestricted === true));
}

/**
 * "Vampires who must hunt can steal 1 blood from a YOUNGER vampire as a Ⓓ
 * hunt action" (Restricted Vitae): who `m` may aim that hunt at.
 *
 * Ⓓ, so the target belongs to another Methuselah (p. 25); "a vampire", so
 * torpor does not exclude one; and "it can target a vampire with no blood"
 * [LSJ 20050720-2] — such a hunt simply steals nothing and fails. Once per
 * turn, as an action granted by a card in play [RBK]. §5
 */
export function stealHuntTargets(state: GameState, m: MinionState): MinionState[] {
  // Legacy of Caine: the bearer's own steal hunt, at any other vampire, with
  // no mandatory hunt and no Restricted Vitae needed (once per turn).
  if (m.attached.some((p) => p.statics.legacyStealHunt === true)) {
    if (!canRepeatAction(state, m, "stealHunt")) return [];
    return state.seats
      .filter((s) => s.id !== m.controller && !s.ousted)
      .flatMap((s) => s.minions)
      .filter((v) => v.kind === "vampire" && !untargetableBy(v, m.controller, m));
  }
  if (!huntingRestricted(state) || !mustHunt(m)) return [];
  if (!canRepeatAction(state, m, "stealHunt")) return [];
  return state.seats
    .filter((s) => s.id !== m.controller && !s.ousted)
    .flatMap((s) => s.minions)
    .filter(
      (v) =>
        v.kind === "vampire" &&
        capacityOf(v) < capacityOf(m) &&
        !untargetableBy(v, m.controller, m),
    );
}

/** "While <bearer> is ready, any <clan>'s bleed actions cost N additional
 *  blood and get +N stealth" — every Methuselah's minions of that clan. */
export function clanBleedToll(state: GameState, m: MinionState): { blood: number; stealth: number } {
  const out = { blood: 0, stealth: 0 };
  for (const s of state.seats) {
    for (const bearer of s.minions) {
      if (!isReady(bearer)) continue;
      for (const p of bearer.attached) {
        const t = p.statics.clanBleedToll;
        if (!t || m.clan !== t.clan) continue;
        out.blood += t.blood;
        out.stealth += t.stealth;
      }
    }
  }
  return out;
}

/** Does `seat` control a ready Orlando Oriundus? */
export function ownVotesDoubled(state: GameState, seat: SeatId): boolean {
  return getSeat(state, seat).minions.some((m) => isReady(m) && m.attached.some((p) => p.statics.doublesOwnVampireVotes));
}

/**
 * What announcing a bleed against `target` costs `m` in blood: "the attached
 * vampire must burn 1 additional blood to announce a bleed action against
 * you" (Tainted Vitae), where "you" is that card's controller. Charged at all
 * three announcements (basic, action card, granted) and asked by every
 * bleed's gate, so a vampire cannot announce a bleed it cannot pay for.
 * docs/hunt-success-design.md §3
 *
 * A GATE also passes `state`, adding the table's clan toll (Tryphosa), which
 * is affordability only here: it is paid at resolution, not announcement.
 */
export function bleedAnnounceTax(m: MinionState, target: SeatId | null, state?: GameState): number {
  if (target === null) return 0;
  if (state) return bleedAnnounceTax(m, target) + clanBleedToll(state, m).blood;
  // A BAR is a tax nobody can pay. "This vampire cannot bleed you" (Minor
  // Boon) rides this function because every bleed's gate already asks it —
  // the basic bleed, a bleed action card, a granted bleed — so one line
  // closes all three doors. docs/boons-design.md §4
  if (bleedBarred(m, target)) return Infinity;
  // "Bleed actions cost the attached minion +1 blood (allies cannot pay
  // blood costs)" (Condemnation: Betrayed): against ANY target, and an
  // ally has no blood to pay it with, so it is a bar.
  const flat = m.attached.reduce((n, p) => n + (p.statics.bleedActionBloodTax ?? 0), 0);
  if (flat > 0 && m.kind === "ally") return Infinity;
  return flat + m.attached.reduce((n, p) => n + (p.statics.bleedActionBloodOrLifeTax ?? 0), 0) + m.attached.reduce(
    (n, p) =>
      p.controller === target ? n + (p.statics.bleedAgainstControllerBloodTax ?? 0) : n,
    0,
  );
}

/**
 * "This vampire cannot bleed you" (Minor Boon), where "you" is the card's
 * controller — and "a bleed from this vampire cannot be redirected to you
 * either" [PIB 20130711], which is why a redirect asks this too.
 * docs/boons-design.md §4
 */
/** Turn-scoped restriction follows the minion's current controller. */
export function cannotAttemptBleed(state: GameState, minion: MinionState): boolean {
  if (minion.attached.some((p) => p.statics.cannotBleed === true)) return true;
  const turn = state.frames.find(f => f.kind === "turn");
  return turn?.kind === "turn" && (turn.cannotBleedSeats?.includes(minion.controller) ?? false);
}

/** "One bleed per minion per turn" (p. 20), unless a card on the minion
 *  grants an additional bleed that has not been used yet (Taking the Skin:
 *  Minion). The ONE read behind every "has this minion bled" gate. */
export function bleedSpent(m: MinionState): boolean {
  if (!m.bledThisTurn) return false;
  return !m.attached.some((p) => p.statics.extraBleed === true && p.extraBleedSpent !== true);
}

/** Records a bleed announcement: the first one marks the turn, a second
 *  spends the additional-bleed grant. */
export function noteBleed(m: MinionState): void {
  if (m.bledThisTurn) {
    const grant = m.attached.find((p) => p.statics.extraBleed === true && p.extraBleedSpent !== true);
    if (grant) grant.extraBleedSpent = true;
    return;
  }
  m.bledThisTurn = true;
}

export function bleedBarred(m: MinionState, target: SeatId | null): boolean {
  if (target === null) return false;
  return m.attached.some((p) => p.statics.cannotBleedController && p.controller === target);
}

/**
 * What a hunt would ACTUALLY put on this vampire — the hunt amount capped
 * by what they can still hold.
 *
 * p. 6 is the reason the cap belongs here: excess blood goes to the BLOOD
 * BANK, not to the Methuselah's pool, so hunting at capacity gains
 * nobody anything. **Zero is a real answer**, and the option stays legal
 * with it — a full vampire hunting still triggers cards that care about a
 * successful hunt, which is why the hunt is deliberately not gated by
 * `canGainBlood` (docs/futile-options-design.md).
 */
export function huntGain(state: GameState, minion: MinionState): number {
  return Math.max(0, Math.min(huntAmountFor(state, minion), capacityOf(minion) - minion.blood));
}

/**
 * The clans an action REQUIRES, for every "an action requiring <clan>"
 * reader (Cappadocian Crypt, "Mother" Anja Giovanni, Keegan). Announced
 * with a card: the card's requirement. GRANTED by a card in play: the
 * clans the grant's own sentence lists [LSJ 20080604], never the granting
 * card's icon. A built-in action requires nothing.
 * docs/granted-action-requirements-design.md §3.3
 */
export function actionRequiresClans(af: ActionFrame, registry: HandlerRegistry): string[] {
  if (af.card) return registry[af.card.instance.name]?.requiresClans?.() ?? [];
  return af.grantRequires?.clans ?? [];
}

/**
 * "…reduce its cost by N pool or blood" (Children of Stone): the discount
 * comes off whichever cost the card prints — pool first, else blood — and
 * never below zero.
 */
export function reducedPrice(
  price: { blood: number; pool: number },
  by: number,
): { blood: number; pool: number } {
  if (price.pool > 0) return { blood: price.blood, pool: Math.max(0, price.pool - by) };
  return { blood: Math.max(0, price.blood - by), pool: price.pool };
}

/**
 * Is this announced action card an EQUIP action? A card whose every mode
 * equips is one whatever the version; one with an equip mode beside other
 * modes (Children of Stone: [tha] equips, [vis] employs) is one only when
 * played in that variant [TOM 19960130].
 */
export function isEquipActionCard(
  h: { isEquipAction?: boolean; equipActionVariants?: string[] } | undefined,
  variant: string | undefined,
): boolean {
  if (!h) return false;
  if (h.isEquipAction === true) return true;
  return variant !== undefined && (h.equipActionVariants ?? []).includes(variant);
}

/**
 * The card types an action counts as, for "a political action" and
 * "recruit and employ actions" readers: the announcing card's types, plus
 * `politicalAction` for ANY political action — a type of action whatever
 * provided it (p. 24), and a card in play grants one with no card
 * announced at all. docs/granted-action-requirements-design.md §4
 */
export function actionCardTypes(af: ActionFrame, registry: HandlerRegistry): PlayCostCardType[] {
  const card = af.card;
  const types = card
    ? (() => {
        const h = registry[card.instance.name];
        const base = h?.costTypes?.(card.mode, card.params["variant"]) ?? [];
        const extra = h?.extraActionTypes?.(card.mode, card.params["variant"]) ?? [];
        return extra.length > 0 ? [...new Set([...base, ...extra])] : base;
      })()
    : [];
  return af.political && !types.includes("politicalAction")
    ? [...types, "politicalAction"]
    : types;
}

/** Inherent stealth (e.g. hunt's +1, p. 21) is emitted as a
 *  StealthModified event at announcement, so one fold covers everything.
 *  Stealth may go below 0 (p. 26). */
/**
 * Does a conditional static apply to this action, for a static sitting on
 * `bearer`? Every condition present must hold; an absent one does not
 * constrain (docs/conditional-statics-design.md §2).
 */
function conditionHolds(
  c: ConditionalStatic,
  announced: Extract<GameEvent, { type: "ActionAnnounced" }> | null,
  bearer: MinionState,
  state: GameState,
): boolean {
  // Every clause that talks about an ACTION cannot hold when there is no
  // action — `handSizeOf` asks with none. Absent clauses do not
  // constrain, so a purely board-conditioned static still applies.
  const needsAction =
    c.actionKinds !== undefined ||
    c.excludedActionKinds !== undefined ||
    c.targetReady !== undefined ||
    c.actionCardTypes !== undefined ||
    c.directedAtController !== undefined ||
    c.directedAtControlledCard !== undefined ||
    c.targetSeat !== undefined ||
    c.actionDirected !== undefined ||
    c.actingMinion !== undefined ||
    c.actingControlsGehenna !== undefined ||
    c.controller?.targetControlsClan !== undefined ||
    c.controller?.targetHasEdge !== undefined ||
    c.targetMinion !== undefined ||
    c.actionRequiresDiscipline !== undefined ||
    c.targetsLocation !== undefined ||
    c.actionRequiresSect !== undefined ||
    c.builtInOnly !== undefined ||
    c.actionPutsVampireInPlay !== undefined;
  if (c.bearerSect !== undefined && (bearer.kind !== "vampire" || bearer.sect !== c.bearerSect)) return false;
  if (c.bearerClan !== undefined && bearer.clan !== c.bearerClan) return false;
  if (c.whileMerged === true && bearer.merged !== true) return false;
  if (c.inCombat === true && !state.frames.some((f) => f.kind === "combat" &&
      (f.acting === bearer.id || f.opposing === bearer.id))) return false;
  if (needsAction && !announced) return false;
  if (announced) {
    const targetedSeats = actionTargetSeats(announced);
    const targetedPermanents = announced.targetPermanents ??
      (announced.targetPermanent ? [announced.targetPermanent] : []);
    if (c.actionRequiresSect !== undefined && !announced.cardSects?.includes(c.actionRequiresSect)) return false;
    if (c.actionKinds && !c.actionKinds.includes(announced.actionKind)) return false;
    if (c.builtInOnly && announced.cardName !== undefined) return false;
    if (c.actionPutsVampireInPlay === true && announced.putsVampireInPlay !== true) return false;
    if (c.controller?.targetHasEdge === true &&
        !(announced.directed && state.edge !== null && targetedSeats.includes(state.edge))) return false;
    if (c.targetMinion) {
      const t = announced.targetMinion ? findMinion(state, announced.targetMinion) : null;
      const f = c.targetMinion;
      if (!announced.directed || !t) return false;
      if (f.controlledByBearer && t.controller !== bearer.controller) return false;
      if (f.notBearer && t.id === bearer.id) return false;
      if (f.clans && !(t.clan !== null && f.clans.includes(t.clan))) return false;
    }
    if (c.actionRequiresDiscipline &&
        !c.actionRequiresDiscipline.some((d) => announced.cardDisciplines?.includes(d))) return false;
    if (c.targetsLocation && !(announced.directed && targetedPermanents.length > 0 &&
        state.seats.some((s) => [...s.permanents, ...s.minions.flatMap((m) => m.attached)]
          .some((p) => targetedPermanents.includes(p.card.id) && p.tags.includes("location"))))) return false;
    if (c.excludedActionKinds?.includes(announced.actionKind)) return false;
    if (c.targetReady) {
      if (!announced.directed || targetedSeats.length === 0) return false;
      const targets = state.seats.filter((s) => targetedSeats.includes(s.id) && !s.ousted);
      if (targets.length === 0) return false;
      const f = c.targetReady.minion;
      const matches = targets.some((target) => target.minions.some((m) =>
        isReady(m) &&
        (f.kind === undefined || m.kind === f.kind) &&
        (f.clans === undefined || (m.clan !== null && f.clans.includes(m.clan))) &&
        (f.sect === undefined || (m.kind === "vampire" && m.sect === f.sect)) &&
        (f.notSect === undefined || (m.kind === "vampire" && m.sect !== f.notSect)) &&
        (f.titled === undefined || (m.kind === "vampire" && (m.title !== null) === f.titled)) &&
        (f.titles === undefined || (m.kind === "vampire" && m.title !== null && f.titles.includes(m.title))) &&
        (f.minCapacity === undefined || (m.kind === "vampire" && capacityOf(m) >= f.minCapacity)),
      ));
      if (matches !== c.targetReady.exists) return false;
    }
    if (c.actionCardTypes) {
      const types = announced.cardTypes ?? [];
      if (!c.actionCardTypes.some((t) => types.includes(t))) return false;
    }
    // "…directed at their controller" includes actions aimed at a card
    // controlled by that Methuselah, not only at the Methuselah itself
    // [LSJ 20061222]. Read current control for minion/permanent targets.
    if (c.targetSeat !== undefined && !(announced.directed && targetedSeats.includes(c.targetSeat))) return false;
    // A CARD the bearer's controller controls is the target (a minion, or a
    // permanent on the table or on a minion) — never the Methuselah.
    const targetsControlledCard = (): boolean => {
      const minionTarget = announced.targetMinion !== undefined && announced.targetMinion !== null &&
        findMinion(state, announced.targetMinion)?.controller === bearer.controller;
      let permanentTarget = false;
      if (targetedPermanents.length > 0) {
        for (const seat of state.seats) {
          for (const entry of seat.permanents) {
            if (targetedPermanents.includes(entry.card.id) &&
                (entry.controller ?? seat.id) === bearer.controller) permanentTarget = true;
          }
          for (const m of seat.minions) {
            for (const entry of m.attached) {
              if (targetedPermanents.includes(entry.card.id) &&
                  (entry.controller ?? m.controller) === bearer.controller) permanentTarget = true;
            }
          }
        }
      }
      return minionTarget || permanentTarget;
    };
    if (c.directedAtController) {
      if (!announced.directed) return false;
      if (!targetedSeats.includes(bearer.controller) && !targetsControlledCard()) return false;
    }
    // "…directed at a card you control" (Durok): the Methuselah himself is
    // not a card, so a bleed against you does not count.
    if (c.directedAtControlledCard) {
      if (!announced.directed || !targetsControlledCard()) return false;
    }
    // "…during directed / undirected actions": only whether the action
    // names a seat, not which one.
    if (c.actionDirected !== undefined && announced.directed !== c.actionDirected) {
      return false;
    }
    if (c.actingControlsGehenna === true) {
      const actorSeat = (actingMinionOf(state, announced.actionId) ?? findMinion(state, announced.acting))?.controller;
      const controlsOne = state.seats.some((s) =>
        [...s.permanents, ...s.minions.flatMap((m) => m.attached)].some((p) =>
          p.tags.includes("gehenna") && (p.controller ?? s.id) === actorSeat));
      if (!controlsOne) return false;
    }
    // A condition on the ACTING minion — "against titled vampires".
    if (c.actingMinion) {
      const a = actingMinionOf(state, announced.actionId) ?? findMinion(state, announced.acting);
      const f = c.actingMinion;
      if (!a) return false;
      if (f.titled === true && a.title === null) return false;
      if (f.titled === false && a.title !== null) return false;
      if (f.clan !== undefined && a.clan !== f.clan) return false;
      if (f.clans !== undefined && (a.clan === null || !f.clans.includes(a.clan))) return false;
      if (f.sect !== undefined && (a.kind !== "vampire" || a.sect !== f.sect)) return false;
      if (f.kind !== undefined && a.kind !== f.kind) return false;
      if (f.maxCapacity !== undefined && capacityOf(a) > f.maxCapacity) return false;
      if (c.actingCircle !== undefined && vampireCircle(a) !== c.actingCircle) return false;
      if (c.targetMinionInTorpor !== undefined &&
          bearer.inTorpor !== c.targetMinionInTorpor) return false;
      // Relative to the BEARER's DERIVED capacity, so a granted point
      // counts on both sides.
      if (f.younger === true && capacityOf(a) >= capacityOf(bearer)) return false;
      if (f.older === true && capacityOf(a) <= capacityOf(bearer)) return false;
    }
    if (c.controller?.targetControlsClan) {
      if (targetedSeats.length === 0) return false;
      const clans = c.controller.targetControlsClan;
      const matches = state.seats.some((seat) => targetedSeats.includes(seat.id) &&
        seat.minions.some((m) => m.clan !== null && clans.includes(m.clan)));
      if (!matches) return false;
    }
  }
  // "The bearer with (superior) Auspex …" (Bowl of Convergence). Derived,
  // not printed: a Discipline master grants the level while it is in play
  // and takes it away again when it leaves (§2).
  if (c.bearerDiscipline) {
    const have = disciplinesOf(bearer)[c.bearerDiscipline.discipline];
    if (!have) return false;
    if (c.bearerDiscipline.level === "superior" && have !== "superior") return false;
  }
  // "…in combat with a Brujah" — read off the live combat frame, so it
  // is true exactly while the fight lasts and needs no cleanup.
  if (c.inCombatWith) {
    const foe = opposingCombatantOf(state, bearer.id);
    const f = c.inCombatWith;
    if (!foe) return false;
    if (f.titled === true && foe.title === null) return false;
    if (f.clan !== undefined && foe.clan !== f.clan) return false;
    if (f.clans !== undefined && (foe.clan === null || !f.clans.includes(foe.clan))) return false;
    if (f.sect !== undefined && (foe.kind !== "vampire" || foe.sect !== f.sect)) return false;
    if (f.kind !== undefined && foe.kind !== f.kind) return false;
    if (f.maxCapacity !== undefined && capacityOf(foe) > f.maxCapacity) return false;
    if (!foeMatches(bearer, foe, f.tag === undefined ? {} : { tag: f.tag })) return false;
    if (f.younger === true && capacityOf(foe) >= capacityOf(bearer)) return false;
    if (f.older === true && capacityOf(foe) <= capacityOf(bearer)) return false;
  }
  if (c.combatRound) {
    const cf = state.frames.find((x) => x.kind === "combat" && (x.acting === bearer.id || x.opposing === bearer.id));
    if (cf?.kind !== "combat") return false;
    if ((c.combatRound === "first") !== (cf.round === 1)) return false;
  }
  // Crypt names in game state include a group/advanced suffix used by the
  // catalog; the printed name on another card does not. A named vampire
  // can be controlled by any Methuselah and can be locked, but not torpid.
  if (c.readyNamedVampire !== undefined) {
    const printedName = (name: string): string => name.replace(/\s*\(G\d+(?:\s+ADV)?\)$/i, "");
    if (!state.seats.some((seat) => !seat.ousted && seat.minions.some((m) =>
      m.kind === "vampire" && isReady(m) && printedName(m.name) === c.readyNamedVampire,
    ))) return false;
  }
  // Board conditions, every one derived on this read.
  const cc = c.controller;
  if (cc) {
    const seat = state.seats.find((s) => s.id === bearer.controller);
    if (!seat) return false;
    if (cc.poolAtMost !== undefined && seat.pool > cc.poolAtMost) return false;
    if (cc.hasEdge === true && state.edge !== bearer.controller) return false;
    if (cc.preyControlsReadyClans !== undefined) {
      const prey = state.seats.find((s) => s.id === preyOf(state, bearer.controller));
      if (!prey?.minions.some((m) => m.kind === "vampire" && isReady(m) && m.clan !== null && cc.preyControlsReadyClans!.includes(m.clan))) return false;
    }
    if (cc.preyControlsNoReady !== undefined) {
      const prey = state.seats.find((s) => s.id === preyOf(state, bearer.controller));
      if (!prey || prey.minions.some((m) => m.kind === "vampire" && isReady(m) && m.sect === cc.preyControlsNoReady)) return false;
    }
    if (cc.controlsReadyTitle) {
      const has = seat.minions.some(
        (m) =>
          m.kind === "vampire" &&
          isReady(m) &&
          m.title !== null &&
          cc.controlsReadyTitle!.includes(m.title),
      );
      if (!has) return false;
    }
    if (cc.locations !== undefined) {
      const n = seat.permanents.filter((p) => p.tags.includes("location")).length;
      if (cc.locations === "none" && n > 0) return false;
      if (cc.locations === "some" && n === 0) return false;
    }
    if (cc.preyPoolAtMost !== undefined) {
      const prey = state.seats.find((s) => s.id === preyOf(state, bearer.controller));
      if (!prey || prey.pool > cc.preyPoolAtMost) return false;
    }
    if (cc.predatorHasMoreReadyMinions === true) {
      const pred = state.seats.find((s) => s.id === predatorOf(state, bearer.controller));
      if (!pred) return false;
      const mine = seat.minions.filter(isReady).length;
      if (pred.minions.filter(isReady).length <= mine) return false;
    }
  }
  return true;
}

/** Sum the conditional statics on `minion` that apply to this action. */
export function conditionalStatic(
  state: GameState,
  actionId: ActionId,
  minion: MinionState,
  field: "stealth" | "intercept" | "bleed" | "strength" | "votes",
  /** Din of the Damned: equipment entries contribute nothing. */
  skipEquipment = false,
): number {
  const announced = state.eventLog.find(
    (ev) => ev.type === "ActionAnnounced" && ev.actionId === actionId,
  );
  if (!announced || announced.type !== "ActionAnnounced") return 0;
  const action = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
  return conditionalStaticFor(
    state,
    action?.kind === "action" ? { ...announced, target: action.target, directed: action.directed } : announced,
    minion,
    field,
    false,
    skipEquipment,
  );
}

/**
 * The same sum against an announcement handed in rather than looked up.
 *
 * It exists so a PROSPECTIVE action can be priced — "what would this bleed
 * be worth if announced now" — without a second copy of these rules. The
 * caller synthesizes the announcement it is about to make, which is honest
 * because everything read here (kind, directedness, target, actor) is
 * fixed at announcement anyway (p. 25).
 */
export function conditionalStaticFor(
  state: GameState,
  announced: Extract<GameEvent, { type: "ActionAnnounced" }>,
  minion: MinionState,
  field: "stealth" | "intercept" | "bleed" | "strength" | "votes",
  fromBleedTarget = false,
  skipEquipment = false,
): number {
  let total = 0;
  for (const p of minion.attached) {
    if (skipEquipment && p.tags.includes("equipment")) continue;
    for (const c of p.statics.conditional ?? []) {
      if ((c.fromBleedTarget === true) !== fromBleedTarget) continue;
      if (c[field] === undefined) continue;
      if (conditionHolds(c, announced, minion, state)) total += c[field]!;
    }
  }
  return total;
}

/**
 * The same sum with NO action in sight — for traits read outside one.
 * A static carrying any action condition correctly contributes nothing
 * here (docs/crypt-wave-1.md §2).
 */
export function conditionalStaticNoAction(
  state: GameState,
  minion: MinionState,
  field: "stealth" | "intercept" | "bleed" | "strength" | "votes" | "handSize",
): number {
  let total = 0;
  for (const p of minion.attached) {
    for (const c of p.statics.conditional ?? []) {
      if (c[field] === undefined) continue;
      if (conditionHolds(c, null, minion, state)) total += c[field]!;
    }
  }
  return total;
}

export function currentStealth(state: GameState, actionId: ActionId): number {
  let stealth = 0;
  for (const ev of state.eventLog) {
    if (ev.type === "StealthModified" && ev.actionId === actionId) {
      stealth += ev.delta;
    }
  }
  // Statics on the acting minion's attached cards (an ally's own +1
  // stealth, Double Deuce) apply to its actions continuously.
  const announced = state.eventLog.find(
    (ev) => ev.type === "ActionAnnounced" && ev.actionId === actionId,
  );
  if (announced && announced.type === "ActionAnnounced") {
    // Mask of a Thousand Faces keeps the action and its modifier events, but
    // the NEW actor's inherent statics replace the original actor's.
    const acting = actingMinionOf(state, actionId) ?? findMinion(state, announced.acting);
    if (acting) {
      stealth += acting.turnStealth ?? 0;
      // "Toreador get +1 stealth" (Loup): a card in play, any Methuselah's minion.
      for (const s of state.seats) {
        for (const p of s.permanents) {
          if (p.statics.clanStealth && acting.clan === p.statics.clanStealth.clan) stealth += p.statics.clanStealth.amount;
        }
      }
      if (state.frames.some((f) => f.kind === "action" && f.actionId === actionId && f.directed)) {
        for (const p of acting.attached) stealth += p.statics.directedStealth ?? 0;
        for (const s of state.seats) {
          for (const p of s.permanents) stealth += p.statics.directedStealthAll ?? 0;
        }
      }
      for (const p of acting.attached) stealth += p.statics.stealth ?? 0;
      // "Your minions get +1 stealth on non-bleeding actions directed at your
      // prey" (Hidden Pathways).
      const frame = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
      if (frame?.kind === "action" && frame.directed && announced.actionKind !== "bleed" &&
          frame.target === preyOf(state, acting.controller)) {
        for (const s of state.seats) {
          for (const p of s.permanents) {
            if ((p.controller ?? s.id) === acting.controller) stealth += p.statics.preyDirectedStealth ?? 0;
          }
        }
      }
      // "+1 stealth when bleeding" on the bearer (Taking the Skin: Minion).
      if (announced.actionKind === "bleed") {
        stealth += clanBleedToll(state, acting).stealth;
        for (const p of acting.attached) stealth += p.statics.bleedStealth ?? 0;
      }
      if (announced.actionKind === "hunt") {
        for (const p of acting.attached) stealth += p.statics.huntStealthBearer ?? 0;
      }
      if (announced.actionKind === "bleed" && announced.target && acting.linkedSeats?.includes(announced.target)) stealth += 1;
      if (announced.actionKind === "rescue") {
        for (const p of acting.attached) stealth += p.statics.rescueStealth ?? 0;
      }
      if (acting.kind === "vampire") {
        for (const s of state.seats) {
          if (s.ousted || s.id === acting.controller) continue;
          if (acting.controller !== preyOf(state, s.id) && acting.controller !== predatorOf(state, s.id)) continue;
          for (const m of s.minions) {
            if (!isReady(m) || m.locked) continue;
            for (const p of m.attached) {
              const n = p.statics.neighbourStealthPenalty;
              if (n && capacityOf(acting) <= n.maxCapacity) stealth -= n.amount;
            }
          }
        }
      }
      // "…+1 stealth during diablerie actions" (Depravity), "−2 stealth
      // during bleed actions" (Codex) — signed, and conditioned on the
      // action (docs/conditional-statics-design.md §3).
      stealth += conditionalStatic(state, actionId, acting, "stealth");
      stealth += auraBonus(state, acting, "stealth");
      // An equip action is either an equipment card or moving equipment
      // between your own minions.
      if (announced.cardTypes?.includes("equipment") ||
          state.frames.some((f) => f.kind === "action" && f.actionId === actionId && f.equipMove)) {
        for (const m of getSeat(state, acting.controller).minions) {
          if (!isReady(m)) continue;
          for (const p of m.attached) stealth += p.statics.minionsEquipStealth ?? 0;
        }
      }
      // "Assamites get +1 stealth when bleeding" (The Khabar: Community).
      if (announced.actionKind === "bleed") {
        stealth += auraBonus(state, acting, "bleedStealth");
      }
      // "Sabbat vampires get −1 stealth during HUNT actions" (Festivo dello
      // Estinto) — written beside its sibling on purpose, and signed: this is
      // the first aura that makes an action EASIER to block.
      // docs/hunt-payouts-design.md §3
      if (announced.actionKind === "hunt") {
        stealth += auraBonus(state, acting, "huntStealth");
        // "Vampires do not get the normal +1 stealth when hunting" — the
        // rulebook's own hunt only [PIB 20120204].
        const hunt = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
        if (hunt?.kind === "action" && !hunt.card && !hunt.grantedEffect) {
          stealth += auraBonus(state, acting, "defaultHuntStealth");
        }
      }
      if (state.frames.some((f) => f.kind === "action" && f.actionId === actionId && f.political)) {
        stealth += auraBonus(state, acting, "politicalStealth");
      }
      // "Tremere get +1 stealth during actions requiring Blood Sorcery"
      // (Tremere Convocation) — read off the announcing card's mode.
      stealth += disciplineActionStealth(state, acting, announced.cardDisciplines ?? []);
    }
  }
  return stealth;
}

/** Auras that pay stealth for actions REQUIRING a discipline. */
export function disciplineActionStealth(state: GameState, minion: MinionState, required: readonly string[]): number {
  let total = 0;
  for (const seat of state.seats) {
    for (const entry of [...seat.permanents, ...seat.minions.flatMap((m) => m.attached)]) {
      const controller = entry.controller ?? seat.id;
      for (const aura of [...(entry.aura ? [entry.aura] : []), ...(entry.auras ?? [])]) {
        const d = aura.disciplineStealth;
        if (!d || !required.includes(d.discipline)) continue;
        if (aura.scope === "controller" && minion.controller !== controller) continue;
        if (aura.clan !== undefined && minion.clan !== aura.clan) continue;
        if (aura.sect !== undefined && minion.sect !== aura.sect) continue;
        total += d.amount;
      }
    }
  }
  return total;
}

/** "Vampires with any hostage counters cannot be moved to the ready
 *  region or be diablerized" (Carver's Meat Packing). The counter is one
 *  card's, but the restriction is a general one the kernel has to ask
 *  about at the leave-torpor, rescue and diablerie option sites. */
/** "<clan> … do not hunt as normal" (Week of Nightmares) — an aura that
 *  takes the hunt action away rather than modifying it. */
export function auraBlocksHunt(state: GameState, minion: MinionState): boolean {
  return auraFlag(state, minion, "cannotHunt");
}

/** "Primogen cannot attempt political actions" (Beyond Reproach) — the
 *  political sibling of `auraBlocksHunt`. Written through the shared
 *  helper rather than beside it: the pair above and below this one drifted
 *  by exactly one filter the last time they were copied. */
export function auraBlocksPolitical(state: GameState, minion: MinionState): boolean {
  return minion.attached.some((p) => p.statics.cannotActPolitical === true) ||
    auraFlag(state, minion, "cannotActPolitical");
}

/** "Sabbat vampires successfully hunting gain enough blood from the blood
 *  bank to reach full capacity" (Festivo dello Estinto) — the first POSITIVE
 *  reader of this helper, which is why it is no longer called `auraBlocks`:
 *  what it answers is "does a filtered aura set this flag for this minion",
 *  and the sect and clan filters are the whole point.
 *  docs/hunt-payouts-design.md §3 */
export function auraFillsHunt(state: GameState, minion: MinionState): boolean {
  return auraFlag(state, minion, "huntFill");
}

function auraFlag(
  state: GameState,
  minion: MinionState,
  key: "cannotHunt" | "cannotActPolitical" | "huntFill",
): boolean {
  for (const seat of state.seats) {
    for (const p of seat.permanents) {
      // `auras` is additive with the singular `aura` everywhere else
      // (New Carthage), and a bar is no different.
      for (const aura of [...(p.aura ? [p.aura] : []), ...(p.auras ?? [])]) {
        if (!aura[key]) continue;
        if (aura.scope === "controller" && minion.controller !== (p.controller ?? seat.id)) {
          continue;
        }
        if (aura.clan !== undefined && minion.clan !== aura.clan) continue;
        if (aura.sect !== undefined && minion.sect !== aura.sect) continue;
        if (aura.titledOnly && minion.title === null) continue;
      if (aura.untitledOnly && minion.title !== null) continue;
        if (aura.title !== undefined && minion.title !== aura.title) continue;
        return true;
      }
    }
  }
  return false;
}

/**
 * What "the same action" means for "…cannot perform the same action again
 * this turn" (Change of Target, Obedience, Delaying Tactics): the CARD's
 * name for an action a card from hand announced, the COPY for one a card
 * in play provides, and the `ActionKind` (with its target or equipment)
 * for the rulebook's own. A list, because one equip action can take
 * several equipment cards. docs/end-action-design.md §4a
 */
export function actionKeysOf(af: ActionFrame): string[] {
  if (af.card) return [af.card.instance.name];
  // "Actions provided by different cards in play are not the same, even if
  // the cards have the same name" [LSJ 20080725].
  if (af.grantKey !== undefined) return [af.grantKey];
  // "Actions without card can be repeated if they have different targets.
  // … if one equipment is the same, the action is the same" [ANK 20200502].
  if (af.equipMove !== undefined) return af.equipMove.map((id) => `equip:${id}`);
  if ((af.actionKind === "rescue" || af.actionKind === "diablerize") && af.targetMinion) {
    return [`${af.actionKind}:${af.targetMinion}`];
  }
  // A steal-blood hunt comes from a card, the basic hunt from the rulebook.
  if (af.actionKind === "hunt" && af.targetMinion) return ["stealHunt"];
  return [af.actionKind];
}

/** May this minion perform an action with `key` right now? Reads both the
 *  per-minion bar and the seat-wide one (Delaying Tactics). */
export function canRepeatAction(
  state: GameState,
  m: MinionState,
  key: string,
): boolean {
  if ((m.cannotRepeat ?? []).includes(key)) return false;
  return !(getSeat(state, m.controller).cannotRepeat ?? []).includes(key);
}

export function heldHostage(m: MinionState): boolean {
  return (m.counters?.["hostage"] ?? 0) > 0;
}

/** "A minion with one or more stun counters does not unlock as normal at
 *  the beginning of their controller's unlock phase" (owner ruling
 *  2026-08-31, docs/stun-design.md). Read by the unlock sweep; nothing
 *  else needs it, because a stunned minion is locked and `canAct` /
 *  `canReact` already gate on that. */
export function stunned(m: MinionState): boolean {
  return (m.counters?.["stun"] ?? 0) > 0;
}

/**
 * The printed SUB-TYPE of a minion — "wraith", "zombie", "ghoul",
 * "mortal". An ally carries its own card text into play as a SELF-attached
 * entry (`card.id === minion.id`), so its tags live there.
 *
 * Reading every attached entry would be wrong: a ghoul RETAINER employed
 * by a wraith would make the wraith a ghoul. A vampire has no self entry
 * and so has no sub-type, which is what every "non-wraith non-zombie"
 * filter wants.
 *
 * "Wraith" and "zombie" appear NOWHERE in the rulebook — like "ghoul",
 * they are printed words other cards filter on, with no rules of their
 * own. docs/wraith-zombie-design.md §1
 */
export function minionTags(m: MinionState): string[] {
  const tags = m.attached.find((e) => e.card.id === m.id)?.tags ?? [];
  // "This ally is considered a ghoul and not a mortal" (Ghouled).
  if (!m.attached.some((p) => p.statics.makesGhoul)) return tags;
  return [...tags.filter((t) => t !== "mortal" && t !== "ghoul"), "ghoul"];
}

/** Diablerie requires a ready vampire. Tajdid lifts only the Blood Curse's
 * restriction for the specified clan; it does not remove the trait or other
 * prohibitions (such as those on Humanitas and Alastor, not yet modeled). */
export function canCommitDiablerie(state: GameState, m: MinionState): boolean {
  if (m.kind !== "vampire" || !isReady(m)) return false;
  if (m.attached.some((p) => p.statics.cannotDiablerie === true)) return false;
  return m.bloodCursed !== true || (m.clan !== null &&
    (state.bloodCurseDiablerieExceptions ?? []).includes(m.clan));
}

/** Flight may be printed on the minion or granted by an attached card.
 * Older snapshots can also carry it in the discipline-like field. Do not
 * add it to disciplinesOf: Flight has no basic/superior levels. */
export function hasFlight(m: MinionState): boolean {
  return m.disciplines["flight"] !== undefined || m.attached.some((p) =>
    (p.card.id === m.id && p.tags.includes("flight")) || p.statics.grantsFlight === true,
  );
}

/** Does this minion print any of these sub-types? */
export function minionHasTag(m: MinionState, ...tags: string[]): boolean {
  const mine = minionTags(m);
  return tags.some((t) => mine.includes(t));
}

/** "Cannot use maneuvers to go to long range" (Mowgli) and "vampires opposing
 *  this minion cannot use maneuvers to go to close range" (Ysador the Foul,
 *  The Crusader Sword): read off the cards in play on every question, for the
 *  built-in maneuver, a combat card's and a weapon's alike. */
export function maneuverBarredByStatics(state: GameState, cf: CombatFrame, side: "acting" | "opposing"): boolean {
  const me = findMinion(state, cf[side]);
  if (!me) return false;
  if (cf.range === "close") return me.attached.some((p) => p.statics.cannotManeuverToLong);
  const foe = findMinion(state, cf[side === "acting" ? "opposing" : "acting"]);
  return foe?.attached.some((p) => {
    const bar = p.statics.opposingCannotManeuverToClose;
    if (bar === undefined) return false;
    // "Vampires opposing this minion with True Faith ..." (The Crusader Sword).
    if (bar.vampiresOnly && me.kind !== "vampire") return false;
    if (bar.whileBearerHas && !foe.attached.some((q) => q.card.name === bar.whileBearerHas)) return false;
    return !minionHasTag(me, ...bar.unlessTags);
  }) ?? false;
}

/** May this side use a maneuver at all right now: the frame's own bars and
 *  the statics of the cards in play. */
export function canManeuverNow(state: GameState, cf: CombatFrame, side: "acting" | "opposing"): boolean {
  return canUseCombatManeuver(cf, side) && !maneuverBarredByStatics(state, cf, side);
}

/** A possession restriction differs from a restriction on using weapons. */
export function cannotBeEquipped(m: MinionState, kind: "equipment" | "retainer", isLocation = false): boolean {
  const restriction = m.attached.find((e) => e.card.id === m.id)?.statics.cannotBeEquipped;
  if (!restriction || (isLocation && kind === "equipment" && restriction.exceptLocations)) return false;
  return kind === "equipment" || restriction.retainers === true;
}

/** Restrictions on using equipment are not restrictions on possessing it. */
export function cannotUseEquipmentEntry(m: MinionState, entry: PermanentInPlay, isEquipment: boolean, byRetainer = false): boolean {
  if (m.barredWeapon === entry.card.id) return true;
  // Erosion: a card ON the minion bars melee weapons (any weapon tagged melee).
  if (entry.tags.includes("weapon") && entry.tags.includes("melee") &&
      !m.attachmentsOutOfPlay && m.attached.some((p) => p.statics.cannotUseMeleeWeapons)) return true;
  const own = m.attached.find((p) => p.card.id === m.id)?.statics;
  return !!own && ((!!own.cannotBeEquipped && (isEquipment || entry.tags.includes("equipment")) &&
      !(own.cannotBeEquipped.exceptLocations && entry.tags.includes("location"))) ||
    (!byRetainer && !!own.cannotUseWeapons && entry.tags.includes("weapon")));
}

/** "a wraith or zombie ally you control" — the gate's whole vocabulary. */
export function isUndeadAlly(m: MinionState): boolean {
  return m.kind === "ally" && minionHasTag(m, "wraith", "zombie");
}

/**
 * The key two vampires must share for their titles to contest (p. 18),
 * or null for a title that is not unique.
 *
 * The rulebook names three different shapes of uniqueness and this is all
 * three, which is why it is a key rather than a boolean:
 *
 *  - **city titles** — "the title of prince is associated with a
 *    particular city and can be contested by another vampire who claims
 *    ANY title to the same city" (p. 39), and archbishop is ruled the
 *    same way (p. 41), with baron contested by "prince, archbishop, or
 *    baron of the same city" (p. 40). All three therefore key on the CITY
 *    alone, so a prince and a baron of one city do contest.
 *  - **justicar and Inner Circle** — "each clan's justicar and Inner
 *    Circle titles are unique … and can only be held by vampires of that
 *    clan" (p. 41): the key is the title plus the clan.
 *  - **regent** — "the title of regent is unique" (p. 42), full stop.
 *
 * "The title of primogen is not unique and cannot be contested" (p. 41),
 * and the same is said of bishop, cardinal, priscus and magaji (p. 42) —
 * those answer null and never contest.
 */
export function titleContestKey(m: MinionState): string | null {
  const claim = m.titleContest ?? (m.title === null ? null : { title: m.title, city: m.titleCity });
  if (!claim) return null;
  switch (claim.title) {
    case "prince":
    case "baron":
    case "archbishop":
      // No city printed means nothing to contest OVER — the pool has no
      // such card, but a fixture can build one and it must not collide
      // with every other untitled-city claim.
      return claim.city ? `city:${claim.city.toLowerCase()}` : null;
    case "justicar":
    case "innerCircle":
      return m.clan ? `${claim.title}:${m.clan.toLowerCase()}` : null;
    case "regent":
      return "regent";
    case "imperator":
      return "imperator";
    case "akunanseKholo":
      return "akunanseKholo";
    case "guruhiKholo":
      return "guruhiKholo";
    case "ishtarriKholo":
      return "ishtarriKholo";
    case "oseboKholo":
      return "oseboKholo";
    case "liaison":
      return "liaison";
    default:
      return null;
  }
}

/**
 * "Another copy of this ally you control" (Bone Shambler, Gravebound
 * Drone). A minion already knows its own name, so this is a QUERY over
 * state that exists rather than a new field — the same shape as game-wide
 * uniqueness reading the event log. docs/wraith-zombie-design.md §3
 */
export function otherCopies(state: GameState, self: MinionState): MinionState[] {
  const seat = state.seats.find((s) => s.id === self.controller);
  if (!seat) return [];
  return seat.minions.filter((m) => m.name === self.name && m.id !== self.id);
}

/** The LIVE minion performing this action. Mask of a Thousand Faces changes
 *  the frame, while the announcement event remains the historical record. */
export function actingMinionOf(state: GameState, actionId: ActionId): MinionState | null {
  const live = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
  if (live?.kind === "action") return findMinion(state, live.acting);
  for (let i = state.eventLog.length - 1; i >= 0; i--) {
    const ev = state.eventLog[i]!;
    if (ev.type === "ActingMinionChanged" && ev.actionId === actionId) {
      return findMinion(state, ev.to);
    }
    if (ev.type === "ActionAnnounced" && ev.actionId === actionId) {
      return findMinion(state, ev.acting);
    }
  }
  return null;
}

/**
 * Does this blocker fall under an "allies and younger vampires" clause?
 *
 * **The English "and" is a UNION.** "Allies **and** younger vampires get
 * −1 intercept" names two sets and applies to both, so a minion qualifies
 * by matching `kinds` OR by being younger than `youngerThan` — reading it
 * as an intersection would make the clause mean "younger allies", which
 * is not what any of the three cards printing it say.
 * docs/opposing-statics-design.md §1
 */
export function blockerMatchesFilter(
  blocker: MinionState,
  actor: MinionState | null,
  filter: {
    kinds?: MinionState["kind"][];
    youngerThan?: MinionId;
    capacityAtMost?: number;
    sects?: string[];
    disciplines?: string[];
    tags?: string[];
    corrupted?: boolean;
  },
): boolean {
  if (filter.corrupted && Object.values(blocker.corruption ?? {}).some((n) => n > 0)) return true;
  if ((filter.kinds ?? []).includes(blocker.kind)) return true;
  if (filter.capacityAtMost !== undefined && blocker.kind === "vampire" &&
      capacityOf(blocker) <= filter.capacityAtMost) return true;
  if ((filter.disciplines ?? []).some((discipline) => disciplinesOf(blocker)[discipline] !== undefined)) return true;
  if ((filter.tags ?? []).length > 0 && minionHasTag(blocker, ...(filter.tags ?? []))) return true;
  // "ANARCHS get −1 intercept during this action" (Fiendish Tongue) — a
  // third arm of the same union.
  if (blocker.sect !== null && (filter.sects ?? []).includes(blocker.sect)) return true;
  if (filter.youngerThan !== undefined) {
    const older = actor && actor.id === filter.youngerThan ? actor : null;
    // "Younger" compares DERIVED capacity, so a granted point counts.
    if (older && blocker.kind === "vampire" && capacityOf(blocker) < capacityOf(older)) {
      return true;
    }
  }
  return false;
}

/** Does an attempting blocker match "a Sabbat vampire / an ally / an ally
 *  or younger vampire attempts to block"? */
export function blockerFits(
  filter: { kind?: string; sect?: string; notSect?: string; allyOrYounger?: boolean; notOlder?: boolean; notTag?: string } | undefined,
  blocker: MinionState,
  actor: MinionState | null,
): boolean {
  if (!filter) return true;
  if (filter.notOlder && blocker.kind === "vampire" && actor?.kind === "vampire" && capacityOf(blocker) > capacityOf(actor)) return false;
  if (filter.kind !== undefined && blocker.kind !== filter.kind) return false;
  if (filter.sect !== undefined && blocker.sect !== filter.sect) return false;
  if (filter.notSect !== undefined && blocker.kind === "vampire" && blocker.sect === filter.notSect) return false;
  // "non-werewolf ally or younger vampire" (Devil-Channel: Throat).
  if (filter.notTag !== undefined && minionHasTag(blocker, filter.notTag)) return false;
  if (filter.allyOrYounger && blocker.kind !== "ally" &&
      !(actor && actor.kind === "vampire" && capacityOf(blocker) < capacityOf(actor))) return false;
  return true;
}

export function currentIntercept(
  state: GameState,
  actionId: ActionId,
  minion: MinionId,
): number {
  const total = uncappedIntercept(state, actionId, minion);
  // "X can never have more than 1 intercept".
  const caps = findMinion(state, minion)?.attached.flatMap((p) => p.statics.interceptCap ?? []) ?? [];
  return caps.length > 0 ? Math.min(total, ...caps) : total;
}

/** An action aimed at Mithras, a Mithraic Mysteries member (Mithras or a
 *  vampire carrying a Mithraic Cultist) or a Mithraic Mysteries card (The
 *  Mithraeum, London, or a Cultist). */
function mithraicTarget(state: GameState, af: { targetMinion?: MinionId | null; targetPermanent?: string | null }): boolean {
  const t = af.targetMinion ? findMinion(state, af.targetMinion) : null;
  if (t && (t.name.startsWith("Mithras") || t.attached.some((p) => p.statics.mithraicCultist))) return true;
  if (!af.targetPermanent) return false;
  for (const s of state.seats) {
    for (const p of [...s.permanents, ...s.minions.flatMap((x) => x.attached)]) {
      if (p.card.id === af.targetPermanent) {
        return p.card.name === "The Mithraeum, London" || p.card.name === "Mithraic Cultist";
      }
    }
  }
  return false;
}

/** The sum of a "chosen minion gets +N" static over every card in play that
 *  names `minion` as its `chosenMinion`, wherever that card sits. */
function chosenBonus(state: GameState, minion: MinionId, key: "chosenIntercept" | "chosenBleed"): number {
  let n = 0;
  for (const s of state.seats) {
    for (const m of s.minions) {
      for (const p of m.attached) {
        if (p.chosenMinion === minion) n += p.statics[key] ?? 0;
      }
    }
    // A seat-level card naming a LIST of minions (Blessing of the Name).
    if (key === "chosenIntercept") {
      for (const p of s.permanents) {
        if (p.chosenMinions?.includes(minion)) n += p.statics.chosenMinionsIntercept ?? 0;
      }
    }
  }
  return n;
}

function uncappedIntercept(
  state: GameState,
  actionId: ActionId,
  minion: MinionId,
): number {
  let intercept = 0;
  // Statics from attached permanents (Sport Bike) apply continuously. The
  // minion can be gone (a blocker burned mid-action) — its attachments
  // went with it, and the event-log part below still holds.
  const holder = findMinion(state, minion);
  const watched = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
  // "Equipment cannot grant intercept this action" (Din of the Damned):
  // an equipment entry's intercept statics read as nothing.
  const noEq = watched?.kind === "action" && watched.noEquipmentIntercept === true;
  const grants = (p: { tags: string[] }): boolean => !(noEq && p.tags.includes("equipment"));
  if (holder && watched?.kind === "action") {
    for (const p of findMinion(state, watched.acting)?.attached ?? []) {
      if (!grants(p)) continue;
      if (p.statics.trackerOf === minion) intercept += 1;
      if (p.playedBy === minion) intercept += p.statics.interceptForPlayer ?? 0;
    }
    for (const p of holder.attached) {
      if (!grants(p)) continue;
      if (p.statics.watchChosen && p.chosenMinion === watched.acting) intercept += p.statics.watchChosen.intercept;
    }
  }
  // "The chosen minion gets +2 intercept" (Anima Gathering): the card sits
  // on ANOTHER minion and names this one.
  intercept += chosenBonus(state, minion, "chosenIntercept");
  for (const p of holder?.attached ?? []) {
    if (!grants(p)) continue;
    intercept += p.statics.intercept ?? 0;
    if (p.statics.interceptDirected &&
        state.frames.some((f) => f.kind === "action" && f.actionId === actionId && f.directed)) {
      intercept += p.statics.interceptDirected;
    }
    // Mithraic Cultist: "+1 intercept during actions directed at /Mithras/
    // or a Mithraic Mysteries card or member."
    if (p.statics.mithraicCultist) {
      const live = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
      if (live?.kind === "action" && mithraicTarget(state, live)) intercept += 1;
    }
    const om = p.statics.interceptOnModifier;
    if (om) {
      const live = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
      if (live?.kind === "action" && om.disciplines.some((d) => live.modifierDisciplines?.includes(d))) intercept += om.amount;
    }
  }
  // "+1 intercept during actions directed at their controller" (Abbot),
  // "…during bleed actions directed at you" (Guardian Angel) — unlike the
  // unconditional statics above, these need to know what the action IS,
  // which this function did not previously ask (§3).
  if (holder) intercept += conditionalStatic(state, actionId, holder, "intercept", noEq);
  if (holder && holder.kind === "vampire") {
    const af = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
    const aimed = af?.kind === "action" && af.targetMinion ? findMinion(state, af.targetMinion) : null;
    if (aimed && aimed.controller === holder.controller && aimed.sect === holder.sect &&
        getSeat(state, holder.controller).permanents.some((p) => p.statics.sectShield === holder.sect)) {
      intercept += 1;
    }
  }
  // "Allies and younger vampires get −1 intercept against this Anarch"
  // (Stolen Police Cruiser) — a PERSISTENT penalty on the ACTING minion,
  // so it holds for every action they take. The action-scoped twin is
  // the event below; both go through `blockerMatchesFilter`.
  const actor = actingMinionOf(state, actionId);
  // "Allies get +1 intercept against vampires" (The Unmasking).
  if (holder && actor && holder.kind === "ally" && actor.kind === "vampire") {
    for (const seat of state.seats) {
      for (const p of seat.permanents) intercept += p.statics.allyInterceptVsVampires ?? 0;
    }
  }
  if (holder && actor) {
    for (const p of actor.attached) {
      const pen = p.statics.opposingInterceptPenalty;
      if (!pen) continue;
      // "This Anarch" — a bearer of another sect has none of it.
      if (pen.bearerSect !== undefined && (actor.kind !== "vampire" || actor.sect !== pen.bearerSect)) continue;
      if (
        blockerMatchesFilter(holder, actor, {
          ...(pen.kinds ? { kinds: pen.kinds } : {}),
          ...(pen.younger ? { youngerThan: actor.id } : {}),
        })
      ) {
        intercept -= pen.amount;
      }
    }
  }
  if (holder && actor && holder.kind === "vampire") {
    for (const p of actor.attached) {
      for (const mod of p.statics.blockerInterceptMods ?? []) {
        if (mod.actionKinds) {
          const live = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
          if (live?.kind !== "action" || !mod.actionKinds.includes(live.actionKind)) continue;
        }
        if (mod.clans && !(holder.clan !== null && mod.clans.includes(holder.clan))) continue;
        if (mod.sect && holder.sect !== mod.sect) continue;
        if (mod.titled && holder.title === null) continue;
        if (mod.younger && capacityOf(holder) >= capacityOf(actor)) continue;
        intercept += mod.amount;
      }
    }
  }
  for (const ev of state.eventLog) {
    if (
      ev.type === "InterceptModified" &&
      ev.actionId === actionId &&
      ev.minion === minion
    ) {
      intercept += ev.delta;
      const conditional = ev.conditional;
      if (conditional && watched?.kind === "action") {
        const condition = conditional.when;
        let holds = false;
        switch (condition.kind) {
          case "selfClan":
            holds = holder?.clan === condition.clan;
            break;
          case "selfTitled":
            holds = holder != null && holder.title !== null;
            break;
          case "actingTitled":
            holds = actor != null && actor.title !== null;
            break;
          case "targetPoolAtMost":
            holds = watched.target !== null && getSeat(state, watched.target).pool <= condition.value;
            break;
          case "actingSmall":
            holds = actor != null && (actor.kind === "ally" || capacityOf(actor) <= condition.capacity);
            break;
          case "actingSect":
            holds = actor?.sect === condition.sect;
            break;
          case "actingCorrupted":
            holds = Object.values(actor?.corruption ?? {}).some((n) => n > 0);
            break;
        }
        if (holds) intercept += conditional.amount;
      }
    }
    // "Minions get -1 intercept" (Unthinkable Humiliation superior) — one
    // event covering every minion, rather than one per minion, so a minion
    // that enters the action later is covered too. `appliesTo` narrows it
    // to one kind ("ALLIES get -1 intercept", Obedient Flesh).
    if (ev.type === "ActionInterceptModified" && ev.actionId === actionId) {
      const kind = holder?.kind;
      if (ev.filter) {
        // "Allies AND younger vampires" — a union (see the event's note).
        //
        // The yardstick for "younger" is usually the acting minion, but
        // need not be: Zapaderin measures against the minion that PLAYED
        // it, who is explicitly not the actor. Resolve whoever the filter
        // names, falling back to the actor — `blockerMatchesFilter` only
        // compares, so it cannot look anyone up itself.
        const ref =
          ev.filter.youngerThan !== undefined
            ? (findMinion(state, ev.filter.youngerThan) ?? actor)
            : actor;
        if (holder && blockerMatchesFilter(holder, ref, ev.filter)) {
          intercept += ev.delta;
        }
      } else if (!ev.appliesTo || ev.appliesTo === kind) {
        // "Minions WITHOUT Necromancy or Obtenebration" (Acheron Vortex).
        const exempt =
          holder !== undefined &&
          holder !== null &&
          (ev.exemptDisciplines ?? []).some((disc) => disciplinesOf(holder)[disc] || (disc === "flight" && hasFlight(holder)));
        if (!exempt) intercept += ev.delta;
      }
    }
  }
  return intercept;
}

/** What this minion must burn to attempt to block (docs/block-tax-design.md)
 *  — the sum of the action's block costs it is not exempt from. `null` means
 *  it cannot pay at all, and so cannot attempt the block: an ally facing a
 *  cost payable only in blood, or a minion without the counters. */
/**
 * "Rescuing a non-Tremere vampire from torpor costs this Salubri -N blood"
 * (Saulot's Healing Touch) — the discount an actor's cards in play give to
 * their share of the 2-blood rescue cost, and the blood the rescued
 * vampire gains on success.
 *
 * Read at BOTH the enumeration site (so an actor who could not otherwise
 * afford the split is offered it) and the payment site, which is why it
 * lives here rather than inline.
 */
export function rescueDiscountFor(
  actor: MinionState,
  victim: MinionState,
): { discount: number; bonusBlood: number } {
  let discount = 0;
  let bonusBlood = 0;
  for (const p of actor.attached) {
    const rd = p.statics.rescueDiscount;
    if (!rd) continue;
    if (rd.notClan !== undefined && victim.clan === rd.notClan) continue;
    if (rd.olderOnly && capacityOf(victim) <= capacityOf(actor)) continue;
    discount += rd.amount;
    bonusBlood += rd.bonusBlood ?? 0;
  }
  return { discount, bonusBlood };
}

/**
 * "While \<this vampire\> is ready, minions must burn the top card of
 * their library to attempt to block \<tagged\> allies" (Parijat) — how
 * many cards a blocker owes to attempt a block on `actor`.
 *
 * Unlike `PermanentStatics.blockToll`, which rides on the minion being
 * blocked, this is radiated at the WHOLE TABLE and conditioned on who is
 * ACTING — so it is found by scanning ready minions rather than by
 * reading the actor's own attachments. Derived on every read: "while
 * \<they\> are ready" stops holding the moment they go to torpor.
 * docs/crypt-wave-7.md §6
 */
export function libraryBlockToll(state: GameState, actor: MinionState): number {
  let n = 0;
  for (const s of state.seats) {
    for (const m of s.minions) {
      if (!isReady(m)) continue;
      for (const p of m.attached) {
        const g = p.statics.globalBlockToll;
        if (!g) continue;
        if (g.actorTags.some((t) => minionHasTag(actor, t))) n += 1;
      }
    }
  }
  return n;
}

function evaluateActionBlockCosts(
  costs: ActionFrame["blockCosts"],
  minion: MinionState,
): { toll: number; burnWhatYouCan: number } | null {
  let toll = 0;
  let burnWhatYouCan = 0;
  for (const c of costs) {
    // Permission to PLAY a Discipline's cards as a vampire is not actually
    // HAVING that Discipline [LSJ 19980303], so it grants no exemption.
    if (c.exemptDiscipline && actualDisciplinesOf(minion)[c.exemptDiscipline]) continue;
    // "VAMPIRES must burn 1 blood to attempt to block" — checked BEFORE
    // the allies-cannot-pay-blood rule below, or a vampires-only toll
    // would bar allies from blocking instead of leaving them alone.
    if (c.kinds && !c.kinds.includes(minion.kind)) continue;
    // Allies hold life, not blood (p. 22): a cost printed as "1 blood" is
    // one they cannot pay, which is what "allies cannot burn blood" on
    // Where the Veil Thins spells out.
    if (minion.kind === "ally" && c.payWith === "blood") return null;
    if ("burnWhatYouCan" in c && c.burnWhatYouCan === true) burnWhatYouCan += c.amount;
    else toll += c.amount;
  }
  return { toll, burnWhatYouCan };
}

/** Only the action costs imposed after a block was declared. Keeping this
 *  separate avoids re-charging (or re-checking) static and library tolls
 *  already settled at declaration [LSJ 20031121-2]. */
export function additionalBlockTollFor(
  costs: ActionFrame["blockCosts"],
  minion: MinionState,
): number | null {
  const evaluated = evaluateActionBlockCosts(costs, minion);
  if (!evaluated || minion.blood < evaluated.toll) return null;
  return evaluated.toll + Math.min(evaluated.burnWhatYouCan, minion.blood - evaluated.toll);
}

export function blockTollFor(
  af: ActionFrame,
  minion: MinionState,
  /** The acting minion, when the caller has it: "vampires attempting to
   *  block THE ATTACHED VAMPIRE burn 1 blood" (Archon) is a persistent
   *  toll carried by a card on the actor, not by this action.
   *  docs/opposing-statics-design.md §2 */
  actor?: MinionState | null,
  /** Needed only for a toll radiated at the WHOLE TABLE rather than
   *  carried by the minion being blocked (Parijat), which is the one kind
   *  that cannot be found from `af` and `actor` alone.
   *  docs/crypt-wave-7.md §6 */
  state?: GameState,
): number | null {
  // "While Parijat is ready, minions must BURN THE TOP CARD OF THEIR
  // LIBRARY to attempt to block <tagged> allies" — a third currency, and
  // a blocker with no library simply cannot pay it.
  if (
    state &&
    actor &&
    libraryBlockToll(state, actor) > 0 &&
    getSeat(state, minion.controller).library.length === 0
  ) {
    return null;
  }
  let toll = 0;
  let burnWhatYouCan = 0;
  // "Any Giovanni burns 1 additional blood when attempting to block."
  if (state) {
    for (const s of state.seats) {
      for (const p of s.permanents) {
        const c = p.statics.clanBlockSurcharge;
        if (c && minion.kind === "vampire" && minion.clan === c.clan) toll += c.amount;
      }
    }
  }
  for (const p of minion.attached) {
    const own = p.statics.ownBlockToll;
    if (own && (!own.olderOnly || (actor && capacityOf(actor) > capacityOf(minion)))) toll += own.amount;
  }
  const costs: ActionFrame["blockCosts"] = [
    ...af.blockCosts,
    ...(actor?.attached ?? []).flatMap((p) => {
      const t = p.statics.blockToll;
      if (!t) return [];
      if (t.sect !== undefined && minion.sect !== t.sect) return [];
      if (t.youngerOnly && !(t.alliesToo && minion.kind === "ally") &&
          (!actor || minion.kind !== "vampire" || capacityOf(minion) >= capacityOf(actor))) return [];
      if (t.maxCapacity !== undefined && (minion.kind !== "vampire" || capacityOf(minion) > t.maxCapacity)) return [];
      // "Minions with 1 or more of YOUR corruption counters must burn 1
      // blood or life to attempt to block Sergio" — "your" is the CARD's
      // controller, which is not always the bearer's (p. 16).
      if (t.yourCorruption) {
        const owner = p.controller ?? actor?.controller;
        if (owner === undefined || (minion.corruption?.[owner] ?? 0) < 1) return [];
      }
      return [{ ...t, source: p.card.name }];
    }),
  ];
  const evaluated = evaluateActionBlockCosts(costs, minion);
  if (!evaluated) return null;
  toll += evaluated.toll;
  burnWhatYouCan += evaluated.burnWhatYouCan;
  if (minion.blood < toll) return null;
  // LSJ 19970707 is specific to the marked persistent tolls, not a general
  // licence to underpay every price: ordinary tolls are paid in full first;
  // Camarilla Exemplary / Archon then take whatever blood remains (even 0).
  return toll + Math.min(burnWhatYouCan, minion.blood - toll);
}

// ---------------------------------------------------------------------------
// Play cost (docs/play-cost-design.md)
// ---------------------------------------------------------------------------

/** What `playCostFor` needs to know about the card being priced. All of
 *  it is denormalized onto the handler already, so this is a plain
 *  description rather than a registry lookup. */
export interface PricedCard {
  providesManeuverOrPress?: boolean;
  name: string;
  bloodCost: number;
  poolCost: number;
  /** This card is put into play outside a recruit/employ/equip action. */
  outsideAction?: boolean;
  /** Every printed type the card carries, plus "strike" when the chosen
   *  mode sets a strike. */
  types: PlayCostCardType[];
  /** Disciplines the chosen mode requires (`requiresDisciplines`). */
  requires: string[];
  /** Clans the card requires (`requiresClans`) and printed sub-type tags
   *  (`permanentTags`) — "a GHOUL ally requiring a TZIMISCE" (Szlachta
   *  Assistant). Optional, so every existing caller is untouched.
   *  docs/retainer-wave-design.md §4 */
  requiresClans?: string[];
  tags?: string[];
  /** "Minion cards that CHANGE THE TARGET OF A BLEED" (Narrow Minds) —
   *  what the card does, not what it is. docs/events-design.md §3 */
  redirectsBleed?: boolean;
  /** Does the CHOSEN MODE grant intercept? (Din of the Damned.) */
  grantsIntercept?: boolean;
  /** Does the CHOSEN MODE require a Discipline at the superior level?
   *  (The Slow Withering.) docs/gehenna-taxes-design.md §2 */
  requiresSuperior?: boolean;
}

/** Collect every play-cost modifier currently in force for `minion`. */
export function activePlayCostMods(
  state: GameState,
  minion: MinionState | null,
  af: ActionFrame | null,
  cf: CombatFrame | null,
  /** The minion the card being played TARGETS, if any — a different
   *  question from who pays (design §2). */
  target?: MinionId | null,
  /** The Methuselah playing the card, for `controllerOnly` modifiers. */
  payerSeat?: SeatId | null,
): PlayCostMod[] {
  const mods: PlayCostMod[] = [...(af?.playCostMods ?? []), ...(cf?.playCostMods ?? [])].filter(
    // "…costs the OPPOSING vampire +1 blood" (Terror Frenzy superior):
    // a frame-scoped modifier can name exactly one payer.
    (mod) => (mod.minionId === undefined || mod.minionId === minion?.id) &&
      (mod.round === undefined || mod.round === cf?.round),
  );
  /** "…while this Anarch is acting, attempting to block or in combat"
   *  (Libertas). A *declared block attempt* is its own frame until block
   *  resolution, so it must count as "attempting to block" too. */
  const engaged = (id: MinionId): boolean =>
    af?.acting === id ||
    af?.blockedBy === id ||
    cf?.acting === id ||
    cf?.opposing === id ||
    state.frames.some((f) => f.kind === "blockAttempt" && f.blocker === id);
  // Cards in play radiate theirs. A modifier can name the bearer or
  // everyone BUT the bearer (Libertas charges "other minions"), so every
  // seat's cards are scanned, not just the playing minion's.
  for (const seat of state.seats) {
    // A modifier a Methuselah is holding, belonging to no frame and no
    // card in play — the card that granted it burned itself to do so
    // (Szlachta Assistant). It charges only its own seat.
    if (payerSeat === undefined || payerSeat === seat.id) {
      const turn = state.frames[0];
      mods.push(...(seat.playCostMods ?? []).filter(
        (mod) => mod.untilTurn === undefined || (turn?.kind === "turn" && turn.turnNumber === mod.untilTurn)));
    }
    for (const p of seat.permanents) {
      for (const mod of [p.statics.playCostMod, ...(p.statics.playCostMods ?? [])]) {
        if (!mod) continue;
        // A seat-level location has no bearer, so a bearer-scoped modifier
        // can never come from one, and neither can a target-scoped one.
        if (mod.minions === "bearer" || mod.onTarget) continue;
        if (mod.controllerOnly && payerSeat !== undefined && payerSeat !== (p.controller ?? seat.id)) continue;
        // "…cost Lasombra 1 fewer blood" (the Path masters).
        if (mod.payerClan !== undefined && minion?.clan !== mod.payerClan) continue;
        mods.push(mod);
      }
    }
    for (const m of seat.minions) {
      for (const p of m.attached) {
        for (const mod of [p.statics.playCostMod, ...(p.statics.playCostMods ?? [])]) {
          if (!mod) continue;
          if (mod.onceEachTurn && (p.usedThisTurn || af?.declineOnceCostMods)) continue;
          if (mod.minions === "bearer" && m.id !== minion?.id) continue;
          if (mod.minions === "others" && m.id === minion?.id) continue;
          if (mod.whileBearer === "ready" && !isReady(m)) continue;
          if (mod.whileBearer === "acting" && af?.acting !== m.id) continue;
          if (mod.whileBearerReady && !isReady(m)) continue;
          if (mod.payerClan !== undefined && minion?.clan !== mod.payerClan) continue;
          if (mod.payerYounger && !(minion?.kind === "vampire" && capacityOf(minion) < capacityOf(m))) continue;
          if (mod.whileBearerEngaged && !engaged(m.id)) continue;
          if (mod.whileBearerActing && (!af || af.acting !== m.id || af.step === "afterResolution" || af.step === "blocked")) continue;
          // "Strike cards cost THE OPPOSING MINION +1 blood" (Djeneba,
          // Algirdas) — the payer is whoever is fighting the bearer right
          // now, read off the live frame rather than stored.
          if (mod.opposingBearer) {
            if (!cf || !minion) continue;
            const other = cf.acting === m.id ? cf.opposing : cf.opposing === m.id ? cf.acting : null;
            if (other !== minion.id) continue;
            // "…opposing YOUNGER vampires": derived capacity on both sides,
            // so a granted point counts.
            if (mod.opposingBearer.youngerOnly) {
              if (minion.kind !== "vampire" || capacityOf(minion) >= capacityOf(m)) continue;
            }
          }
          // "…targeting THIS minion" (Secure Haven, Villein's self-clause):
          // keyed to what the card being played aims at, not to who pays.
          if (mod.onTarget && m.id !== target) continue;
          // "…cost YOU +1 pool" (Villein) — the card's controller only.
          if (mod.controllerOnly && payerSeat !== undefined) {
            // A minion's self-entry follows the minion's control. Master
            // attachments keep their own controller when the bearer moves.
            const owner = p.card.id === m.id ? m.controller : (p.controller ?? m.controller);
            if (owner !== payerSeat) continue;
          }
          mods.push(mod);
        }
      }
    }
  }
  return mods;
}

/** The pool cost of an equipment as it sits ON a minion, for effects that
 *  check it: the minion's own "equipment costs X 1 less pool" applies to it
 *  [RTR 19941109], never below 0. It follows the card to a new bearer. */
export function equipmentPoolCostOn(bearer: MinionState, printed: number): number {
  let pool = printed;
  for (const p of bearer.attached) {
    const mod = p.statics.playCostMod;
    if (mod && mod.pays === "pool" && mod.minions === "bearer" && mod.cardTypes?.includes("equipment")) pool += mod.amount;
  }
  return Math.max(0, pool);
}

/** Does this modifier apply to this card? Every filter that is present
 *  must match; an absent filter does not constrain. */
export function playCostModApplies(mod: PlayCostMod, card: PricedCard): boolean {
  if (mod.actionOnly && card.outsideAction) return false;
  if (mod.cardName !== undefined && mod.cardName !== card.name) return false;
  if (mod.cardTypes && !mod.cardTypes.some((t) => card.types.includes(t))) return false;
  if (mod.lockDiscount && !(card.types.includes("equipment") || (card.tags ?? []).includes("location"))) return false;
  if (mod.redirectsBleed && card.redirectsBleed !== true) return false;
  if (mod.grantsIntercept && card.grantsIntercept !== true) return false;
  if (mod.anyDiscipline && card.requires.length === 0) return false;
  if (mod.providesManeuverOrPress && card.providesManeuverOrPress !== true) return false;
  // "Cards requiring 1 or more Disciplines AT THE SUPERIOR LEVEL" — the
  // superior half is a fact about the mode being played, so a card with a
  // superior printing charges nothing while its basic mode is chosen.
  if (mod.requiresSuperiorDiscipline && card.requiresSuperior !== true) return false;
  const byDiscipline =
    mod.requiresDiscipline !== undefined &&
    mod.requiresDiscipline.some((d) => card.requires.includes(d));
  const byClan =
    mod.requiresClan !== undefined &&
    mod.requiresClan.some((c) => (card.requiresClans ?? []).includes(c));
  // "Cards requiring Hecata AND/OR Oblivion cost Roger −1 blood" — the
  // printed "and/or" is a UNION of the two filters, where the default is
  // an intersection. Written as one modifier rather than two, because two
  // would charge −2 to a card matching both (docs/crypt-wave-4.md §2).
  if (mod.clanOrDiscipline) {
    if (!byDiscipline && !byClan) return false;
  } else {
    if (mod.requiresDiscipline && !byDiscipline) return false;
    if (mod.requiresClan && !byClan) return false;
  }
  if (mod.tags && !mod.tags.some((t) => (card.tags ?? []).includes(t))) return false;
  if (mod.excludeCardTypes?.some((t) => card.types.includes(t))) return false;
  if (mod.excludeTags?.some((t) => (card.tags ?? []).includes(t))) return false;
  if (mod.excludeDiscipline?.some((d) => card.requires.includes(d))) return false;
  if (mod.onlyBloodCost && card.bloodCost <= 0) return false;
  return true;
}

/**
 * What this card actually costs this minion to play, right now
 * (docs/play-cost-design.md §3). The printed cost plus every modifier in
 * force, clamped at zero — a cost never goes negative.
 *
 * Read at BOTH kinds of site, which is the lesson `rescueDiscountFor`
 * taught: at enumeration, or a discount is unreachable in exactly the
 * case it exists for and a surcharge lets a minion announce what it
 * cannot pay; and at payment, or the number on the table is a lie.
 */
export function playCostFor(
  state: GameState,
  card: PricedCard,
  minion: MinionState | null,
  af: ActionFrame | null,
  cf: CombatFrame | null,
  /** The minion this card TARGETS, and the seat paying — both needed for
   *  modifiers keyed to something other than the payer (design §2). */
  target?: MinionId | null,
  payerSeat?: SeatId | null,
): { blood: number; pool: number } {
  let blood = card.bloodCost + (minion?.cardSurcharge?.[card.name] ?? 0);
  let pool = card.poolCost;
  // A dual-type card (Combat/Action Modifier, Combat/Reaction) counts as
  // the type it is PLAYED as, not both [PIB 20150924-2]: in combat it is a
  // combat card, outside it the other one.
  const other = (t: PlayCostCardType) => t === "actionModifier" || t === "reaction";
  const played = card.types.includes("combat") && card.types.some(other)
    ? { ...card, types: card.types.filter((t) => (cf ? !other(t) : t !== "combat" && t !== "strike")) }
    : card;
  const mods = activePlayCostMods(state, minion, af, cf, target, payerSeat).filter((m) => playCostModApplies(m, played));
  // Multiplication and division first, then addition and subtraction.
  for (const mod of mods) if (mod.halve) blood = Math.floor(blood / 2);
  for (const mod of mods) {
    // "Vampires who commit diablerie IGNORE THIS EFFECT until a Gehenna
    // event is played" (The Slow Withering) — a per-minion exemption, so
    // it is asked here where the payer is known and not in
    // `playCostModApplies`, which only ever sees the card.
    if (mod.exemptDiablerists && minion?.ignoresGehennaTax === true) continue;
    if (mod.pays === "pool") {
      pool += mod.amount;
    } else if (mod.pays === "bloodOrPool") {
      // "Costs −1 blood or pool" (Charisma): the change lands on
      // whichever resource the card actually charges, blood first when it
      // charges both (design doc §4).
      if (card.bloodCost > 0) blood += mod.amount;
      else pool += mod.amount;
    } else {
      // "blood" and "bloodOrLife" are the same field; the discriminant
      // exists for the ally pass, not for arithmetic (design doc §4).
      blood += mod.amount;
    }
  }
  return { blood: Math.max(0, blood), pool: Math.max(0, pool) };
}

/**
 * "Other Methuselahs cannot play master cards targeting" this minion
 * (Mimir). Asked of a MASTER card play that names the minion.
 */
export function mastersBarredFrom(target: MinionState, playerSeat: SeatId): boolean {
  return target.controller !== playerSeat &&
    target.attached.some((p) => p.statics.mastersCannotTargetByOthers === true);
}

/**
 * "This minion cannot be the target of OTHER Methuselahs' actions"
 * (Secure Haven). Asked wherever an action picks a minion target; a bleed
 * targets a seat rather than a minion, so a haven never stops one.
 * docs/granted-bleed-and-target-costs-design.md §3
 */
export function untargetableBy(
  target: MinionState,
  actorSeat: SeatId,
  /** The acting minion, when the caller has it: "minions WITHOUT Auspex
   *  cannot perform actions directed at this vampire" (Shadow Cloak) is a
   *  property of the actor, not of their Methuselah. */
  actor?: MinionState,
  /** The Disciplines the CARD being played requires, when a card is being
   *  played at all: "cannot be the target of directed actions requiring
   *  Dominate or Presence" (Aggressive Corpse) is a property of the card,
   *  not of the actor. A built-in action (a rush, a diablerie) requires no
   *  Discipline and so is never blocked by this. */
  cardDisciplines?: string[],
): boolean {
  if (target.controller === actorSeat) return false;
  if (target.attached.some((p) => p.statics.untargetableByOthers)) return true;
  if (!target.inTorpor && target.attached.some((p) => p.statics.untargetableByOthersWhileReady)) return true;
  if (actor && target.attached.some((p) => p.statics.untargetableByWeak !== undefined &&
      (actor.kind === "ally" || capacityOf(actor) <= p.statics.untargetableByWeak))) return true;
  if (cardDisciplines && cardDisciplines.length > 0) {
    const barred = target.attached.flatMap((p) => p.statics.untargetableByDisciplines ?? []);
    if (barred.some((d) => cardDisciplines.includes(d))) return true;
  }
  return target.attached.some((p) => {
    const d = p.statics.untargetableExceptDiscipline;
    if (d === undefined) return false;
    if (p.statics.untargetableNeedsSuperior) return actor === undefined || disciplinesOf(actor)[d] !== "superior";
    // No actor to ask (a seat-level target) means the escape hatch cannot
    // be satisfied, so the protection holds.
    return actor === undefined || disciplinesOf(actor)[d] === undefined;
  });
}

/** "The action is blocked if the blocker's intercept is equal to or
 *  greater than the acting minion's stealth" (p. 26). */
export function blockWouldSucceed(
  state: GameState,
  actionId: ActionId,
  blocker: MinionId,
): boolean {
  // Coterie Tactics: "using the sum of their intercept".
  let sum = currentIntercept(state, actionId, blocker);
  const af = state.frames.find((f) => f.kind === "action" && f.actionId === actionId);
  const jb = af?.kind === "action" ? af.jointBlock : undefined;
  if (jb && jb.blocker === blocker && findMinion(state, jb.partner)) {
    sum += currentIntercept(state, actionId, jb.partner);
  }
  return sum >= currentStealth(state, actionId);
}

/**
 * "Continue the action as if unblocked" needs the action card, if there is
 * one, to be where a blocked action's card goes: the ash heap. "If the
 * action card is not in the ash heap, then the action cannot be continued"
 * [LSJ 20070808-1]. Before resolution the engine still holds the card
 * aside, so the question is whether it WOULD get there.
 * docs/block-continuation-design.md
 */
export function actionCardContinuable(
  state: GameState,
  registry: HandlerRegistry,
  af: ActionFrame,
  when: "beforeBlockResolution" | "beforeActionResolution" | "afterResolution",
): boolean {
  // Brought back after falling mid-action: the action has ended all the same
  // (Warsaw Station) [ANK 20220218] [LSJ 20090325-2].
  if (af.endedByFall) return false;
  if (!af.card) return true;
  const { id, name } = af.card.instance;
  if (when === "afterResolution") {
    return (getSeat(state, af.actingSeat).ashHeap ?? []).some((c) => c.id === id);
  }
  const def = registry[name];
  // Removed from the game even if blocked (Reinforcements).
  if (def?.removedWhenBurned) return false;
  // Already in play (Swarm, put on the actor by the block).
  if (state.seats.some((s) => s.permanents.some((p) => p.card.id === id) ||
      s.minions.some((m) => m.attached.some((p) => p.card.id === id)))) return false;
  // Before block resolution: resolving the block would put it in play.
  if (when === "beforeBlockResolution" && def?.landsOnActorIfBlocked) {
    const actor = findMinion(state, af.acting);
    if (actor && !actor.attached.some((p) => p.card.name === name)) return false;
  }
  return true;
}

/** "Does not unlock as normal" (Toreador Grand Ball's locked Toreador) —
 *  a card in play naming this minion suppresses its unlock for as long as
 *  the card is there. The one-shot form is `MinionState.skipNextUnlock`. */
export function unlockSuppressed(state: GameState, minion: MinionId): boolean {
  // "<Clan> do not unlock as normal" (Children of Osiris) — one Methuselah's
  // card, aimed at a clan across the whole table, so the clan is read off
  // the minion and every seat's play area is asked
  // (docs/pay-to-unlock-design.md §2).
  const who = findMinion(state, minion);
  if (who?.noUnlockWhileTorpor && who.inTorpor) return true;
  // The clan bar is compared FIELD-PRESENT first: a card with no
  // `clanDoesNotUnlock` and a minion with no clan are both `undefined`, and
  // `undefined === undefined` suppressed every clanless minion's unlock —
  // which stalls a game rather than misplaying a card
  // (docs/lock-as-price-design.md §5).
  const clanBarred = (p: { statics: { clanDoesNotUnlock?: string } }): boolean =>
    p.statics.clanDoesNotUnlock !== undefined &&
    who !== null &&
    who.clan !== null &&
    who.clan !== undefined &&
    p.statics.clanDoesNotUnlock === who.clan;
  for (const seat of state.seats) {
    for (const p of seat.permanents) {
      if (p.preventsUnlock === minion) return true;
      if (clanBarred(p)) return true;
      const below = p.statics.noUnlockBelowCapacity;
      if (below !== undefined && who?.kind === "vampire" && capacityOf(who) < below) return true;
    }
    for (const m of seat.minions) {
      for (const p of m.attached) {
        if (p.preventsUnlock === minion) return true;
        // "The vampire WITH THIS CARD does not unlock as normal" (Detection)
        // — the bearer's own attached cards only.
        if (m.id === minion && p.statics.bearerDoesNotUnlock === true) return true;
        if (clanBarred(p)) return true;
      }
    }
  }
  return false;
}

/** "That minion's (non-bleed) actions cannot be blocked" (Toreador Grand
 *  Ball) — a card in play makes the acting minion's action unblockable. */
export function actionUnblockable(state: GameState, af: ActionFrame): boolean {
  if (af.noBlocks) return true;
  for (const seat of state.seats) {
    for (const p of seat.permanents) {
      const u = p.unblockable;
      if (!u || u.minion !== af.acting) continue;
      if (u.exceptBleed && af.actionKind === "bleed") continue;
      return true;
    }
  }
  return false;
}

/**
 * May this minion attempt to block this action, its lock state aside?
 * Every per-minion bar — the minion's own "cannot block", the action's
 * "X cannot block this action" (p. 26), the acting minion's "cannot be
 * blocked by", a turn-long clan bar, and a toll it cannot pay.
 *
 * ONE predicate, because two doors open a block attempt: the declared
 * block (`blockOptions`) and the forced one an "unlock and attempt to
 * block" queues. The forced one read only the toll, so Under Siege could
 * push a minion that "cannot block" into an attempt. An unlock-and-block
 * "cannot be used if the vampire cannot attempt to block the action"
 * [LSJ 20010714-2]. Seat eligibility (prey, predator, target) is
 * `blockEligibleSeats`, asked separately. docs/master-intercept-design.md §1
 */
/** Blind Spot: this minion cannot block or react while that vampire acts. */
export function blindSpotted(state: GameState, af: ActionFrame, minion: MinionId): boolean {
  const tf = state.frames[0];
  return tf?.kind === "turn" && (tf.blindSpots ?? []).some((b) => b.acting === af.acting && b.minion === minion);
}

/** "During undirected actions and actions not directed at this vampire, he
 *  or she cannot block or play reaction cards" (Polaris Coach). */
export function coachBound(af: ActionFrame, m: MinionState): boolean {
  return m.attached.some((p) => p.statics.onlyTargetedBlocks) && !(af.directed && af.targetMinion === m.id);
}

export function mayAttemptBlock(state: GameState, af: ActionFrame, m: MinionState): boolean {
  if (actionUnblockable(state, af)) return false;
  const actor = findMinion(state, af.acting);
  const br = af.blockRestrictions;
  // "Allies cannot block this Anarch" (Libertas) — the persistent form of
  // br.noAllies, carried by a card on the ACTING minion.
  const noAllies = br.noAllies || !!actor?.attached.some((p) => p.statics.alliesCannotBlock);
  if (af.barredBlockers?.includes(m.id) || m.gatedThisTurn) return false;
  // Outside prey and predator only an unlocked Malkavian may block the burn.
  if (!af.directed && burnsMadnessNetwork(state, af) && !isNetworkBlocker(m) &&
      ![preyOf(state, af.actingSeat), predatorOf(state, af.actingSeat)].includes(m.controller)) return false;
  // "Infernal minions cannot block … this minion" (True Faith).
  if (isInfernal(m) && actor?.attached.some((p) => p.statics.trueFaith)) return false;
  if (af.barWeakBlockers !== undefined &&
      (m.kind === "ally" ? !minionHasTag(m, "mortal") : capacityOf(m) < af.barWeakBlockers)) return false;
  // "This minion cannot block" (Pentex™ Subversion).
  if (m.attached.some((p) => p.statics.cannotBlock)) return false;
  // "…cannot block this acting vampire" (Blood Bond, Blackmail).
  if (m.attached.some((p) => p.statics.cannotBlockLinked && p.linkedMinion === af.acting)) return false;
  // "The chosen minion cannot block the minion with this equipment."
  if (actor?.attached.some((p) => p.statics.chosenCannotBlock && p.chosenMinion === m.id)) return false;
  // "…cannot block VAMPIRES" (Vagabond Mystic).
  if (actor && m.attached.some((p) => p.statics.cannotBlockKind === actor.kind)) return false;
  // "This vampire cannot block UNDIRECTED actions" (Kaymakli Barrier).
  if (!af.directed && m.attached.some((p) => p.statics.cannotBlockUndirected)) return false;
  // "This minion cannot block YOUR minions" (Lesser Boon) — "your" is that
  // card's controller, so the bar follows the actor's controller, not the
  // bearer's. docs/boons-design.md §2
  if (
    actor &&
    m.attached.some(
      (p) => p.statics.cannotBlockControllersMinions && p.controller === actor.controller,
    )
  ) {
    return false;
  }
  // "Allies AND vampires with capacity 3 or less cannot block this vampire"
  // (Rexton), "Toreador and Toreador antitribu cannot block this minion"
  // (Cloak of the Abalone) — a bar carried by the ACTING minion. An ally
  // has no clan (`clan` is null), hence the field read.
  if (
    actor &&
    actor.attached.some((p) => {
      const bar = p.statics.cannotBeBlockedBy;
      if (!bar) return false;
      if ((bar.kinds ?? []).includes(m.kind)) return true;
      if (m.clan !== null && (bar.clans ?? []).includes(m.clan)) return true;
      if (bar.minCapacity !== undefined && m.kind === "vampire" && capacityOf(m) >= bar.minCapacity) {
        return true;
      }
      return bar.maxCapacity !== undefined && m.kind === "vampire" && capacityOf(m) <= bar.maxCapacity;
    })
  ) {
    return false;
  }
  // "<This vampire> cannot block older / titled / non-Camarilla vampires".
  if (actor && m.attached.some((p) => {
    const f = p.statics.cannotBlockActors;
    if (!f || actor.kind !== "vampire") return false;
    if (f.whileUntitled && m.kind === "vampire" && m.title !== null) return false;
    if (f.older && capacityOf(actor) <= capacityOf(m)) return false;
    if (f.minCapacity !== undefined && capacityOf(actor) < f.minCapacity) return false;
    if (f.clans && !(actor.clan !== null && f.clans.includes(actor.clan))) return false;
    if (f.titled && actor.title === null) return false;
    if (f.titles && !(actor.title !== null && f.titles.includes(actor.title))) return false;
    return !(f.notSect && actor.sect === f.notSect);
  })) return false;
  // "Younger Tremere cannot block <the actor>", "/Hesha/ cannot block her".
  if (actor && actor.attached.some((p) => (p.statics.blockerBars ?? []).some((b) => {
    if (b.younger && !(m.kind === "vampire" && capacityOf(m) < capacityOf(actor))) return false;
    if (b.clans && !(m.clan !== null && b.clans.includes(m.clan))) return false;
    return !b.names || b.names.includes(m.name.replace(/\s*\(G[^)]*\)$/i, ""));
  }))) return false;
  if (noAllies && m.kind === "ally") return false;
  if (br.noNonZombieAllies && m.kind === "ally" && !minionHasTag(m, "zombie")) return false;
  if (br.noVampires && m.kind === "vampire") return false;
  if (br.noTitled && m.kind === "vampire" && m.title !== null) return false;
  if (br.noUntitled && (m.kind !== "vampire" || m.title === null)) return false;
  if (br.cannotBlock.includes(m.id) || br.barredSeats?.includes(m.controller)) return false;
  if (blindSpotted(state, af, m.id)) return false;
  if (coachBound(af, m)) return false;
  if (af.actionKind === "hunt" && !af.directed && !m.attached.some((p) => p.tags.includes("changeling")) &&
      actor?.attached.some((p) => p.statics.undirectedHuntUnblockableByNonChangeling)) return false;
  // "No vampires of that CLAN may block the acting vampire for the
  // remainder of the TURN" (Clan Loyalty) — read off the turn frame.
  const turn = state.frames.find((f) => f.kind === "turn") as
    | { clanBlockBars?: Array<{ acting: MinionId; clan: string }> }
    | undefined;
  if (
    m.kind === "vampire" &&
    m.clan !== null &&
    (turn?.clanBlockBars ?? []).some((b) => b.acting === af.acting && b.clan === m.clan)
  ) {
    return false;
  }
  // "The chosen minion cannot block <clan> until the end of the turn"
  // (Destructive Secrets) — read off the turn frame.
  const clanBars = (state.frames.find((f) => f.kind === "turn") as
    | { minionClanBlockBars?: Array<{ minion: MinionId; clan: string }> }
    | undefined)?.minionClanBlockBars;
  if (actor && actor.clan !== null && (clanBars ?? []).some((b) => b.minion === m.id && b.clan === actor.clan)) {
    return false;
  }
  // "Minions must burn 1 blood to attempt to block this action" — a minion
  // that cannot pay the toll cannot attempt at all (block-tax design).
  return blockTollFor(af, m, actor, state) !== null;
}

/**
 * "…cards REQUIRING Protean [pro]" — a card that requires one of
 * `disciplines` in ANY of its modes. The requirement is printed per mode (a
 * card requiring [pro] only at superior still "requires Protean"), and a
 * handler answers per mode, so all three are asked
 * (docs/store-plays-design.md §4). ONE function, because Gift of Proteus's
 * store and Powder of Rigidity's combat ban ask the same question
 * (docs/equip-unlocks-design.md §4).
 */
export function cardRequiresDiscipline(
  registry: HandlerRegistry,
  cardName: string,
  disciplines: string[],
): boolean {
  const h = registry[cardName];
  if (!h) return false;
  const modes: Array<DisciplineLevel | null> = [null, "basic", "superior"];
  return modes.some((m) =>
    (h.requiresDisciplines?.(m, undefined) ?? []).some((d) => disciplines.includes(d)),
  );
}

/**
 * How many votes this vampire has in `rf` — THE count. `votes` may go
 * either way; `for` and `against` may go only that way (a directed grant,
 * Protected District; Jason Newberry's "+2 when casting against a blood
 * hunt"). It is not the vampire's MAY-vote: the bars are `vampireMayVote`.
 *
 * One function because the question was asked three ways and all three
 * disagreed: the polling step counted everything, the abstain enumerator
 * asked only the title and the grants, and Saulot's Guiding Wisdom only the
 * title and `statics.votes` — so a titleless vampire with a rider or an aura
 * vote could cast votes nobody could make it abstain from.
 * docs/vote-changing-design.md §3.1
 */
export function vampireVotes(
  state: GameState,
  rf: ReferendumFrame,
  m: MinionState,
): { votes: number; for: number; against: number } {
  // Votes come from a printed title AND from cards that grant them
  // (Saulot's Guiding Wisdom represents "a unique Independent title worth
  // 2 votes", which is not one of the eleven VampireTitles).
  // Conductor: while its bearer is unlocked or acting, each unlocked or
  // acting vampire of that clan gets +1 vote.
  const singing = (x: MinionState) => !x.locked || rf.callingMinion === x.id;
  const choir = state.seats.flatMap((s) => s.minions).reduce((n, b) =>
    n + (singing(b) && isReady(b)
      ? b.attached.filter((p) => p.statics.choirVotes !== undefined && p.statics.choirVotes === m.clan && singing(m)).length
      : 0), 0);
  const caller = rf.callingMinion ? findMinion(state, rf.callingMinion) : null;
  const elder = caller && capacityOf(caller) < capacityOf(m)
    ? m.attached.reduce((n, p) => n + (p.statics.votesVsYoungerCaller ?? 0), 0)
    : 0;
  // Mithraic Cultist: "+1 vote while you control /Mithras/".
  const mithraicVotes = m.attached.some((p) => p.statics.mithraicCultist) &&
    getSeat(state, m.controller).minions.some((x) => x.name.startsWith("Mithras")) ? 1 : 0;
  const cardVotes = mithraicVotes + choir + elder + m.attached.reduce(
    (n, p) => n + (p.statics.votes ?? 0) + (m.title === null ? (p.statics.votesIfUntitled ?? 0) : 0) +
      (p.statics.votesPerGehennaCard && rf.variant === "political" ? gehennaCardsInPlayCount(state) : 0) +
      (p.statics.votesPerReadyBlackHand
        ? getSeat(state, p.controller ?? m.controller).minions.filter((x) =>
            x.kind === "vampire" && isReady(x) && isBlackHand(x)).length
        : 0) +
      (p.statics.votesPerOtherTitled && m.title === null
        ? state.seats.filter((s) => s.id !== m.controller).flatMap((s) => s.minions).filter((x) =>
            x.kind === "vampire" && isReady(x) && x.title !== null).length
        : 0) +
      (p.statics.votesPerReadyUniqueInfernal
        ? getSeat(state, m.controller).minions.filter((x) =>
            x.kind === "vampire" && isReady(x) && x.nonUnique !== true && isInfernal(x)).length
        : 0),
    0,
  );
  // Orun's vote is one per group of THREE cards on the Laibon, not one
  // per Orun that prints the sentence. Locked cards and cards played by
  // another Methuselah still count. Read live so a burned card stops counting.
  const orunVotes = m.sect === "laibon"
    ? Math.floor(m.attached.filter((p) => p.card.name === "Orun").length / 3)
    : 0;
  const tableVotes = m.title !== null ? 0 : state.seats.flatMap((s) => s.permanents).reduce((n, p) => {
    const g = p.statics.untitledClanVotes;
    return g && g.clan === m.clan ? Math.max(n, g.amount) : n;
  }, 0);
  // Anastasz di Zagreb: one vote fewer while another justicar is ready.
  const justicarPenalty =
    m.title === "justicar" && m.attached.some((p) => p.statics.fewerVoteIfOtherReadyJusticar) &&
    state.seats.some((s) => s.minions.some((x) => x.id !== m.id && x.title === "justicar" && isReady(x)))
      ? 1 : 0;
  const titleVotes = (m.title === null ? 0 : TITLE_VOTES[m.title]) + tableVotes - justicarPenalty +
    // "…3 additional votes in blood hunt referendums" (Imperator).
    (m.title === "imperator" && rf.variant === "bloodHunt" ? 3 : 0);
  // Global vote statics ("titled Brujah get +1 vote, Ventrue get −1",
  // New Carthage). CLAMPED at zero: a negative subtracts a Ventrue's
  // votes, it never hands their opponents votes against
  // (docs/politics-locations-design.md §2).
  // "Vampires who do not follow the Path of X get −1 vote" (Absolute
  // Tyranny superior) — scoped to this referendum, and clamped by the
  // same Math.max: a negative takes votes away, it never hands the
  // other side votes against (docs/path-cards-design.md §4).
  const refMod = (rf.voteModifiers ?? []).reduce((n, v) => {
    if (v.exceptPath !== undefined && vampirePath(m) === v.exceptPath) return n;
    // "Non-Anarch TITLES are worth -1 vote" (Fee Stake): a vampire
    // with no title has no title to devalue, and the clamp below is
    // what keeps a negative from handing anyone votes against.
    if (v.titledOnly && m.title == null) return n;
    if (v.notSect !== undefined && m.sect === v.notSect) return n;
    if (v.clan !== undefined && m.clan !== v.clan) return n;
    if (v.sect !== undefined && m.sect !== v.sect) return n;
    return n + v.amount;
  }, 0);
  // "While this Anarch is Toreador, they get +1 vote during
  // referendums THEY CALL" (Fee Stake: Boston/New York/Seattle) —
  // scoped to the calling vampire, which is a question only the
  // referendum frame can answer, so it cannot be a ConditionalStatic.
  const callerBonus =
    rf.callingMinion === m.id
      ? m.attached.reduce((n, p) => {
          const c = p.statics.votesWhenCalling;
          if (!c) return n;
          if (c.bearerClan && (m.clan === null || !c.bearerClan.includes(m.clan))) return n;
          // "…an additional vote FOR EACH COUNTER on this card" (Aura of
          // Invincibility), read now, so a counter added since counts.
          const others = c.perOtherControlled
            ? getSeat(state, m.controller).minions.filter((x) => x.id !== m.id && x.kind === "vampire" && x.title === c.perOtherControlled).length
            : 1;
          return n + c.amount * (c.perCounter ? (p.counters ?? 0) : others);
        }, 0)
      : 0;
  // "In the resulting blood hunt referendum, this vampire gets an
  // additional 2 votes" / "each anarch gets an additional vote" (Cloak of
  // Blood, Stealing Years) — counted INTO the total, not added after it.
  // The skip in the polling step means "this vampire has no voice"; a
  // rider that GIVES a titleless vampire a voice has to be inside the sum,
  // or the skip throws it away first (docs/torpor-prey-design.md §4).
  const referendumRider = (rf.extraVotes ?? []).reduce((n, r) => {
    if (r.minion !== undefined && r.minion !== m.id) return n;
    if (r.sect !== undefined && m.sect !== r.sect) return n;
    // "Each <clan> / each cardinal gets +1 vote" — read now, so a
    // vampire that left the ready region has lost it.
    if (r.clan !== undefined && (m.kind !== "vampire" || m.clan !== r.clan)) return n;
    if (r.title !== undefined && (m.kind !== "vampire" || m.title !== r.title)) return n;
    return n + r.amount;
  }, 0);
  // Votes a card gave THIS vampire are its own, cast with the rest of
  // its group [p. 47, Bewitching Oration]. docs/vampire-votes-design.md §4.3
  const granted = rf.minionVoteGrants?.[m.id];
  const votes = Math.max(
    0,
    titleVotes +
      cardVotes +
      orunVotes +
      auraBonus(state, m, "votes") +
      // "While you control 1 or more locations, Neserian gets +1
      // vote" — a crypt card's conditional static, board-conditioned.
      conditionalStaticNoAction(state, m, "votes") +
      refMod +
      callerBonus +
      referendumRider +
      (granted?.any ?? 0),
  );
  // Votes that may go only ONE way: a directed grant ("+3 votes
  // against", Protected District) and "+2 votes when casting votes
  // AGAINST blood hunt referendums" (Jason Newberry). Kept apart from the
  // count rather than folded in (docs/crypt-wave-6.md §1).
  const bonus = { for: granted?.for ?? 0, against: granted?.against ?? 0 };
  for (const p of m.attached) {
    const vb = p.statics.voteBonus;
    if (!vb) continue;
    if (vb.variant !== undefined && vb.variant !== rf.variant) continue;
    if (vb.direction !== "against") bonus.for += vb.amount;
    if (vb.direction !== "for") bonus.against += vb.amount;
  }
  return { votes, for: bonus.for, against: bonus.against };
}

/** May this vampire cast votes in `rf` at all? Every bar on a VAMPIRE
 *  casting, in one place, so its title votes, the votes cards gave it and
 *  the votes it buys cannot disagree (p. 28: they are one group). Here
 *  rather than in the engine so a card offering to change a vampire's votes
 *  asks the same bars (docs/vote-changing-design.md §3.1).
 *  docs/vampire-votes-design.md §4.3 */
export function vampireMayVote(rf: ReferendumFrame, m: MinionState): boolean {
  // "A minion's votes and ballots can be used only when the minion is
  // ready" (p. 28).
  if (!isReady(m)) return false;
  // Forced to abstain this referendum (Scalpel Tongue, Telepathic Vote
  // Counting) — separate from usedSources, which means "spent".
  if (rf.abstaining?.includes(m.id)) return false;
  // "…or cast votes or ballots this turn" (Expulsion).
  if (m.expelledThisTurn) return false;
  const barred = rf.callerBans;
  if (barred && m.clan !== null && barred.clans.includes(m.clan) && m.controller !== barred.exceptSeat) return false;
  // "This vampire cannot cast votes or ballots" (Detection) — the same
  // bar with no expiry, carried by a card on the vampire
  // (docs/pay-to-unlock-design.md §4).
  if (m.attached.some((p) => p.statics.cannotCastVotes)) return false;
  // "This vampire may not cast votes or ballots during a referendum to
  // call a blood hunt ON THIS VAMPIRE" (The Hunt Club) — the same bar,
  // scoped to one referendum, so it is read HERE where the frame is in
  // hand rather than as an unconditional static.
  // docs/blood-hunt-answers-design.md §3
  if (
    rf.variant === "bloodHunt" &&
    rf.bloodHuntTarget === m.id &&
    m.attached.some((p) => p.statics.cannotCastVotesInOwnBloodHunt)
  ) {
    return false;
  }
  // "Non-<sect> vampires cannot cast votes or ballots" (p. 28).
  if (rf.voteRestriction && m.sect !== rf.voteRestriction.sect) return false;
  // "CAMARILLA vampires cannot cast votes or ballots during this
  // referendum" (Investiture) — the inverse gate, beside its sibling.
  // Like it, it bars VAMPIRES casting; the Edge, the calling card and a
  // Methuselah's card-granted votes are untouched.
  if (rf.voteBan && m.sect === rf.voteBan.sect) return false;
  if (rf.banCorrupted && Object.values(m.corruption ?? {}).some((n) => n > 0)) return false;
  return true;
}

/** May this vampire buy votes from this blood-vote offer now (Mob Rule,
 *  Rant!)? The one spelling of the offer's own conditions, read by the
 *  polling step and by `hasVoice`. */
export function bloodVoteOfferFor(
  rf: ReferendumFrame,
  offer: NonNullable<ReferendumFrame["bloodVoteOffers"]>[number],
  m: MinionState,
): boolean {
  if (!isReady(m) || m.kind !== "vampire" || m.blood < 1) return false;
  if (offer.minCapacity !== undefined && capacityOf(m) <= offer.minCapacity) return false;
  if (offer.sect !== undefined && m.sect !== offer.sect) return false;
  const spent = rf.bloodVotesBought?.[m.id] ?? 0;
  return !(offer.maxBloodPerMinion !== undefined && spent >= offer.maxBloodPerMinion);
}

/**
 * Can a card still be played INTO this referendum's polling step?
 *
 * "Cannot be used during a referendum that is automatically passing"
 * [PIB 20150105] [LSJ 19980107], and with `beforeVotes`, "only usable
 * during a referendum BEFORE votes and ballots are cast". A referendum whose
 * polling has ended (Vox Domini) takes nothing more either.
 *
 * ONE helper, because the rule was spelled at six sites and missing at
 * three: Elder Kindred Network, Bribes and Malkavian Rider Clause print
 * "before votes and ballots are cast" and were offered after them.
 * `settle` skips polling on an automatic pass, so that half is structural
 * today; it is kept so the guard does not depend on the loop.
 * docs/referendum-outcomes-design.md §3.3
 */
export function referendumOpenToPlay(
  rf: ReferendumFrame,
  opts: { beforeVotes?: boolean } = {},
): boolean {
  if (rf.autoPass || rf.pollingEnded) return false;
  return !opts.beforeVotes || rf.votes.length === 0;
}

/** Has this vampire anything to abstain FROM, or to change — votes it
 *  could cast, votes it could buy, or votes it has cast? A vampire with
 *  none of the three is a futile target (docs/futile-options-design.md).
 *  Not the bars: a vampire barred from voting may still have cast. */
export function hasVoice(state: GameState, rf: ReferendumFrame, m: MinionState): boolean {
  if (rf.votes.some((v) => v.minion === m.id)) return true;
  const v = vampireVotes(state, rf, m);
  if (v.votes + Math.max(v.for, v.against) > 0) return true;
  return (rf.bloodVoteOffers ?? []).some((o) => bloodVoteOfferFor(rf, o, m));
}

/**
 * Where a relocatable location card (Living Manse, Sacré-Cœur Cathedral)
 * may sit once its controller has changed: any minion the NEW controller
 * has that can carry it — the current holder if theirs, and any other
 * that is not barred from equipment or already holding its one-per-minion
 * class. Empty → the card is burned [RTR 19960112].
 */
export function locquipmentTargets(
  state: GameState,
  seat: SeatId,
  entry: PermanentInPlay,
  holderId: MinionId,
  registry: HandlerRegistry,
): MinionState[] {
  const ex = registry[entry.card.name]?.equipExclusive;
  return getSeat(state, seat).minions.filter((m) => {
    if (m.id === holderId) return true;
    if (cannotBeEquipped(m, "equipment")) return false;
    if (!ex) return true;
    return !m.attached.some((p) =>
      (ex.key !== undefined && p.tags.includes(ex.key)) ||
      (ex.also !== undefined && p.tags.includes(ex.also)) ||
      (ex.vehicle === true && p.tags.includes("vehicle")));
  });
}

/** Catalog group and ADV suffixes distinguish printings, not vampire names:
 *  the name two copies of one unique vampire share (self-contest, p. 17). */
export function contestName(m: MinionState): string {
  return m.kind === "vampire"
    ? m.name.replace(/\s*\((?:g\s*\d+(?:\s+adv)?|adv)\)\s*$/i, "").trim()
    : m.name;
}

/** Every other Methuselah holding a copy in a contest `seatId` is in
 *  (Clio's Kiss). `mine` is the seat's held card, `theirs` the rival's held
 *  copy; a copy that is not itself held cannot be yielded, so it is not
 *  listed. docs/clios-kiss-design.md */
export function contestRivalsOf(
  state: GameState,
  seatId: SeatId,
  vampiresOnly: boolean,
): Array<{ mine: string; seat: SeatId; theirs: string }> {
  const out: Array<{ mine: string; seat: SeatId; theirs: string }> = [];
  const me = getSeat(state, seatId);
  for (const held of me.contested ?? []) {
    if (vampiresOnly && held.minion?.kind !== "vampire") continue;
    const name = held.minion ? contestName(held.minion) : held.card.name;
    for (const s of state.seats) {
      if (s.ousted || s.id === seatId) continue;
      for (const other of s.contested ?? []) {
        const same =
          held.contestKey !== undefined
            ? other.contestKey === held.contestKey
            : (other.minion ? contestName(other.minion) : other.card.name) === name;
        if (same) out.push({ mine: held.card.id, seat: s.id, theirs: other.card.id });
      }
    }
  }
  return out;
}

/** A printed ADVANCED vampire ("(G2 ADV)" / "(ADV)" in the name). */
export function isAdvancedVampire(m: MinionState): boolean {
  return m.kind === "vampire" && /\((?:g\s*\d+\s+adv|adv)\)\s*$/i.test(m.name);
}
