/**
 * THE TURN INTENT (openspec boty-2-liga, D8; docs/ai-turn-intent-design.md).
 *
 * A small plan that persists across the many decisions of a round. One
 * definition here produces BOTH the JSON schema a language model is asked to
 * fill in (`INTENT_SCHEMA`) and the hand-written validator that reads what
 * came back (`validateIntent`), so the two cannot drift. No schema library.
 *
 * The validator is forgiving in one direction only: a field that fails is
 * DROPPED and the rest is kept, because half a plan is still a plan. It never
 * invents a value.
 *
 * Two conflicts inside one intent are settled here, not later:
 *  - a minion listed as an actor AND in reserve is reserve only;
 *  - a card listed to hold AND to avoid is avoided only.
 *
 * References (minions, cards, seats) are plain strings at this point. They are
 * checked against the deciding seat's own view by `resolveIntent`, at the
 * moment a decision uses them, because a minion can burn mid-round.
 *
 * Pure: no DOM, no network, no engine.
 */

import type { PlayerView } from "../engine/agent.ts";
import { isFaceDown } from "../engine/agent.ts";
import type { ActionKind, MinionId, SeatId } from "../engine/state.ts";
import type { LlmSchema } from "./llm-types.ts";

export const POSTURES = ["build", "pressure", "defend", "race"] as const;
export type Posture = (typeof POSTURES)[number];

export const ACTION_KINDS: readonly ActionKind[] = ["bleed", "hunt", "leaveTorpor", "diablerize", "rescue", "cardEffect"];

/** Whose actions to block. `neighbours` is the prey and the predator. */
export const BLOCK_FROM = ["any", "predator", "prey", "neighbours", "none"] as const;
export type BlockFrom = (typeof BLOCK_FROM)[number];

export const STANCES = ["support", "oppose"] as const;
export type Stance = (typeof STANCES)[number];

/** A validated intent: every field optional, because a failed field is dropped. */
export interface Intent {
  posture?: Posture;
  pressureTarget?: SeatId;
  actors?: Array<{ minion: MinionId; action: ActionKind }>;
  reserve?: MinionId[];
  blockPolicy?: { from: BlockFrom; minBleed?: number };
  influenceTarget?: MinionId;
  poolFloor?: number;
  hold?: string[];
  avoid?: string[];
  politics?: Array<{ seat: SeatId; stance: Stance }>;
  reason?: string;
}

// ---------------------------------------------------------------------------
// One definition, two outputs
// ---------------------------------------------------------------------------

type Node =
  | { t: "enum"; values: readonly string[] }
  | { t: "string"; max: number }
  | { t: "int"; min: number; max: number }
  | { t: "array"; of: Node; max: number }
  | { t: "object"; fields: Record<string, { node: Node; required?: boolean }> };

const ID: Node = { t: "string", max: 60 };
const CARD: Node = { t: "string", max: 80 };

const FIELDS: Record<string, { node: Node; required?: boolean; doc: string }> = {
  posture: { node: { t: "enum", values: POSTURES }, required: true, doc: "The shape of the round: build the board, pressure a seat, defend, or race for the oust." },
  pressureTarget: { node: ID, doc: "Seat id to favour when an option names a target seat." },
  actors: {
    node: { t: "array", max: 8, of: { t: "object", fields: { minion: { node: ID, required: true }, action: { node: { t: "enum", values: ACTION_KINDS }, required: true } } } },
    doc: "Minions to act, each with its preferred action kind.",
  },
  reserve: { node: { t: "array", max: 8, of: ID }, doc: "Minions that stay unlocked to block; they take no action in your minion phase." },
  blockPolicy: {
    node: { t: "object", fields: { from: { node: { t: "enum", values: BLOCK_FROM }, required: true }, minBleed: { node: { t: "int", min: 0, max: 20 } } } },
    doc: "Whose actions to block, and the smallest bleed worth a block.",
  },
  influenceTarget: { node: ID, doc: "Id of the uncontrolled vampire to move pool to first." },
  poolFloor: { node: { t: "int", min: 0, max: 30 }, doc: "Do not influence below this much pool." },
  hold: { node: { t: "array", max: 12, of: CARD }, doc: "Card names not to spend on your own turn. They stay free to play against other seats' actions, so this is the place for reaction cards saved for your predator." },
  avoid: { node: { t: "array", max: 12, of: CARD }, doc: "Card names not to play this round." },
  politics: {
    node: { t: "array", max: 6, of: { t: "object", fields: { seat: { node: ID, required: true }, stance: { node: { t: "enum", values: STANCES }, required: true } } } },
    doc: "A stance per seat for the votes: support helping it, or oppose helping it.",
  },
  reason: { node: { t: "string", max: 200 }, required: true, doc: "One line: why this plan." },
};

