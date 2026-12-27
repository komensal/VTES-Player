/**
 * Facts the owner's soft rules read (docs/value-search-bot-design.md §7).
 *
 * Everything here is either the viewer's own deck list (a player knows the deck they built, owner ruling
 * 2026-09-06) or face-up information: card TYPES of cards the table has seen, seat pools, minions in play.
 * Card TEXT is never read: types come from the registry, the same source the value network's card traits use.
 */

import registry from "../cards/registry.json" with { type: "json" };
import { cardSpecs } from "../cards/effects/cards.ts";
import { combatRolesOf } from "../cards/effects/summary.ts";
import type { PlayerView } from "../engine/agent.ts";
import type { CombatRole } from "../engine/options.ts";
import type { MinionState, SeatId } from "../engine/state.ts";
import { predatorOf } from "./seats.ts";

let typesByName: Map<string, readonly string[]> | null = null;

/** The printed types of a library card by name ([] for a crypt card or an unknown name). */
export function cardTypes(name: string): readonly string[] {
  if (!typesByName) {
    typesByName = new Map();
    const entries = (registry as unknown as { entries: Record<string, { card: { kind: string; name: string; types?: string[] } }> }).entries;
    for (const e of Object.values(entries)) {
      if (e.card.kind === "library") typesByName.set(e.card.name, e.card.types ?? []);
    }
  }
  return typesByName.get(name) ?? [];
}

let disciplinesByName: Map<string, readonly string[]> | null = null;

/** The disciplines printed on a library card's requirement line (registry; [] when none). */
export function cardDisciplines(name: string): readonly string[] {
  if (!disciplinesByName) {
    disciplinesByName = new Map();
    const entries = (registry as unknown as { entries: Record<string, { card: { kind: string; name: string; disciplines?: string[] } }> }).entries;
    for (const e of Object.values(entries)) {
      if (e.card.kind === "library" && Array.isArray(e.card.disciplines)) disciplinesByName.set(e.card.name, e.card.disciplines);
    }
  }
  return disciplinesByName.get(name) ?? [];
}

/** Could this minion play the card, by its printed disciplines alone? Rough on purpose: a card with no
 *  discipline is playable, a card with several needs any one of them. */
export function mayPlayByDiscipline(m: MinionState, name: string): boolean {
  const need = cardDisciplines(name);
  return need.length === 0 || need.some((d) => m.disciplines[d.toLowerCase()] !== undefined);
}

let rolesByName: Map<string, ReadonlySet<CombatRole>> | null = null;

/**
 * Every fight role any printed version of a library card has (docs/value-search-bot-design.md §9). Read
 * from the card DEFINITIONS, which are public — every player knows what a card in their hand does. A
 * hand-rolled card with no spec reports none.
 */
export function cardCombatRoles(name: string, when: "any" | "firstRound" = "any"): ReadonlySet<CombatRole> {
  if (!rolesByName || !firstRoundRolesByName) {
    rolesByName = new Map();
    firstRoundRolesByName = new Map();
    for (const spec of cardSpecs) {
      const roles = new Set<CombatRole>();
      const firstRound = new Set<CombatRole>();
      const laterOnly = (spec.usable ?? []).includes("onlyAfterFirstRound");
      for (const mode of spec.modes) {
        for (const r of combatRolesOf(mode.effects)) roles.add(r);
        if (laterOnly || (mode.usable ?? []).includes("onlyAfterFirstRound")) continue;
        const now = mode.effects.filter((e) => !("notFirstRound" in e && e.notFirstRound === true));
        for (const r of combatRolesOf(now)) firstRound.add(r);
      }
      if (roles.size > 0) rolesByName.set(spec.name, roles);
      if (firstRound.size > 0) firstRoundRolesByName.set(spec.name, firstRound);
    }
  }
  return (when === "firstRound" ? firstRoundRolesByName : rolesByName).get(name) ?? new Set();
}

/** The same, only the modes usable in a combat's FIRST round ("Not usable during the first round": Walk of
 *  Flame; a hand-strike bonus marked `notFirstRound`). A rush's opening round cannot count on the rest
 *  (docs/ai-rush-design.md §6.3). */
