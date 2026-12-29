/**
 * THE ENCODER of the value network (openspec siec-wartosci, D3 and D12;
 * docs/value-network-design.md §2).
 *
 * A position as ONE SEAT sees it, as numbers: five seat-relative slots, eight
 * zones per slot, an entity per card with its learned identity (a vocabulary
 * index) and a few small integers, and scalars.
 *
 * THE INFORMATION BOUNDARY IS THE WHOLE POINT. `encodePosition` takes
 * `redactFor(state, seat)` — the object a remote player is sent — and nothing
 * else. It reads from it:
 *  - every face-up card (minions, permanents, attached cards, the ash heap),
 *  - the seat's OWN hand, uncontrolled region and deck list,
 *  - counts and numbers that are public (pool, VP, hand and library sizes).
 * It never reads another seat's `deckList` (even with the open-decklists rule
 * on: that rule is a table courtesy, and a network that used it would not work
 * where lists are hidden), another seat's library or crypt, or any order a
 * face-down pile might still carry. What the masking blanked arrives as the
 * empty name and becomes `HIDDEN`; no card is special-cased by name.
 *
 * Pure: no engine run, no registry import, no randomness. The same masked
 * state and vocabulary always give the same numbers, and the numbers do not
 * depend on any order the state happened to keep (entities are sorted).
 */

import { capacityOf } from "../../engine/derived.ts";
import { TITLE_VOTES, type CardInstance, type GameState, type MinionState, type PermanentInPlay, type SeatId, type SeatState } from "../../engine/state.ts";
import { PAD, type CardVocabulary } from "./vocabulary.ts";

/** Bump when the layout or the meaning of any number changes. A model file names the one it was trained for.
 *  This is the version a NEW model is trained for; every version in `ENCODING_VERSIONS` stays readable
 *  (docs/value-encoding-v2-design.md §2: version 1 is still what every model up to gen-11 reads). */
export const ENCODING_VERSION = 1;
export const ENCODING_VERSIONS = [1, 2] as const;
export type EncodingVersion = (typeof ENCODING_VERSIONS)[number];

export const SLOTS = 5;
/** Slot order: self, prey, grand-prey, grand-predator, predator. */
export const SLOT_NAMES = ["self", "prey", "grand-prey", "grand-predator", "predator"] as const;

export const ZONES = 8;
export const ZONE = {
  ready: 0,
  torpor: 1,
  permanents: 2,
  ashHeap: 3,
  uncontrolled: 4,
  hand: 5,
  library: 6,
  crypt: 7,
} as const;
export const GROUPS = SLOTS * ZONES;

/** Attached cards an entity can carry (the rest are counted in a feature). */
export const ATTACHED = 6;
/** Small integers per entity; their meaning depends on the zone (docs §2.2). */
export const FEATS = 6;
/** `group, card, att x ATTACHED, feat x FEATS`. */
export const ENTITY_WIDTH = 2 + ATTACHED + FEATS;

export const SLOT_SCALARS = 12;
export const GLOBAL_SCALARS = 3;
export const SCALARS = SLOTS * SLOT_SCALARS + GLOBAL_SCALARS;

/** Version 2 (docs/value-encoding-v2-design.md §2): two more per-entity features (stun and corruption counters
 *  on a minion; the attached count moves to a fixed place), four more per-slot scalars (titled vampires, their
 *  printed votes, ready vampires that are locked, stunned minions) and the live frame as global scalars. */
export const FEATS_V2 = 8;
export const SLOT_SCALARS_V2 = 16;
export const GLOBAL_SCALARS_V2 = 3 + 17;

/** The sizes a version's network reads. Version 1's are the constants above, unchanged. */
export interface EncodingLayout {
  version: EncodingVersion;
  feats: number;
  entityWidth: number;
  slotScalars: number;
  globalScalars: number;
  scalars: number;
}
export function encodingLayout(version: number): EncodingLayout {
  if (version === 1) return { version: 1, feats: FEATS, entityWidth: ENTITY_WIDTH, slotScalars: SLOT_SCALARS, globalScalars: GLOBAL_SCALARS, scalars: SCALARS };
  if (version === 2) {
    return {
      version: 2, feats: FEATS_V2, entityWidth: 2 + ATTACHED + FEATS_V2, slotScalars: SLOT_SCALARS_V2,
      globalScalars: GLOBAL_SCALARS_V2, scalars: SLOTS * SLOT_SCALARS_V2 + GLOBAL_SCALARS_V2,
    };
  }
  throw new Error(`unknown encoding version ${String(version)}`);
}

