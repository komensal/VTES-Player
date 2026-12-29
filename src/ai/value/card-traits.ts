/**
 * FIXED CARD TRAITS (openspec siec-wartosci-v2, V4; docs/value-network-design.md §11).
 *
 * The vocabulary holds every registry card, but self-play deals a few dozen decks,
 * so most embedding rows never see a gradient. Training therefore represents a
 * card as `emb[card] + T(traits[card])`, where `traits` is this fixed vector read
 * from the printed card and `T` is learned: a card never seen in training still
 * gets a representation from what it prints. The export folds both into the one
 * embedding matrix, so nothing here runs at inference.
 *
 * Only the registry is read, so the vector is the same on every machine. The
 * layout is derived from the registry (the disciplines and clans that occur in
 * it, sorted), and the file written for a run names every feature.
 */

import registry from "../../cards/registry.json";
import { SPECIALS } from "./vocabulary.ts";

export const TRAITS_VERSION = 1;

interface RegistryCard {
  kind: "library" | "crypt";
  id: number;
  name: string;
  types?: string[];
  clans?: string[];
  clan?: string;
  disciplines?: string[] | Record<string, string>;
  poolCost?: number | null | object;
  bloodCost?: number | null | object;
  capacity?: number;
  group?: number | string;
  advanced?: boolean;
  cardText?: string;
}

const KINDS: Array<[string, (c: RegistryCard) => boolean]> = [
  ["kind:crypt", (c) => c.kind === "crypt"],
  ["kind:master", (c) => has(c, "Master")],
  ["kind:action", (c) => has(c, "Action")],
  ["kind:political", (c) => has(c, "Political Action")],
  ["kind:ally", (c) => has(c, "Ally")],
  ["kind:equipment", (c) => has(c, "Equipment")],
  ["kind:retainer", (c) => has(c, "Retainer")],
  ["kind:modifier", (c) => has(c, "Action Modifier")],
  ["kind:reaction", (c) => has(c, "Reaction")],
  ["kind:combat", (c) => has(c, "Combat")],
  ["kind:event", (c) => has(c, "Event")],
  ["kind:power", (c) => has(c, "Power")],
  ["kind:conviction", (c) => has(c, "Conviction")],
];
const SECTS = ["Camarilla", "Sabbat", "Anarch", "Independent", "Laibon"];
const BONUSES = ["bleed", "strength", "stealth", "intercept"];

function has(c: RegistryCard, type: string): boolean {
  return (c.types ?? []).includes(type);
}
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function cards(): RegistryCard[] {
  return Object.values((registry as unknown as { entries: Record<string, { card: RegistryCard }> }).entries).map((e) => e.card);
}

function disciplinesOf(c: RegistryCard): Map<string, number> {
  const out = new Map<string, number>();
  if (Array.isArray(c.disciplines)) for (const d of c.disciplines) out.set(d.toLowerCase(), 1);
  else if (c.disciplines) for (const [d, level] of Object.entries(c.disciplines)) out.set(d.toLowerCase(), level === "superior" ? 2 : 1);
  return out;
}

function clansOf(c: RegistryCard): string[] {
  return c.kind === "crypt" ? (c.clan ? [c.clan] : []) : [...(c.clans ?? [])];
}

/** The crypt text before the first merged/advanced part, which is where sect and votes are printed. */
function headText(c: RegistryCard): string {
  return (c.cardText ?? "").split(/\[MERGED\]/i, 1)[0]!;
}

export interface TraitTable {
  version: number;
  features: string[];
  /** krcg id -> vector (length `features.length`). */
  byId: Map<number, number[]>;
}

let cached: TraitTable | null = null;