function schemaOf(n: Node): Record<string, unknown> {
  switch (n.t) {
    case "enum":
      return { type: "string", enum: [...n.values] };
    case "string":
      return { type: "string", maxLength: n.max };
    case "int":
      return { type: "integer", minimum: n.min, maximum: n.max };
    case "array":
      return { type: "array", items: schemaOf(n.of), maxItems: n.max };
    case "object": {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, f] of Object.entries(n.fields)) {
        properties[k] = schemaOf(f.node);
        if (f.required) required.push(k);
      }
      return { type: "object", properties, required, additionalProperties: false };
    }
  }
}

/** The JSON schema a strategist's answer must match (the subset `validateJson` reads). */
export const INTENT_SCHEMA: LlmSchema = (() => {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [k, f] of Object.entries(FIELDS)) {
    properties[k] = { ...schemaOf(f.node), description: f.doc };
    if (f.required) required.push(k);
  }
  return { name: "turn_intent", schema: { type: "object", properties, required, additionalProperties: false } };
})();

const INVALID = Symbol("invalid");

/** The value as the node accepts it, or INVALID. Arrays keep their valid items. */
function coerce(n: Node, v: unknown): unknown {
  switch (n.t) {
    case "enum":
      return typeof v === "string" && n.values.includes(v) ? v : INVALID;
    case "string": {
      if (typeof v !== "string") return INVALID;
      const s = v.replace(/\s+/g, " ").trim();
      return s.length > 0 && s.length <= n.max ? s : INVALID;
    }
    case "int":
      return typeof v === "number" && Number.isSafeInteger(v) && v >= n.min && v <= n.max ? v : INVALID;
    case "array": {
      if (!Array.isArray(v)) return INVALID;
      const out: unknown[] = [];
      for (const item of v) {
        const c = coerce(n.of, item);
        if (c !== INVALID) out.push(c);
        if (out.length >= n.max) break;
      }
      return out;
    }
    case "object": {
      if (typeof v !== "object" || v === null || Array.isArray(v)) return INVALID;
      const rec = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, f] of Object.entries(n.fields)) {
        if (!(k in rec) || rec[k] === undefined) {
          if (f.required) return INVALID;
          continue;
        }
        const c = coerce(f.node, rec[k]);
        // A bad value inside an object spoils the object: half a block
        // policy is not a policy.
        if (c === INVALID) return INVALID;
        out[k] = c;
      }
      return out;
    }
  }
}

export interface IntentCheck {
  /** `null` when the input was not an object at all. */
  intent: Intent | null;
  /** Fields (and conflicts) that were dropped, each a short sentence for the log. */
  dropped: string[];
}

/**
 * Read an intent from untrusted input. Fields that fail are dropped and the
 * rest is kept; unknown fields are ignored; the two in-intent conflicts are
 * settled. An array field left empty is dropped as well.
 */
export function validateIntent(raw: unknown): IntentCheck {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { intent: null, dropped: ["the intent is not an object"] };
  const rec = raw as Record<string, unknown>;
  const dropped: string[] = [];
  const out: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(FIELDS)) {
    if (!(key in rec) || rec[key] === undefined) continue;
    const c = coerce(f.node, rec[key]);
    if (c === INVALID || (Array.isArray(c) && c.length === 0)) {
      dropped.push(`${key} is invalid and was dropped`);
      continue;
    }
    out[key] = c;
  }
  for (const key of Object.keys(rec)) if (!(key in FIELDS)) dropped.push(`${key} is not an intent field`);
  const intent = out as Intent;

  // An actor that is also in reserve is reserve only.
  if (intent.reserve && intent.actors) {
    const reserve = new Set(intent.reserve);
    const kept = intent.actors.filter((a) => !reserve.has(a.minion));
    if (kept.length !== intent.actors.length) dropped.push("an actor that is also in reserve counts as reserve only");
    if (kept.length > 0) intent.actors = kept;
    else delete intent.actors;
  }
  // The first entry per minion and per seat wins.
  if (intent.actors) intent.actors = firstPer(intent.actors, (a) => a.minion);
  if (intent.politics) intent.politics = firstPer(intent.politics, (p) => p.seat);
  if (intent.reserve) intent.reserve = [...new Set(intent.reserve)];
  if (intent.avoid) intent.avoid = [...new Set(intent.avoid)];
  if (intent.hold) intent.hold = [...new Set(intent.hold)];
  // A card both held and avoided is avoided only.
  if (intent.hold && intent.avoid) {
    const avoid = new Set(intent.avoid.map(norm));
    const kept = intent.hold.filter((c) => !avoid.has(norm(c)));
    if (kept.length !== intent.hold.length) dropped.push("a card to hold that is also to avoid counts as avoided only");
    if (kept.length > 0) intent.hold = kept;
    else delete intent.hold;
  }
  return { intent, dropped };
}