/** An encoded position: flat integers/numbers, ready to store and to feed the network. */
export interface EncodedPosition {
  version: number;
  /** `SCALARS` numbers: five slots of `SLOT_SCALARS`, then the global ones. */
  scalars: number[];
  /** `ENTITY_WIDTH` numbers per entity, sorted canonically. */
  entities: number[];
}

/** The live seats in table order (an ousted seat is out of the ring before it is walked). */
function standing(state: GameState): SeatState[] {
  return state.seats.filter((s) => !s.ousted);
}

/**
 * Which seat sits in each of the five slots, as seen from `me`: self, prey,
 * grand-prey, grand-predator, predator (null for an empty slot). Filled in the
 * priority prey, predator, grand-prey, grand-predator, one slot per seat, so
 * small tables fill the near relations first.
 */
export function slotSeats(state: GameState, me: SeatId): Array<SeatState | null> {
  const self = state.seats.find((s) => s.id === me) ?? null;
  const ring = standing(state);
  const out: Array<SeatState | null> = [self, null, null, null, null];
  const at = ring.findIndex((s) => s.id === me);
  if (at < 0) return out;
  const n = ring.length;
  const placed = new Set<SeatId>([me]);
  const put = (slot: number, offset: number): void => {
    const s = ring[(((at + offset) % n) + n) % n];
    if (!s || placed.has(s.id)) return;
    placed.add(s.id);
    out[slot] = s;
  };
  put(1, 1);
  put(4, -1);
  put(2, 2);
  put(3, -2);
  return out;
}

function turnFrame(state: GameState): { seat: SeatId; turn: number } | null {
  for (const f of state.frames) if (f.kind === "turn") return { seat: f.seat, turn: f.turnNumber };
  return null;
}

const clampInt = (n: number, hi: number): number => Math.max(0, Math.min(hi, Math.round(n)));

class Builder {
  readonly rows: number[][] = [];
  readonly feats: number;
  readonly width: number;
  constructor(readonly vocab: CardVocabulary, readonly version: EncodingVersion = 1) {
    const l = encodingLayout(version);
    this.feats = l.feats;
    this.width = l.entityWidth;
  }

  add(group: number, card: number, att: number[], feats: number[]): void {
    const a = att.slice(0, ATTACHED).sort((x, y) => x - y);
    while (a.length < ATTACHED) a.push(PAD);
    const f = feats.slice(0, this.feats);
    while (f.length < this.feats) f.push(0);
    this.rows.push([group, card, ...a, ...f]);
  }