/** The trait vector of every registry card. Deterministic: the same registry gives the same table. */
export function traitTable(): TraitTable {
  if (cached) return cached;
  const all = cards().sort((a, b) => a.id - b.id);
  // A vampire's disciplines and clan, and a library card's requirements, are separate features: "has
  // Dominate" and "needs Dominate" are different facts, and a linear map cannot split one shared column by kind.
  const disciplines = [...new Set(all.flatMap((c) => [...disciplinesOf(c).keys()]))].sort();
  const clans = [...new Set(all.flatMap(clansOf))].sort();
  const features = [
    ...KINDS.map(([k]) => k),
    "poolCost", "bloodCost", "capacity", "group", "advanced",
    ...disciplines.map((d) => `disc:${d}`),
    ...disciplines.map((d) => `req:${d}`),
    ...clans.map((c) => `clan:${c}`),
    ...clans.map((c) => `reqclan:${c}`),
    ...SECTS.map((s) => `sect:${s}`),
    "votes", "titled",
    ...BONUSES.map((b) => `printed:+${b}`),
  ];
  const discIndex = new Map(disciplines.map((d, i) => [d, i]));
  const clanIndex = new Map(clans.map((c, i) => [c, i]));
  const byId = new Map<number, number[]>();
  for (const c of all) {
    const v: number[] = KINDS.map(([, f]) => (f(c) ? 1 : 0));
    v.push(num(c.poolCost) / 4, num(c.bloodCost) / 4, num(c.capacity) / 11, num(Number(c.group)) / 7, c.advanced ? 1 : 0);
    const crypt = c.kind === "crypt";
    const dv = new Array<number>(disciplines.length).fill(0);
    const rv = new Array<number>(disciplines.length).fill(0);
    // A vampire: inferior 0.5, superior 1. A library card: 1 for each discipline it can be played with.
    for (const [d, level] of disciplinesOf(c)) (crypt ? dv : rv)[discIndex.get(d)!] = crypt ? level / 2 : 1;
    v.push(...dv, ...rv);
    const cv = new Array<number>(clans.length).fill(0);
    const rc = new Array<number>(clans.length).fill(0);
    for (const cl of clansOf(c)) (crypt ? cv : rc)[clanIndex.get(cl)!] = 1;
    v.push(...cv, ...rc);
    const head = headText(c);
    const first = c.kind === "crypt" ? (/^\s*(Camarilla|Sabbat|Anarch|Independent|Laibon)\b/.exec(head)?.[1] ?? "") : "";
    v.push(...SECTS.map((s) => (s === first ? 1 : 0)));
    const votes = c.kind === "crypt" ? Number(/(\d+)\s+votes?\b/i.exec(head)?.[1] ?? 0) : 0;
    v.push(votes / 4, c.kind === "crypt" && /\btitled\b|\b(prince|justicar|primogen|archbishop|bishop|cardinal|priscus|baron|inner circle|regent|kholo|magaji)\b/i.test(head) ? 1 : 0);
    const text = c.cardText ?? "";
    v.push(...BONUSES.map((b) => Math.min(3, Number(new RegExp(`\\+(\\d)\\s+${b}\\b`, "i").exec(text)?.[1] ?? 0)) / 3));
    byId.set(c.id, v);
  }
  cached = { version: TRAITS_VERSION, features, byId };
  return cached;
}

/**
 * The trait matrix for a vocabulary (its krcg ids in index order): one row per
 * vocabulary index, the specials (PAD, HIDDEN, UNKNOWN) and any id the registry
 * does not know as zero rows.
 */
export function traitsForVocabulary(
  ids: readonly number[],
  extra: readonly TraitBlock[] = [],
): { version: number; features: string[]; rows: number[][] } {
  const t = traitTable();
  const blocks: Array<{ features: string[]; byId: Map<number, number[]> }> = [t, ...extra];
  const features = blocks.flatMap((b) => b.features);
  const zero = new Array<number>(features.length).fill(0);
  const rows: number[][] = [];
  for (let i = 0; i < SPECIALS; i++) rows.push([...zero]);
  for (const id of ids) rows.push(blocks.flatMap((b) => b.byId.get(id) ?? new Array<number>(b.features.length).fill(0)));
  // Version 2 = the v1 traits followed by extra blocks (docs/value-encoding-v2-design.md §1).
  return { version: extra.length > 0 ? 2 : t.version, features, rows };
}

/** A block of extra fixed features per card (engine effects, text embedding), appended after the v1 traits. */
export interface TraitBlock {
  prefix: string;
  features: string[];
  byId: Map<number, number[]>;
}