function firstPer<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = key(i);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Card names are compared without case or spacing differences. */
export function norm(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// References, resolved against the seat's own view at the moment of use
// ---------------------------------------------------------------------------

/** An intent as one decision may use it: every reference proven against the view. */
export interface ResolvedIntent {
  posture: Posture | null;
  pressureTarget: SeatId | null;
  actors: Map<MinionId, ActionKind>;
  reserve: Set<MinionId>;
  blockPolicy: { from: BlockFrom; minBleed: number } | null;
  influenceTarget: MinionId | null;
  poolFloor: number | null;
  hold: Set<string>;
  avoid: Set<string>;
  support: Set<SeatId>;
  oppose: Set<SeatId>;
  /** References that were dropped, as short sentences (tests and the log read them). */
  dropped: string[];
}

/** Names of the cards the seat can see or knows: its hand and its own deck list, and every face-up card. */
function seenCardNames(view: PlayerView): Set<string> {
  const names = new Set<string>();
  for (const s of view.seats) {
    for (const c of s.ashHeap) names.add(norm(c.name));
    for (const p of s.permanents) names.add(norm(p.card.name));
    for (const m of s.minions) for (const p of m.attached) names.add(norm(p.card.name));
    if (s.id === view.you) {
      if (Array.isArray(s.hand)) for (const c of s.hand) if (!isFaceDown(c)) names.add(norm(c.name));
      for (const n of s.deckList?.library ?? []) names.add(norm(n));
    } else if (!Array.isArray(s.hand)) {
      for (const c of s.hand.known) if (!isFaceDown(c)) names.add(norm(c.name));
    }
  }
  return names;
}

/**
 * The id a reference names. A model sometimes writes the name after the id
 * ("Lab 1-c10 Ryan (G6)", Nemotron 3.5 Super VL, 2026-12-14); the id is still
 * exact, so it counts. Anything else is null: no guessing from a name alone.
 */
function leadingId(raw: string, ids: ReadonlySet<MinionId>): MinionId | null {
  if (ids.has(raw)) return raw;
  for (const id of ids) if (raw.startsWith(`${id} `)) return id;
  return null;
}

/**
 * Check every reference in `intent` against `view`: a minion must be one the
 * seat controls, a card one it can see or knows from its own deck list, a
 * seat one still at the table, an influence target a vampire in its own
 * uncontrolled region. What fails is dropped and the rest still applies.
 */
export function resolveIntent(intent: Intent, view: PlayerView): ResolvedIntent {
  const dropped: string[] = [];
  const me = view.seats.find((s) => s.id === view.you);
  const mine = new Set((me?.minions ?? []).map((m) => m.id));
  const live = new Set(view.seats.filter((s) => !s.ousted && s.id !== view.you).map((s) => s.id));
  const cards = seenCardNames(view);

  const minion = (raw: string, what: string): MinionId | null => {
    const id = leadingId(raw, mine);
    if (id === null) dropped.push(`${what} ${raw} is not one of this seat's minions any more`);
    return id;
  };
  const seat = (id: string, what: string): boolean => {
    if (live.has(id)) return true;
    dropped.push(`${what} ${id} is not a seat still at the table`);
    return false;
  };
  const card = (name: string, what: string): boolean => {
    if (cards.has(norm(name))) return true;
    dropped.push(`${what} "${name}" is not a card this seat can see`);
    return false;
  };

  const actors = new Map<MinionId, ActionKind>();
  for (const a of intent.actors ?? []) {
    const id = minion(a.minion, "actor");
    if (id !== null) actors.set(id, a.action);
  }
  const reserve = new Set<MinionId>();
  for (const raw of intent.reserve ?? []) {
    const id = minion(raw, "reserve minion");
    if (id !== null) reserve.add(id);
  }
  for (const id of reserve) actors.delete(id);

  let influenceTarget: MinionId | null = null;
  if (intent.influenceTarget) {
    const waiting = new Set((me?.uncontrolled ?? []).flatMap((u) => (u.card !== null ? [u.card.id] : [])));
    influenceTarget = leadingId(intent.influenceTarget, waiting);
    if (influenceTarget === null) dropped.push(`influence target ${intent.influenceTarget} is not in this seat's uncontrolled region`);
  }

  const support = new Set<SeatId>();
  const oppose = new Set<SeatId>();
  for (const p of intent.politics ?? []) {
    if (!seat(p.seat, "politics seat")) continue;
    (p.stance === "support" ? support : oppose).add(p.seat);
  }

  const avoid = new Set<string>();
  for (const n of intent.avoid ?? []) if (card(n, "avoided card")) avoid.add(norm(n));
  const hold = new Set<string>();
  for (const n of intent.hold ?? []) if (card(n, "held card") && !avoid.has(norm(n))) hold.add(norm(n));

  return {
    posture: intent.posture ?? null,
    pressureTarget: intent.pressureTarget && seat(intent.pressureTarget, "pressure target") ? intent.pressureTarget : null,
    actors,
    reserve,
    blockPolicy: intent.blockPolicy ? { from: intent.blockPolicy.from, minBleed: intent.blockPolicy.minBleed ?? 0 } : null,
    influenceTarget,
    poolFloor: intent.poolFloor ?? null,
    hold,
    avoid,
    support,
    oppose,
    dropped,
  };
}