  /** One entity per distinct card with its copy count in feature 0. */
  addCounted(group: number, names: Iterable<string>): void {
    const counts = new Map<number, number>();
    for (const name of names) {
      const i = this.vocab.index(name);
      counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    for (const [card, n] of counts) this.add(group, card, [], [clampInt(n, 99)]);
  }

  /** The rows in canonical order, flattened. */
  flat(): number[] {
    this.rows.sort((p, q) => {
      for (let i = 0; i < this.width; i++) if (p[i] !== q[i]) return p[i]! - q[i]!;
      return 0;
    });
    return this.rows.flat();
  }
}

function attachedIndices(vocab: CardVocabulary, attached: readonly PermanentInPlay[]): number[] {
  return attached.map((p) => vocab.index(p.card.name));
}

function minionFeats(m: MinionState, version: EncodingVersion): number[] {
  const v1 = [
    clampInt(m.blood, 99),
    clampInt(capacityOf(m), 99),
    m.locked ? 1 : 0,
    clampInt(m.bleedAmount, 20),
    clampInt(m.strength, 20),
    clampInt(m.attached.length, 20),
  ];
  if (version === 1) return v1;
  return [...v1, clampInt(m.counters?.["stun"] ?? 0, 20), clampInt(corruptionOn(m), 20)];
}

/** Every corruption counter on a minion, whoever placed it: on the table they are public. */
function corruptionOn(m: MinionState): number {
  let n = 0;
  for (const v of Object.values(m.corruption ?? {})) n += v;
  return n;
}

/** The own seat's remaining library: the deck list minus what the owner can see has left it (as `SearchAgent.determinize` counts). */
function remainingLibrary(s: SeatState): string[] {
  const dl = s.deckList;
  if (!dl) return [];
  const left = new Map<string, number>();
  for (const name of dl.library) left.set(name, (left.get(name) ?? 0) + 1);
  const spend = (name: string): void => {
    const n = left.get(name);
    if (n === undefined || name === "") return;
    if (n <= 1) left.delete(name);
    else left.set(name, n - 1);
  };
  for (const c of s.hand) spend(c.name);
  for (const c of s.ashHeap ?? []) if (c.crypt !== true) spend(c.name);
  for (const p of s.permanents) spend(p.card.name);
  for (const m of s.minions) for (const p of m.attached) spend(p.card.name);
  const out: string[] = [];
  for (const [name, n] of left) for (let i = 0; i < n; i++) out.push(name);
  return out;
}

/** The own seat's remaining crypt: the deck list minus every vampire the owner can see out of it. */
function remainingCrypt(s: SeatState): string[] {
  const dl = s.deckList;
  if (!dl) return [];
  const left = new Map<string, number>();
  for (const name of dl.crypt) left.set(name, (left.get(name) ?? 0) + 1);
  const spend = (name: string): void => {
    const n = left.get(name);
    if (n === undefined || name === "") return;
    if (n <= 1) left.delete(name);
    else left.set(name, n - 1);
  };
  for (const m of s.minions) spend(m.name);
  for (const u of s.uncontrolled) spend(u.card.name);
  for (const c of s.ashHeap ?? []) if (c.crypt === true) spend(c.name);
  const out: string[] = [];
  for (const [name, n] of left) for (let i = 0; i < n; i++) out.push(name);
  return out;
}

function handNames(hand: readonly CardInstance[]): string[] {
  // A card the masking blanked is not an entity: another seat's hand is a count.
  return hand.filter((c) => c.name !== "").map((c) => c.name);
}

function encodeSeat(b: Builder, slot: number, s: SeatState, isSelf: boolean): void {
  const g = (zone: number): number => slot * ZONES + zone;
  const vocab = b.vocab;
  for (const m of s.minions) {
    b.add(m.inTorpor ? g(ZONE.torpor) : g(ZONE.ready), vocab.index(m.name), attachedIndices(vocab, m.attached), minionFeats(m, b.version));
  }
  for (const p of s.permanents) {
    b.add(g(ZONE.permanents), vocab.index(p.card.name), [], [p.locked ? 1 : 0, clampInt(p.counters ?? 0, 99), clampInt(p.stored?.length ?? 0, 20)]);
  }
  b.addCounted(g(ZONE.ashHeap), (s.ashHeap ?? []).map((c) => c.name));
  for (const u of s.uncontrolled) {
    const visible = u.card.name !== "";
    b.add(g(ZONE.uncontrolled), vocab.index(u.card.name), [], [clampInt(u.counters, 99), visible ? clampInt(u.card.capacity, 99) : 0, visible ? 1 : 0]);
  }
  b.addCounted(g(ZONE.hand), handNames(s.hand));
  if (isSelf) {
    // Composition only, never order: the library and the crypt are face down to their owner too.
    b.addCounted(g(ZONE.library), remainingLibrary(s));
    b.addCounted(g(ZONE.crypt), remainingCrypt(s));
  }
}

function slotScalars(state: GameState, s: SeatState | null, turn: { seat: SeatId } | null, version: EncodingVersion = 1): number[] {
  if (!s) return new Array<number>(encodingLayout(version).slotScalars).fill(0);
  let capacity = 0;
  let minions = 0;
  for (const m of s.minions) {
    minions++;
    if (!m.inTorpor) capacity += capacityOf(m);
  }
  let counters = 0;
  for (const u of s.uncontrolled) counters += u.counters;
  const v1 = [
    1,
    s.ousted ? 1 : 0,
    s.pool,
    s.victoryPoints,
    s.hand.length,
    s.library.length,
    s.crypt.length,
    minions,
    capacity,
    counters,
    state.edge === s.id ? 1 : 0,
    turn?.seat === s.id ? 1 : 0,
  ];
  if (version === 1) return v1;
  let titled = 0;
  let titleVotes = 0;
  let lockedReady = 0;
  let stunned = 0;
  for (const m of s.minions) {
    if (m.title) {
      titled++;
      titleVotes += TITLE_VOTES[m.title] ?? 0;
    }
    if (!m.inTorpor && m.kind === "vampire" && m.locked) lockedReady++;
    if ((m.counters?.["stun"] ?? 0) > 0) stunned++;
  }
  return [...v1, titled, titleVotes, lockedReady, stunned];
}

const PHASES = ["unlock", "master", "minion", "influence", "discard"];
const ACTION_KINDS = ["bleed", "hunt", "leaveTorpor", "diablerize", "rescue", "cardEffect"];
const ACTION_STEPS = ["announce", "A", "B", "C", "blocked", "afterResolution"];
const COMBAT_STEPS = ["beforeRange", "range", "beforeStrikes", "chooseStrike", "beforeResolution", "damageResolution",
  "wouldGoTorpor", "afterStrikeDamage", "grantAdditionalStrikes", "press", "endOfRound"];
const REF_STEPS = ["terms", "polling", "afterResolution", "afterEffects"];
/** 1-based place in a list, 0 for absent or unknown (a new engine value never throws). */
const place = (list: readonly string[], v: unknown): number => list.indexOf(String(v)) + 1;

/**
 * The live frame, as public facts only (version 2): the turn's phase, the innermost action (kind, step, who acts
 * and who is targeted as slots, political), combat (round, range, step, who is in it as slots) and referendum
 * (variant, step, the caller as a slot). Slots are seat-relative, 0 = none, 1..5 = self..predator.
 */
function frameScalars(state: GameState, slots: Array<SeatState | null>): number[] {
  const slotOf = (seat: SeatId | null | undefined): number => {
    if (!seat) return 0;
    const i = slots.findIndex((s) => s?.id === seat);
    return i < 0 ? 0 : i + 1;
  };
  const ownerOf = (minion: string | null | undefined): SeatId | null => {
    if (!minion) return null;
    for (const s of state.seats) if (s.minions.some((m) => m.id === minion)) return s.id;
    return null;
  };
  let phase = 0;
  let action: Record<string, unknown> | null = null;
  let combat: Record<string, unknown> | null = null;
  let ref: Record<string, unknown> | null = null;
  for (const f of state.frames as unknown as Array<Record<string, unknown>>) {
    if (f["kind"] === "turn") phase = place(PHASES, f["phase"]);
    else if (f["kind"] === "action") action = f;
    else if (f["kind"] === "combat") combat = f;
    else if (f["kind"] === "referendum") ref = f;
  }
  const edge = slotOf(state.edge ?? null);
  return [
    phase,
    edge,
    action ? 1 : 0,
    action ? place(ACTION_KINDS, action["actionKind"]) : 0,
    action ? place(ACTION_STEPS, action["step"]) : 0,
    action ? slotOf(action["actingSeat"] as SeatId) : 0,
    action ? slotOf(action["target"] as SeatId | null) : 0,
    action?.["political"] === true ? 1 : 0,
    action?.["directed"] === true ? 1 : 0,
    combat ? 1 : 0,
    combat ? clampInt(Number(combat["round"] ?? 0), 20) : 0,
    combat ? (combat["range"] === "long" ? 2 : 1) : 0,
    combat ? place(COMBAT_STEPS, combat["step"]) : 0,
    combat ? slotOf(ownerOf(combat["opposing"] as string)) : 0,
    ref ? 1 : 0,
    ref ? place(REF_STEPS, ref["step"]) * (ref["variant"] === "bloodHunt" ? -1 : 1) : 0,
    ref ? slotOf(ref["caller"] as SeatId) : 0,
  ];
}

/**
 * Encode the position `masked` (= `redactFor(state, seat)`) as `seat` sees it.
 * `vocab` turns card names into indices and counts the names it does not know.
 */
export function encodePosition(masked: GameState, seat: SeatId, vocab: CardVocabulary, version: EncodingVersion = ENCODING_VERSION as EncodingVersion): EncodedPosition {
  const slots = slotSeats(masked, seat);
  const turn = turnFrame(masked);
  const b = new Builder(vocab, version);
  slots.forEach((s, i) => {
    if (s) encodeSeat(b, i, s, i === 0);
  });
  const scalars: number[] = [];
  for (const s of slots) scalars.push(...slotScalars(masked, s, turn, version));
  scalars.push(
    turn?.turn ?? 0,
    masked.maxTurns != null && turn ? Math.max(0, masked.maxTurns - turn.turn) : 99,
    standing(masked).length,
  );
  if (version === 2) scalars.push(...frameScalars(masked, slots));
  return { version, scalars, entities: b.flat() };
}
