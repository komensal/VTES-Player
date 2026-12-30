/**
 * The encoder and the information boundary (openspec siec-wartosci, tasks
 * 1.2-1.4; docs/value-network-design.md §5).
 *
 * NEGATIVE SPACE FIRST: every hidden card is swapped and the encoding must not
 * move by one byte. A test of that alone passes for an encoder that ignores
 * everything, so each negative check is paired with a positive control that
 * changes something VISIBLE and must change the encoding, and the pairing is
 * itself proven: the control is run against an encoder stubbed to a constant and
 * must fail there.
 */

import { describe, expect, it } from "vitest";
import { redactFor } from "../../../src/engine/agent.ts";
import type { GameState, MinionState, SeatId } from "../../../src/engine/state.ts";
import { ENCODING_VERSION, ENTITY_WIDTH, GROUPS, SCALARS, ZONE, encodePosition, encodingLayout, slotSeats, type EncodedPosition } from "../../../src/ai/value/encode.ts";
import { CardVocabulary, HIDDEN, PAD, SPECIALS, UNKNOWN } from "../../../src/ai/value/vocabulary.ts";
import { registryCardList, registryVocabulary } from "../../../src/ai/value/registry-vocab.ts";
import { SEATS5, positions } from "./helpers.ts";

const vocab = registryVocabulary();
type Encoder = (state: GameState, seat: SeatId) => EncodedPosition;
const real: Encoder = (state, seat) => encodePosition(redactFor(state, seat), seat, vocab);
const bytes = (e: EncodedPosition): string => JSON.stringify(e);

describe("the card vocabulary", () => {
  it("fixes the three specials and gives every registry card exactly one index", () => {
    expect([PAD, HIDDEN, UNKNOWN, SPECIALS]).toEqual([0, 1, 2, 3]);
    const cards = registryCardList();
    const seen = new Map<number, string>();
    for (const c of cards) {
      const i = vocab.lookup(c.name);
      expect(i, c.name).not.toBeNull();
      expect(i!).toBeGreaterThanOrEqual(SPECIALS);
      expect(i!).toBeLessThan(vocab.size);
      expect(seen.has(i!), `${c.name} shares an index with ${seen.get(i!)}`).toBe(false);
      seen.set(i!, c.name);
    }
    expect(seen.size).toBe(cards.length);
    expect(vocab.size).toBe(SPECIALS + cards.length);
  });

  it("maps the empty name to HIDDEN and a stranger to UNKNOWN, and counts the stranger", () => {
    const v = registryVocabulary();
    expect(v.index("")).toBe(HIDDEN);
    expect(v.unknownCount).toBe(0);
    expect(v.index("A Card That Does Not Exist")).toBe(UNKNOWN);
    expect(v.index("A Card That Does Not Exist")).toBe(UNKNOWN);
    expect(v.unknownCount).toBe(2);
    expect(v.unknownUses.get("A Card That Does Not Exist")).toBe(2);
  });

  it("is a different vocabulary when the model holds fewer cards", () => {
    const some = registryCardList().slice(0, 10);
    const small = new CardVocabulary(some.map((c) => c.id), registryCardList());
    expect(small.size).toBe(SPECIALS + 10);
    expect(small.index(registryCardList()[500]!.name)).toBe(UNKNOWN);
    expect(small.index(some[3]!.name)).toBe(SPECIALS + 3);
  });
});

/** Every position the tests below look at: three seeded five-seat games, early to late. */
const POSITIONS: GameState[] = [...positions(3, [0, 40, 400, 900, 1500]), ...positions(11, [200, 1100]), ...positions(5, [700, 1700])];