let firstRoundRolesByName: Map<string, ReadonlySet<CombatRole>> | null = null;

/** The viewer's hand, or [] when the view hides it. */
export function ownHand(view: PlayerView): readonly { id: string; name: string }[] {
  const mine = view.seats.find((s) => s.id === view.you);
  return mine && Array.isArray(mine.hand) ? mine.hand : [];
}

/** How a library plays, from the share of its card types (§7, rule 8). */
export type DeckType = "racer" | "fighter" | "wall" | "mixed";

const deckTypeCache = new Map<string, DeckType>();

/**
 * A deck with a fifth or more Combat cards fights; a fifth or more Reactions (and some combat) walls;
 * a fifth or more Action Modifiers with under a tenth Combat races. Anything else is mixed.
 */
export function deckType(library: readonly string[]): DeckType {
  if (library.length === 0) return "mixed";
  const key = library.join("|");
  const hit = deckTypeCache.get(key);
  if (hit) return hit;
  let combat = 0, reaction = 0, modifier = 0;
  for (const name of library) {
    const t = cardTypes(name);
    if (t.includes("Combat")) combat++;
    if (t.includes("Reaction")) reaction++;
    if (t.includes("Action Modifier")) modifier++;
  }
  const n = library.length;
  const type: DeckType =
    combat / n >= 0.2 ? "fighter"
      : reaction / n >= 0.2 && combat / n >= 0.08 ? "wall"
        : modifier / n >= 0.2 && combat / n < 0.1 ? "racer"
          : "mixed";
  deckTypeCache.set(key, type);
  return type;
}

/** Combat cards a seat has shown: its ash heap is face up. */
export function combatShown(view: PlayerView, seat: SeatId): number {
  const s = view.seats.find((x) => x.id === seat);
  return (s?.ashHeap ?? []).filter((c) => cardTypes(c.name).includes("Combat")).length;
}

/** Cards of a type in the viewer's own hand. */
export function handHasType(view: PlayerView, type: string): boolean {
  const mine = view.seats.find((s) => s.id === view.you);
  const hand = mine && Array.isArray(mine.hand) ? mine.hand : [];
  return hand.some((c) => cardTypes(c.name).includes(type));
}

/**
 * DESPERATION (§7): the viewer's pool is at or below what its predator's unlocked minions could bleed in
 * one turn (at least 2). Holding a card for later has no later to pay off in.
 */
export function desperate(view: PlayerView): boolean {
  const me = view.you;
  const pool = view.seats.find((s) => s.id === me)?.pool ?? 0;
  const pred = predatorOf(view, me);
  const threat = pred
    ? (view.seats.find((s) => s.id === pred)?.minions ?? [])
      .filter((m) => !m.locked && !m.inTorpor)
      .reduce((sum, m) => sum + Math.max(1, m.bleedAmount ?? 1), 0)
    : 0;
  return pool <= Math.max(2, threat);
}

/** A rough, public measure of how well a seat is doing: pool, blood on its minions, victory points. */
export function seatStrength(view: PlayerView, seat: SeatId): number {
  const s = view.seats.find((x) => x.id === seat);
  if (!s || s.ousted) return 0;
  const board = s.minions.filter((m) => !m.inTorpor).reduce((sum, m) => sum + (m.capacity ?? 0) + m.blood, 0);
  return s.pool + 0.5 * board + 4 * (s.victoryPoints ?? 0);
}

/**
 * Where a seat stands on the table, from −1 (the weakest standing seat) to +1 (the strongest). 0 for a
 * table of one, or when everyone is level.
 */
export function standing(view: PlayerView, seat: SeatId): number {
  const live = view.seats.filter((s) => !s.ousted).map((s) => seatStrength(view, s.id));
  if (live.length < 2) return 0;
  const lo = Math.min(...live), hi = Math.max(...live);
  if (hi === lo) return 0;
  return (2 * (seatStrength(view, seat) - lo)) / (hi - lo) - 1;
}
