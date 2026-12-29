/**
 * WHAT THE PLANNER GUESSES IS IN THE OTHER SEATS' HANDS AND LIBRARIES
 * (openspec siec-wartosci-v2, V3.1; docs/value-network-design.md §11).
 *
 * A plan plays the coming turn out on a WORLD: a copy of the masked state with
 * every face-down card it will need given a name. This module builds world `k`
 * from three things only: the masked state, the planning seat and a seed. It
 * reads nothing else about the game. What a seat cannot see stays a guess:
 *
 *  - its OWN library: the composition it knows (`ownPiles`, else its deck list
 *    minus what has left the library) in a seeded order (p. 14: the order is
 *    hidden even from the owner);
 *  - another seat's face-down hand cards and library:
 *      - table rule `openDecklists` on, so the masked state carries that seat's
 *        list: the list minus every card of it that is face up (ash heaps, cards
 *        in play, attached cards, hand cards the planning seat has been shown),
 *        dealt without replacement;
 *      - otherwise a belief from what is face up: each PUBLIC reference list (the
 *        preconstructed decks and published tournament decks in the registry —
 *        never a playtest deck, never the seat's real list) gets the weight
 *        `exp(BELIEF_BETA · overlap)`, where `overlap` counts that seat's face-up
 *        library cards (with copies) and face-up crypt cards the list contains;
 *        one list with an overlap above zero is drawn by weight and its unseen
 *        cards are dealt. When no list
 *        overlaps at all, the cards are drawn from the DISCIPLINE PRIOR: reaction
 *        and combat cards that need a discipline the seat's face-up vampires
 *        have, weighted by how often the reference lists play them, less the
 *        copies already in that seat's ash heap.
 *
 * Crypts stay face down: a world is played for one turn, and nobody brings out a
 * vampire during another Methuselah's turn.
 */

import { simCopy } from "../sim-copy.ts";
import registry from "../../cards/registry.json";
import { FACE_DOWN } from "../../engine/agent.ts";
import type { CardInstance, GameState, MinionState, PermanentInPlay, SeatId, SeatState } from "../../engine/state.ts";
import { hashSeed, Rng } from "./rng.ts";
import { isBotExcludedDeck } from "../../cards/house-decks.ts";

/** How sharply a reference list's weight grows with its overlap with what is face up. */
export const BELIEF_BETA = 1;

interface RegistryCard {
  kind: "library" | "crypt";
  name: string;
  types?: string[];
  disciplines?: string[] | Record<string, string>;
}
interface RegistryShape {
  entries: Record<string, { card: RegistryCard }>;
  precons: Array<{ set: string; name: string; cards: Array<{ id: number; copies: number }> }>;
}

/** A public reference list: library card name to copies, and its crypt card names. */
export interface ReferenceDeck {
  key: string;
  library: Map<string, number>;
  crypt: Set<string>;
}

let refCache: ReferenceDeck[] | null = null;
/** The public lists the belief may draw from: every preconstructed and published tournament deck in the registry (house decks excluded, src/cards/house-decks.ts). */
export function referenceDecks(): ReferenceDeck[] {
  if (refCache) return refCache;
  const reg = registry as unknown as RegistryShape;
  refCache = reg.precons.filter((p) => !isBotExcludedDeck(p.set)).map((p) => {
    const library = new Map<string, number>();
    const crypt = new Set<string>();
    for (const { id, copies } of p.cards) {
      const card = reg.entries[String(id)]?.card;
      if (!card) continue;
      if (card.kind === "crypt") crypt.add(card.name);
      else library.set(card.name, (library.get(card.name) ?? 0) + copies);
    }
    return { key: `${p.set}|${p.name}`, library, crypt };
  });
  return refCache;
}

