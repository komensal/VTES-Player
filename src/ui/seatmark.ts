/**
 * How a seat and an action LOOK on the table: an emblem and colour per
 * player, a themed display name for the default "Bot N" seats, and a small
 * icon for each of the standard actions and strikes.
 *
 * Display only. A seat's id is the engine's identifier for it (option ids,
 * the command log, saved games and the results screen all read it), so
 * nothing here renames anything — it only decides what to DRAW.
 */

import type { GameState } from "../engine/state.ts";

/** One emblem and colour per seat, by its place at the table. */
const EMBLEMS: ReadonlyArray<{ color: string; glyph: string }> = [
  { color: "#e5484d", glyph: "🦇" },
  { color: "#3e9bff", glyph: "🌹" },
  { color: "#35d068", glyph: "🐍" },
  { color: "#ffb224", glyph: "🕯️" },
  { color: "#b366ff", glyph: "🗡️" },
  { color: "#2ec4b6", glyph: "🦉" },
];

/** What the default bot seats are CALLED on screen. */
const BOT_ALIASES: readonly string[] = [
  "Lord Ashcroft",
  "Madame Voss",
  "Count Dragomir",
  "Sister Vesper",
  "Old Cassius",
];

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** "Bot 3" → "Count Dragomir"; any other name (a person's, or one the
 *  player chose in Settings) is left exactly as it is. */
export function seatAlias(seatId: string): string {
  const m = /^Bot (\d+)$/.exec(seatId);
  if (!m) return seatId;
  return BOT_ALIASES[Number(m[1]) - 1] ?? seatId;
}

/**
 * Every default bot seat id inside a piece of PLAIN text, as its display
 * name: "Bot 3-c6" → "Count Dragomir-c6", "Allocate: Bot 2=3" → "Allocate:
 * Madame Voss=3". Option labels, frame lines and instance ids are built by
 * the engine from seat ids, so anything that prints one of them goes
 * through here. Stateless on purpose — `seatAlias` decides by the id
 * alone — so screens without a game state (saved games) can use it too.
 * Escape AFTER calling this, never before.
 */
export function aliasSeatsIn(text: string): string {
  return text.replace(/\bBot \d+\b/g, (id) => seatAlias(id));
}

export function seatEmblem(state: GameState, seatId: string): { color: string; glyph: string } {
  const i = Math.max(0, state.seats.findIndex((s) => s.id === seatId));
  return EMBLEMS[i % EMBLEMS.length]!;
}

/** The emblem as a small coloured disc, for use in running text. */
export function seatBadge(state: GameState, seatId: string): string {
  const e = seatEmblem(state, seatId);
  return `<span class="sbadge" style="--sc:${e.color}" title="${esc(seatAlias(seatId))}">${e.glyph}</span>`;
}

/** Emblem and name together. */
export function seatLabelHtml(state: GameState, seatId: string): string {
  return `${seatBadge(state, seatId)}<span class="sname" style="--sc:${seatEmblem(state, seatId).color}">${esc(seatAlias(seatId))}</span>`;
}

/**
 * Put the emblem in front of every seat name in a piece of HTML that is
 * ALREADY escaped, leaving tags and their attributes alone. The longest
 * names go first, so "Bot 10" is never read as "Bot 1".
 */
export function badgeSeats(state: GameState, html: string): string {
  const ids = state.seats.map((s) => s.id).sort((a, b) => b.length - a.length);
  if (ids.length === 0) return html;
  const re = new RegExp(`(${ids.map((id) => esc(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return html
    .split(/(<[^>]*>)/)
    .map((part) =>
      part.startsWith("<")
        ? part
        : part.replace(re, (name) => {
            const id = ids.find((x) => esc(x) === name) ?? name;
            return seatLabelHtml(state, id);
          }),
    )
    .join("");
}

/** An icon for each of the standard actions. */
const ACTION_ICONS: Record<string, string> = {
  bleed: "🩸",
  hunt: "🏹",
  diablerize: "💀",
  rescue: "⛑️",
  leaveTorpor: "💤",
  cardEffect: "🃏",
  equip: "🛡️",
};

export function actionIcon(kind: string): string {
  return ACTION_ICONS[kind] ?? "⚙️";
}

/** An icon for a strike, from its name or its source. */
export function strikeIcon(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("hand")) return "✊";
  if (n.includes("dodge")) return "💨";
  if (n.includes("end")) return "🏳️";
  if (n.includes("gun") || n.includes("pistol") || n.includes("rifle") || n.includes("shot")) return "🔫";
  if (n.includes("bite") || n.includes("fang")) return "🦷";
  return "⚔️";
}