describe("the encoding of real positions", () => {
  it("has the documented shape, for every seat", () => {
    expect(POSITIONS.length).toBeGreaterThanOrEqual(8);
    for (const state of POSITIONS) {
      for (const seat of SEATS5) {
        const e = real(state, seat);
        expect(e.version).toBe(ENCODING_VERSION);
        expect(e.scalars).toHaveLength(SCALARS);
        expect(e.entities.length % ENTITY_WIDTH).toBe(0);
        for (let i = 0; i < e.entities.length; i += ENTITY_WIDTH) {
          expect(e.entities[i]!).toBeGreaterThanOrEqual(0);
          expect(e.entities[i]!).toBeLessThan(GROUPS);
          expect(e.entities[i + 1]!).toBeLessThan(vocab.size);
        }
      }
    }
  });

  it("sees real cards: the late positions hold minions, permanents and a library composition", () => {
    // If the fixtures were empty, every "identical" below would be vacuous.
    const late = real(POSITIONS[4]!, "A");
    const groupsUsed = new Set<number>();
    for (let i = 0; i < late.entities.length; i += ENTITY_WIDTH) groupsUsed.add(late.entities[i]! % 8);
    expect(groupsUsed.has(ZONE.ready)).toBe(true);
    expect(groupsUsed.has(ZONE.library)).toBe(true);
    expect(groupsUsed.has(ZONE.hand)).toBe(true);
    expect(groupsUsed.has(ZONE.uncontrolled)).toBe(true);
    expect(vocab.unknownCount).toBe(0);
  });

  it("is the same twice", () => {
    for (const state of POSITIONS) expect(bytes(real(state, "C"))).toBe(bytes(real(state, "C")));
  });
});

// ---------------------------------------------------------------------------
// Renaming and open decklists
// ---------------------------------------------------------------------------

/** Every string that is a seat id, or an id prefixed by one ("A-v0", "A-lib-3"), renamed. */
function renameSeats(value: unknown, map: Record<string, string>): unknown {
  if (typeof value === "string") {
    if (value in map) return map[value];
    const dash = value.indexOf("-");
    if (dash > 0 && value.slice(0, dash) in map) return map[value.slice(0, dash)] + value.slice(dash);
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => renameSeats(v, map));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k in map ? map[k]! : k] = renameSeats(v, map);
    }
    return out;
  }
  return value;
}