interface PriorCard {
  name: string;
  /** Copies over every reference list. */
  copies: number;
  disciplines: string[];
}
let priorCache: PriorCard[] | null = null;
/** Reaction and combat cards that need a discipline, with how often the reference lists play them. */
export function disciplinePrior(): PriorCard[] {
  if (priorCache) return priorCache;
  const reg = registry as unknown as RegistryShape;
  const byName = new Map<string, RegistryCard>();
  for (const { card } of Object.values(reg.entries)) if (card.kind === "library") byName.set(card.name, card);
  const copies = new Map<string, number>();
  for (const d of referenceDecks()) for (const [name, n] of d.library) copies.set(name, (copies.get(name) ?? 0) + n);
  const out: PriorCard[] = [];
  for (const [name, n] of copies) {
    const card = byName.get(name);
    if (!card) continue;
    const types = card.types ?? [];
    if (!types.includes("Reaction") && !types.includes("Combat")) continue;
    const disciplines = Array.isArray(card.disciplines) ? card.disciplines.map((d) => d.toLowerCase()) : [];
    if (disciplines.length === 0) continue;
    out.push({ name, copies: n, disciplines });
  }
  out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  priorCache = out;
  return out;
}

const LIB_ID = /^(.*)-lib-\d+$/;

/** The seat a library card instance was dealt to, from its id (`<seat>-lib-<n>`), or null for any other card. */
function libraryOwner(id: string): SeatId | null {
  const m = LIB_ID.exec(id);
  return m ? (m[1] as SeatId) : null;
}

const add = (m: Map<string, number>, name: string, n = 1): void => {
  m.set(name, (m.get(name) ?? 0) + n);
};

/** What is face up of `seat`'s cards, read from the masked state. */
export interface FaceUp {
  /** Library cards out of the library and visible: name to copies. */
  library: Map<string, number>;
  /** Crypt cards face up: names, with repeats. */
  crypt: string[];
  /** Disciplines of its face-up vampires (lowercase codes). */
  disciplines: Set<string>;
  /** Its ash heap's library cards: name to copies. */
  ashHeap: Map<string, number>;
}

export function faceUpOf(masked: GameState, seat: SeatId): FaceUp {
  const library = new Map<string, number>();
  const ashHeap = new Map<string, number>();
  const crypt: string[] = [];
  const disciplines = new Set<string>();
  const seen = new Set<string>();
  const library1 = (c: CardInstance): void => {
    if (c.name === FACE_DOWN || seen.has(c.id) || libraryOwner(c.id) !== seat) return;
    seen.add(c.id);
    add(library, c.name);
  };
  const entry = (p: PermanentInPlay): void => library1(p.card);
  const minion = (m: MinionState): void => {
    if (libraryOwner(m.id) === seat) library1({ id: m.id, name: m.name });
    else if ((m.owner ?? m.controller) === seat && !seen.has(m.id)) {
      // A crypt card in play is face up, whoever controls it now.
      seen.add(m.id);
      crypt.push(m.name);
    }
    for (const p of m.attached) entry(p);
  };
  for (const s of masked.seats) {
    for (const m of s.minions) minion(m);
    for (const p of s.permanents) entry(p);
    for (const c of s.ashHeap ?? []) {
      if (c.name === FACE_DOWN || seen.has(c.id)) continue;
      if (libraryOwner(c.id) === seat) {
        library1(c);
        add(ashHeap, c.name);
      } else if (s.id === seat && !LIB_ID.test(c.id)) {
        seen.add(c.id);
        crypt.push(c.name);
      }
    }
  }
  const me = masked.seats.find((s) => s.id === seat);
  for (const c of me?.hand ?? []) library1(c);
  for (const m of me?.minions ?? []) {
    if (m.kind !== "vampire") continue;
    for (const d of Object.keys(m.disciplines ?? {})) disciplines.add(d.toLowerCase());
  }
  return { library, crypt, disciplines, ashHeap };
}

/** A list's cards not accounted for by what is face up, as a flat array of names (with copies). */
function unseen(list: Map<string, number>, faceUp: Map<string, number>): string[] {
  const out: string[] = [];
  for (const [name, n] of list) {
    const left = n - (faceUp.get(name) ?? 0);
    for (let i = 0; i < left; i++) out.push(name);
  }
  return out;
}

const counts = (names: readonly string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const n of names) add(m, n);
  return m;
};

/** How a seat's hidden cards were guessed in a world (for the tests and the log). */
export type BeliefSource = "own" | "list" | `ref:${string}` | "prior" | "none";

export interface World {
  state: GameState;
  sources: Record<SeatId, BeliefSource>;
}

