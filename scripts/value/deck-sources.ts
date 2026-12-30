/**
 * Extra self-play deck sources (docs/value-encoding-v2-design.md §3): tournament winners (TWDA), the owner's
 * exported decks, decks seen in game logs, and decks generated from the pool. Each source is a list of
 * `SourceDeck`s with a stable key, a draw weight and a builder; `DeckPool` adds them when the mix names them.
 *
 * Everything is deterministic from the files and the registry: the same files give the same keys, weights and
 * decks on every worker. The files are private and local (`data/`, ignored by git); the run records the mix.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import registry from "../../src/cards/registry.json";
import { importDeck } from "../../src/ui/deckimport.ts";
import type { DeckList } from "../../src/ui/decks.ts";
import { Rng, hashSeed } from "../../src/ai/value/rng.ts";

export interface SourceDeck {
  key: string;
  weight: number;
  build(seat: string): DeckList;
}

interface RegCard {
  kind: "library" | "crypt";
  id: number;
  name: string;
  types?: string[];
  clan?: string;
  clans?: string[];
  disciplines?: string[] | Record<string, string>;
  group?: number | string;
  capacity?: number;
  cardText?: string;
}

let regCache: Map<number, RegCard> | null = null;
function reg(): Map<number, RegCard> {
  if (!regCache) {
    regCache = new Map();
    const entries = (registry as unknown as { entries: Record<string, { card: RegCard; supported: boolean }> }).entries;
    for (const e of Object.values(entries)) if (e.supported) regCache.set(e.card.id, e.card);
  }
  return regCache;
}

const sha = (s: string): string => createHash("sha1").update(s).digest("hex");

function listOf(seat: string, crypt: number[], library: string[]): DeckList {
  return { kind: "deck", seat, crypt: crypt.map((id) => ({ id })), library: [...library] };
}

// ---------------------------------------------------------------------------------------------------------
// TWDA

interface TwdaCard { id: number; count: number; kind: "Crypt" | "Library"; types: string[] }
interface TwdaDeck { id: string; name: string; cards: TwdaCard[]; event?: { date?: string; players_count?: number } }

export interface TwdaInfo {
  /** Playable decks (every card supported), hold-out excluded. */
  decks: SourceDeck[];
  /** The fixed 10% kept for the bench only (by the deck id's hash). */
  holdout: SourceDeck[];
  /** Balancing key per deck key, for reports and tests. */
  cluster: Map<string, string>;
}

/** Is this TWDA deck in the bench-only hold-out? Fixed by its id, so it never changes between runs. */
export function isHoldout(twdaId: string): boolean {
  return parseInt(sha(twdaId).slice(0, 8), 16) % 10 === 0;
}

const PROFILE: Array<[string, (t: string[]) => boolean]> = [
  ["politics", (t) => t.includes("Political Action")],
  ["combat", (t) => t.includes("Combat")],
  ["reaction", (t) => t.includes("Reaction")],
  ["modifier", (t) => t.includes("Action Modifier")],
  ["ally", (t) => t.includes("Ally")],
  ["master", (t) => t.includes("Master")],
  ["action", (t) => t.includes("Action")],
];

/** (two main crypt disciplines, dominant library type): what the deck plays with, not who it is. */
export function clusterOf(cards: readonly TwdaCard[]): string {
  const disc = new Map<string, number>();
  for (const c of cards) {
    if (c.kind !== "Crypt") continue;
    const v = reg().get(c.id);
    const d = v?.disciplines;
    if (!d || Array.isArray(d)) continue;
    for (const [k, lvl] of Object.entries(d)) disc.set(k.toLowerCase(), (disc.get(k.toLowerCase()) ?? 0) + c.count * (lvl === "superior" ? 2 : 1));
  }
  const top = [...disc].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2).map(([k]) => k).sort();
  const prof = new Map<string, number>();
  for (const c of cards) {
    if (c.kind !== "Library") continue;
    for (const [name, f] of PROFILE) if (f(c.types)) { prof.set(name, (prof.get(name) ?? 0) + c.count); break; }
  }
  const main = [...prof].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? "none";
  return `${top.join("+")}/${main}`;
}