describe("renaming the seats", () => {
  const RENAME: Record<string, string> = { A: "Zed", B: "Yan", C: "Xia", D: "Wu", E: "Vik" };

  it("changes nothing while the table order stays", () => {
    for (const state of POSITIONS) {
      const renamed = renameSeats(state, RENAME) as GameState;
      expect(renamed.seats.map((s) => s.id)).toEqual(state.seats.map((s) => RENAME[s.id]));
      for (const seat of SEATS5) expect(bytes(real(renamed, RENAME[seat]!))).toBe(bytes(real(state, seat)));
    }
  });

  it("is a real test: the renamed state really carries no old seat id", () => {
    const renamed = JSON.stringify(renameSeats(POSITIONS[3], RENAME));
    expect(renamed).not.toMatch(/"A-/);
    expect(renamed).toMatch(/"Zed-/);
  });

  it("puts the prey and the predator in their slots", () => {
    const state = POSITIONS[2]!;
    for (let i = 0; i < state.seats.length; i++) {
      const me = state.seats[i]!.id;
      const [self, prey, grandPrey, grandPredator, predator] = slotSeats(state, me);
      expect(self!.id).toBe(me);
      expect(prey!.id).toBe(state.seats[(i + 1) % 5]!.id);
      expect(grandPrey!.id).toBe(state.seats[(i + 2) % 5]!.id);
      expect(grandPredator!.id).toBe(state.seats[(i + 3) % 5]!.id);
      expect(predator!.id).toBe(state.seats[(i + 4) % 5]!.id);
    }
  });

  it("fills the near slots first when the table shrinks", () => {
    const state = structuredClone(POSITIONS[2]!);
    state.seats[2]!.ousted = true; // out of the ring
    const slots = slotSeats(state, state.seats[0]!.id);
    expect(slots.filter((s) => s !== null)).toHaveLength(4);
    expect(slots[1]!.id).toBe(state.seats[1]!.id);
    expect(slots[4]!.id).toBe(state.seats[4]!.id);
    expect(slots[3]).toBeNull();
  });
});

describe("open decklists", () => {
  it("do not change the encoding of any seat", () => {
    for (const state of POSITIONS) {
      const open = structuredClone(state);
      open.openDecklists = true;
      const closed = structuredClone(state);
      delete closed.openDecklists;
      for (const seat of SEATS5) {
        // The masked states really differ: every seat's list is present in one of them.
        const a = redactFor(open, seat);
        const b = redactFor(closed, seat);
        expect(a.seats.filter((s) => s.deckList).length).toBe(5);
        expect(b.seats.filter((s) => s.deckList).length).toBe(1);
        expect(bytes(real(open, seat))).toBe(bytes(real(closed, seat)));
      }
    }
  });
});

// ---------------------------------------------------------------------------
// The hidden-card swap
// ---------------------------------------------------------------------------

/** A deterministic stream, so the "random" swaps are the same every run. */
function stream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Swap everything hidden from `me` in the LIVE state: every other seat's hand, every
 * library (own included: the order is hidden even from its owner) in content and order,
 * every crypt, every other seat's uncontrolled vampires, and every other seat's deck list.
 */
function swapHidden(state: GameState, me: SeatId, seed: number): GameState {
  const rnd = stream(seed);
  const pool = registryCardList().map((c) => c.name);
  const pick = (): string => pool[Math.floor(rnd() * pool.length)]!;
  const out = structuredClone(state);
  const shuffle = <T>(xs: T[]): void => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
  };
  for (const s of out.seats) {
    const mine = s.id === me;
    if (!mine) {
      for (const c of s.hand) c.name = pick();
      for (const u of s.uncontrolled) {
        u.card.name = pick();
        u.card.capacity = 1 + Math.floor(rnd() * 11);
        u.card.blood = Math.floor(rnd() * 5);
      }
      s.deckList = { crypt: [pick(), pick()], library: [pick(), pick(), pick()] };
    }
    for (const c of s.library) c.name = pick();
    shuffle(s.library);
    for (const m of s.crypt) {
      m.name = pick();
      m.capacity = 1 + Math.floor(rnd() * 11);
    }
    shuffle(s.crypt);
  }
  return out;
}

/** True when swapping every hidden card leaves `encode`'s answer untouched, for every seat of every position. */
function ignoresHiddenCards(encode: Encoder): boolean {
  for (const [n, state] of POSITIONS.entries()) {
    for (const seat of SEATS5) {
      const before = bytes(encode(state, seat));
      if (bytes(encode(swapHidden(state, seat, n * 10 + 1), seat)) !== before) return false;
    }
  }
  return true;
}

describe("swapping every hidden card", () => {
  it("is able to fail: an encoder that reads the live state instead of the masked one is caught", () => {
    const peeking: Encoder = (state, seat) => encodePosition(state, seat, vocab);
    expect(ignoresHiddenCards(real)).toBe(true);
    expect(ignoresHiddenCards(peeking)).toBe(false);
  });

  it("leaves the encoding byte-identical, for every seat of every position", () => {
    let compared = 0;
    for (const [n, state] of POSITIONS.entries()) {
      for (const seat of SEATS5) {
        const before = bytes(real(state, seat));
        for (const seed of [1, 2]) {
          const swapped = swapHidden(state, seat, n * 10 + seed);
          // Prove the swap changed the live state, or "identical" means nothing.
          expect(JSON.stringify(swapped)).not.toBe(JSON.stringify(state));
          expect(bytes(real(swapped, seat))).toBe(before);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThanOrEqual(80);
  });

  it("holds with the open-decklists rule on as well", () => {
    for (const state of POSITIONS) {
      const open = structuredClone(state);
      open.openDecklists = true;
      for (const seat of SEATS5) expect(bytes(real(swapHidden(open, seat, 7), seat))).toBe(bytes(real(state, seat)));
    }
  });

  it("is not a quirk of own-library order: the own library names are free, the own deck list is not", () => {
    const state = POSITIONS[4]!;
    const seat = state.seats[0]!.id;
    const own = state.seats.find((s) => s.id === seat)!;
    const base = bytes(real(state, seat));
    const reordered = structuredClone(state);
    reordered.seats.find((s) => s.id === seat)!.library.reverse();
    expect(bytes(real(reordered, seat))).toBe(base);
    // A different OWN deck list is a different position: the seat built that deck.
    const changed = structuredClone(state);
    const mine = changed.seats.find((s) => s.id === seat)!;
    mine.deckList = { crypt: mine.deckList!.crypt, library: [...mine.deckList!.library, "Govern the Unaligned"] };
    expect(bytes(real(changed, seat))).not.toBe(base);
    expect(own.deckList).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// The positive control
// ---------------------------------------------------------------------------

/** Put an equipment on a minion, and a permanent in play: the visible changes. */
function changeVisible(state: GameState, seat: SeatId, how: "equipment" | "permanent" | "hand" | "pool"): GameState {
  const out = structuredClone(state);
  const owner = out.seats.find((s) => s.id === seat)!;
  const target = out.seats.find((s) => s.id !== seat && s.minions.length > 0) ?? owner;
  switch (how) {
    case "equipment": {
      const m: MinionState = (target.minions[0] ?? owner.minions[0])!;
      const hold = m.attached[0];
      if (hold) hold.card.name = hold.card.name === "Govern the Unaligned" ? "Blood Doll" : "Govern the Unaligned";
      else m.attached.push({ card: { id: "x-1", name: "Sport Bike" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } as never);
      break;
    }
    case "permanent": {
      const p = target.permanents[0];
      if (p) p.card.name = p.card.name === "Blood Doll" ? "Vessel" : "Blood Doll";
      else target.permanents.push({ card: { id: "x-2", name: "Blood Doll" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } as never);
      break;
    }
    case "hand": {
      const c = owner.hand[0];
      if (c) c.name = c.name === "Blood Doll" ? "Vessel" : "Blood Doll";
      break;
    }
    case "pool":
      owner.pool += 1;
      break;
  }
  return out;
}

/** True when `encode` notices every visible change in every position. */
function noticesVisibleChanges(encode: Encoder): boolean {
  for (const state of POSITIONS.slice(2)) {
    for (const seat of SEATS5) {
      const base = bytes(encode(state, seat));
      for (const how of ["equipment", "permanent", "hand", "pool"] as const) {
        if (bytes(encode(changeVisible(state, seat, how), seat)) === base) return false;
      }
    }
  }
  return true;
}

describe("the positive control", () => {
  it("passes with the real encoder: a visible change always moves the encoding", () => {
    expect(noticesVisibleChanges(real)).toBe(true);
  });

  it("FAILS with the encoder stubbed to a constant, so the swap tests above are not vacuous", () => {
    const stub: Encoder = () => ({ version: ENCODING_VERSION, scalars: new Array<number>(SCALARS).fill(0), entities: [] });
    expect(noticesVisibleChanges(stub)).toBe(false);
    // ...while the stub would pass every negative-space comparison, which is exactly the trap.
    const state = POSITIONS[4]!;
    expect(bytes(stub(swapHidden(state, "A", 1), "A"))).toBe(bytes(stub(state, "A")));
  });

  it("sees an equipment on the right minion as the card it is", () => {
    const state = POSITIONS[4]!;
    const a = changeVisible(state, "A", "equipment");
    const b = structuredClone(a);
    for (const s of b.seats) for (const m of s.minions) for (const p of m.attached) if (p.card.id === "x-1") p.card.name = "Govern the Unaligned";
    // Only meaningful if the control planted its own equipment; otherwise it renamed an existing one.
    const planted = a.seats.some((s) => s.minions.some((m) => m.attached.some((p) => p.card.id === "x-1")));
    if (planted) expect(bytes(real(a, "A"))).not.toBe(bytes(real(b, "A")));
    else expect(bytes(real(a, "A"))).not.toBe(bytes(real(state, "A")));
  });
});

// ---- Encoding version 2 (docs/value-encoding-v2-design.md §2) -------------------------------------------------
describe("encoding version 2", () => {
  const v2: Encoder = (state, seat) => encodePosition(redactFor(state, seat), seat, vocab, 2);
  const L2 = encodingLayout(2);

  it("has its own documented shape, and version 1 keeps the old one (and stays the default)", () => {
    expect(encodingLayout(1)).toMatchObject({ entityWidth: ENTITY_WIDTH, scalars: SCALARS });
    expect(L2.entityWidth).toBe(ENTITY_WIDTH + 2);
    expect(L2.scalars).toBe(5 * 18 + 10);
    for (const state of POSITIONS.slice(0, 4)) {
      for (const seat of SEATS5) {
        const e = v2(state, seat);
        expect(e.version).toBe(2);
        expect(e.scalars).toHaveLength(L2.scalars);
        expect(e.entities.length % L2.entityWidth).toBe(0);
        expect(real(state, seat).version).toBe(1);
      }
    }
    expect(() => encodingLayout(3)).toThrow();
  });

  it("swapping every hidden card leaves it byte-identical; a peeking v2 encoder is caught", () => {
    expect(ignoresHiddenCards(v2)).toBe(true);
    const peeking: Encoder = (state, seat) => encodePosition(state, seat, vocab, 2);
    expect(ignoresHiddenCards(peeking)).toBe(false);
  });

  it("notices a visible change, and fails when stubbed to a constant", () => {
    expect(noticesVisibleChanges(v2)).toBe(true);
    const fixed = v2(POSITIONS[0]!, SEATS5[0]!);
    expect(noticesVisibleChanges(() => fixed)).toBe(false);
  });

  it("reads stun and corruption on a minion, which version 1 cannot see", () => {
    const state = POSITIONS.find((s) => s.seats[0]!.minions.length > 0)!;
    const seat = state.seats[0]!.id;
    const before1 = bytes(real(state, seat));
    const before2 = bytes(v2(state, seat));
    const changed = structuredClone(state);
    const m = changed.seats[0]!.minions[0]!;
    m.counters = { ...(m.counters ?? {}), stun: 1 };
    m.corruption = { [seat]: 2 };
    expect(bytes(real(changed, seat))).toBe(before1); // negative space: v1 is blind to both
    expect(bytes(v2(changed, seat))).not.toBe(before2);
  });

  it("reads the phase one-hot, the predator's ready bleed against our pool, and votes from attached cards", () => {
    const W = L2.slotScalars;
    const G = 5 * W + 3; // after the slot blocks and the three version-1 globals
    const state = POSITIONS.find((s) => {
      const seat = s.seats[0]!.id;
      const pred = slotSeats(s, seat)[4];
      return pred && pred.id !== seat && pred.minions.some((m) => !m.inTorpor);
    })!;
    expect(state, "a recorded position with a predator who has a minion in play").toBeDefined();
    const seat = state.seats[0]!.id;
    const g = v2(state, seat).scalars;
    // Exactly one phase.
    expect(g.slice(G, G + 5).reduce((a, b) => a + b, 0)).toBe(1);
    // The predator's minion, ready and unlocked with 3 bleed, against 4 pool: 0.75; locked: it threatens nothing.
    const threatened = structuredClone(state);
    const pred = threatened.seats.find((x) => x.id === slotSeats(threatened, seat)[4]!.id)!;
    for (const m of pred.minions) Object.assign(m, { locked: true });
    const m0 = pred.minions.find((m) => !m.inTorpor)!;
    Object.assign(m0, { locked: false, bleedAmount: 3 });
    threatened.seats.find((x) => x.id === seat)!.pool = 4;
    const t = v2(threatened, seat).scalars;
    expect(t[G + 5]).toBeCloseTo(0.75);
    expect(t[4 * W + 16]).toBe(3); // the predator slot's ready bleed
    expect(t[4 * W + 17]).toBe(1); // and its ready unlocked minions
    m0.locked = true;
    const locked = v2(threatened, seat).scalars;
    expect(locked[G + 5]).toBe(0);
    expect(locked[4 * W + 16]).toBe(0);
    // A vote from a card on a minion (a Baron's, an aura's) counts; v1 does not see it.
    const voting = structuredClone(state);
    const mine = voting.seats.find((x) => x.id === seat)!;
    const before = v2(voting, seat).scalars[13]!;
    const host = mine.minions.find((m) => !m.inTorpor);
    if (!host) throw new Error("fixture: no minion of ours in play");
    host.attached.push({ card: { id: "vt-1", name: "Villein" }, locked: false, usedThisPhase: false, statics: { votes: 2 }, tags: [] } as never);
    expect(v2(voting, seat).scalars[13]).toBe(before + 2);
    // Version 1 sees the attached card (as an entity) but not as votes: its scalars do not move.
    expect(real(voting, seat).scalars).toEqual(real(state, seat).scalars);
  });

  it("encodes nothing about an action in flight (training samples are quiet positions only)", () => {
    const quiet = POSITIONS.find((s) => !s.frames.some((f) => f.kind === "action") && s.seats[1]!.minions.length > 0)!;
    const seat = quiet.seats[0]!.id;
    const acting = structuredClone(quiet);
    const actor = acting.seats[1]!.minions[0]!;
    acting.frames.push({ kind: "action", actionKind: "bleed", step: "B", acting: actor.id, actingSeat: acting.seats[1]!.id,
      target: seat, directed: true } as never);
    expect(v2(acting, seat).scalars).toEqual(v2(quiet, seat).scalars);
  });
});