/** The reference list drawn for `seat`, or null when none overlaps what is face up. */
export function pickReference(faceUp: FaceUp, rng: Rng): ReferenceDeck | null {
  const decks = referenceDecks();
  const overlaps = decks.map((d) => {
    let o = 0;
    for (const [name, n] of faceUp.library) o += Math.min(n, d.library.get(name) ?? 0);
    for (const name of faceUp.crypt) if (d.crypt.has(name)) o++;
    return o;
  });
  const top = Math.max(0, ...overlaps);
  if (top === 0) return null;
  // Only lists that hold something the seat has shown are candidates: with dozens of lists, the ones that
  // hold nothing of it would otherwise outweigh the one that matches a single card. Shifted by the top
  // overlap: the same weights, without overflow.
  return decks[rng.weighted(overlaps.map((o) => (o > 0 ? Math.exp(BELIEF_BETA * (o - top)) : 0)))]!;
}

/** Fill the face-down slots in order (hand first, then library) from `deal`, until it runs out. */
function fill(cards: CardInstance[], deal: () => string | null): void {
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i]!;
    if (c.name !== FACE_DOWN) continue;
    const name = deal();
    if (name === null) return;
    cards[i] = { ...c, name };
  }
}

function fillOwn(s: SeatState, seat: SeatId, masked: GameState, rng: Rng): BeliefSource {
  // The composition of its own library is the seat's to know (owner ruling 2026-09-06); the order is not.
  const own = (s as SeatState & { ownPiles?: { library: string[] } }).ownPiles?.library;
  let pool: string[] | null = own ? [...own] : null;
  if (!pool && s.deckList) pool = unseen(counts(s.deckList.library), faceUpOf(masked, seat).library);
  if (!pool) return "none";
  rng.shuffle(pool);
  let i = 0;
  s.library = s.library.map((c) => ({ ...c, name: pool![i++] ?? c.name }));
  return "own";
}

function fillOther(s: SeatState, masked: GameState, rng: Rng): BeliefSource {
  const faceUp = faceUpOf(masked, s.id);
  // Every library card is a guess, whatever name the masked copy carries; a hand card is a guess only when face down.
  s.library = s.library.map((c) => ({ ...c, name: FACE_DOWN }));
  const slots = (): CardInstance[][] => [s.hand, s.library];
  if (masked.openDecklists === true && s.deckList) {
    const pool = rng.shuffle(unseen(counts(s.deckList.library), faceUp.library));
    let i = 0;
    for (const zone of slots()) fill(zone, () => pool[i++] ?? null);
    return "list";
  }
  const ref = pickReference(faceUp, rng);
  if (ref) {
    const pool = rng.shuffle(unseen(ref.library, faceUp.library));
    let i = 0;
    for (const zone of slots()) fill(zone, () => pool[i++] ?? null);
    return `ref:${ref.key}`;
  }
  const prior = disciplinePrior().filter((p) => p.disciplines.some((d) => faceUp.disciplines.has(d)));
  const weights = prior.map((p) => Math.max(0, p.copies - (faceUp.ashHeap.get(p.name) ?? 0)));
  if (!weights.some((w) => w > 0)) return "none";
  for (const zone of slots()) fill(zone, () => prior[rng.weighted(weights)]!.name);
  return "prior";
}

/**
 * World `seed` for `seat`: a fresh copy of `masked` (never `masked` itself, whose frames are the live game's)
 * with the face-down cards named as the header says. Deterministic in (masked, seat, seed); each seat draws
 * from its own stream, so one seat's guess does not move another's.
 */
export function sampleWorld(masked: GameState, seat: SeatId, seed: number): World {
  // simCopy, not structuredClone: the same private copy (the logs are append-only and only the seats are filled
  // in below), at a fraction of the cost — the last full clone on the planner's path (deep-search-design §3).
  const state = simCopy(masked);
  const sources: Record<SeatId, BeliefSource> = {};
  state.seats.forEach((s, i) => {
    const rng = new Rng(hashSeed(seed, 0xbe1, i));
    if (s.id === seat) sources[s.id] = fillOwn(s, seat, masked, rng);
    else if (s.ousted) sources[s.id] = "none";
    else sources[s.id] = fillOther(s, masked, rng);
  });
  return { state, sources };
}