/** Year weight: the current game counts most (docs §3). */
export function yearWeight(year: number): number {
  return year >= 2020 ? 3 : year >= 2010 ? 1.5 : 1;
}

/** How much more often a deck of an archetype that won `wins` times is drawn (1: not in an archetype). */
export function archetypeBoost(wins: number | undefined): number {
  return wins && wins > 1 ? 1 + Math.log(wins) : 1;
}

export function loadTwda(file: string, archetypeFile?: string): TwdaInfo {
  const out: TwdaInfo = { decks: [], holdout: [], cluster: new Map() };
  if (!existsSync(file)) return out;
  const wins: Record<string, number> = archetypeFile && existsSync(archetypeFile) ? JSON.parse(readFileSync(archetypeFile, "utf-8")) : {};
  const raw = JSON.parse(readFileSync(file, "utf-8")) as Record<string, TwdaDeck> | TwdaDeck[];
  const all = (Array.isArray(raw) ? raw : Object.values(raw)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const rows: Array<{ deck: TwdaDeck; cluster: string; base: number }> = [];
  for (const d of all) {
    if (!d.cards.every((c) => reg().has(c.id))) continue;
    const crypt = d.cards.filter((c) => c.kind === "Crypt").reduce((n, c) => n + c.count, 0);
    const library = d.cards.filter((c) => c.kind === "Library").reduce((n, c) => n + c.count, 0);
    if (crypt < 12 || library < 40) continue;
    const year = Number((d.event?.date ?? "2000").slice(0, 4));
    const players = Math.max(10, d.event?.players_count ?? 10);
    rows.push({ deck: d, cluster: clusterOf(d.cards), base: yearWeight(year) * (1 + Math.log(players / 10)) });
  }
  // A cluster's total weight grows with the square root of its size, so a dominant archetype cannot crowd out the rest.
  const size = new Map<string, number>();
  for (const r of rows) size.set(r.cluster, (size.get(r.cluster) ?? 0) + 1);
  for (const r of rows) {
    const key = `twda|${r.deck.id}`;
    const cards = r.deck.cards;
    const deck: SourceDeck = {
      key,
      weight: (r.base / Math.sqrt(size.get(r.cluster)!)) * archetypeBoost(wins[r.deck.id]),
      build: (seat) => {
        const crypt: number[] = [];
        const library: string[] = [];
        for (const c of cards) for (let i = 0; i < c.count; i++) (c.kind === "Crypt" ? crypt.push(c.id) : library.push(reg().get(c.id)!.name));
        return listOf(seat, crypt, library);
      },
    };
    out.cluster.set(key, r.cluster);
    (isHoldout(r.deck.id) ? out.holdout : out.decks).push(deck);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// The owner's exported decks and the decks in game logs

/** Every `vtes-deck-export` file in `dir` (the "Export all decks" button), deduplicated by content. */
export function loadOwnerDecks(dir: string): SourceDeck[] {
  if (!existsSync(dir)) return [];
  const out = new Map<string, SourceDeck>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    let data: { kind?: string; decks?: Array<{ name: string; source: { kind: string; text?: string } }> };
    try {
      data = JSON.parse(readFileSync(path.join(dir, f), "utf-8"));
    } catch {
      continue;
    }
    if (data.kind !== "vtes-deck-export") continue;
    for (const d of data.decks ?? []) {
      if (d.source.kind !== "paste" || !d.source.text) continue;
      const probe = importDeck(d.source.text, "X").deck;
      if (!probe || probe.crypt.length < 12) continue;
      const key = `owner|${sha(JSON.stringify([probe.crypt.map((c) => c.id).sort(), [...probe.library].sort()])).slice(0, 12)}`;
      const text = d.source.text;
      out.set(key, { key, weight: 1, build: (seat) => importDeck(text, seat).deck! });
    }
  }
  return [...out.values()];
}

/** The decks of every game log's SETUP line, deduplicated by content; only fully supported ones. */
export function loadLogDecks(dir: string): SourceDeck[] {
  if (!existsSync(dir)) return [];
  const byName = new Map([...reg().values()].map((c) => [c.name, c]));
  const out = new Map<string, SourceDeck>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".log")).sort()) {
    const line = readFileSync(path.join(dir, f), "utf-8").split(/\r?\n/).find((l) => l.startsWith("SETUP "));
    if (!line) continue;
    let setup: { decks?: Array<{ kind?: string; crypt?: Array<{ id: number }>; library?: string[] }> };
    try {
      setup = JSON.parse(line.slice(6));
    } catch {
      continue;
    }
    for (const d of setup.decks ?? []) {
      if (d.kind !== "deck" || !d.crypt || !d.library || d.crypt.length < 12) continue;
      if (!d.crypt.every((c) => reg().has(c.id)) || !d.library.every((n) => byName.has(n))) continue;
      const crypt = d.crypt.map((c) => c.id);
      const library = [...d.library];
      const key = `logs|${sha(JSON.stringify([[...crypt].sort(), [...library].sort()])).slice(0, 12)}`;
      out.set(key, { key, weight: 1, build: (seat) => listOf(seat, crypt, library) });
    }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------
// Generated decks

function discOf(c: RegCard): Map<string, number> {
  const m = new Map<string, number>();
  const d = c.disciplines;
  if (d && !Array.isArray(d)) for (const [k, v] of Object.entries(d)) m.set(k.toLowerCase(), v === "superior" ? 2 : 1);
  return m;
}

/** Library cards a crypt can play: every printed Discipline (any one, for multi-Discipline and "or" cards is
 *  too fine to read here, so ALL printed ones must be present or none printed) and clan requirement met. */
function playableBy(card: RegCard, disc: Set<string>, clan: string): boolean {
  const req = Array.isArray(card.disciplines) ? card.disciplines.map((d) => d.toLowerCase()) : [];
  if (req.length > 0 && !req.some((d) => disc.has(d))) return false;
  const clans = card.clans ?? [];
  if (clans.length > 0 && !clans.includes(clan)) return false;
  const t = card.cardText ?? "";
  if (/^\s*Requires a (titled|Prince|Justicar|Baron|Bishop|Archbishop|Cardinal|Inner Circle)/i.test(t)) return false;
  return true;
}

/** A legal-shaped deck from one clan of adjacent groups and library cards it can play (docs §3, "random"). */
export function generatedDeck(n: number, seat: string): DeckList {
  const rng = new Rng(hashSeed(0x9e11d, n));
  const crypt = [...reg().values()].filter((c) => c.kind === "crypt" && !/\bImbued\b/.test(c.cardText ?? "")).sort((a, b) => a.id - b.id);
  const library = [...reg().values()].filter((c) => c.kind === "library").sort((a, b) => a.id - b.id);
  for (let attempt = 0; attempt < 20; attempt++) {
    const anchor = rng.pick(crypt);
    const g = Number(anchor.group) || 1;
    const mates = crypt.filter((c) => c.clan === anchor.clan && Math.abs((Number(c.group) || 1) - g) <= 1 && (Number(c.group) === g || Number(c.group) === g + 1 || Number(c.group) === g - 1));
    if (mates.length < 4) continue;
    const ids: number[] = [];
    while (ids.length < 12) ids.push(rng.pick(mates).id);
    const disc = new Set<string>();
    for (const id of ids) for (const k of discOf(reg().get(id)!).keys()) disc.add(k);
    const pool = library.filter((c) => playableBy(c, disc, anchor.clan ?? ""));
    const masters = pool.filter((c) => c.types?.includes("Master"));
    const rest = pool.filter((c) => !c.types?.includes("Master") && !(c.types ?? []).includes("Event"));
    if (masters.length < 5 || rest.length < 15) continue;
    const lib: string[] = [];
    const add = (from: RegCard[], copies: number): void => {
      const c = rng.pick(from);
      for (let i = 0; i < copies; i++) lib.push(c.name);
    };
    while (lib.length < 18) add(masters, 1 + rng.int(2));
    while (lib.length < 75) add(rest, 1 + rng.int(4));
    return listOf(seat, ids, lib.slice(0, 75));
  }
  throw new Error(`generated deck ${n}: no clan with enough cards`);
}

export function generatedDecks(count: number): SourceDeck[] {
  return Array.from({ length: count }, (_, n) => ({ key: `random|${n}`, weight: 1, build: (seat: string) => generatedDeck(n, seat) }));
}
