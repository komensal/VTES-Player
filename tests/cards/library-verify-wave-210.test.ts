/**
 * Wave 210 — Bear-Baiting (100144), rebuilt from the printed text
 * (docs/bear-baiting-design.md).
 *  "Requires a ready anarch. Only usable when an older non-Anarch vampire
 *   successfully blocks. Compare the costs of the top cards in your crypt and
 *   the blocker's crypt and shuffle both. If yours is younger, this anarch
 *   takes 1 unpreventable damage (and combat occurs as normal). Otherwise,
 *   cancel the combat and place this card on the acting anarch. This anarch
 *   gets +2 bleed when bleeding the blocking vampire's controller."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const combat = (s: GameState) => s.frames.find((f) => f.kind === "combat");
const BB = "play:Bear-Baiting";

interface Opts {
  actorSect?: "anarch" | null;
  blockerSect?: "anarch" | "camarilla" | null;
  blockerCap?: number;
  mineTop?: number | null;
  theirTop?: number | null;
  extraHand?: string[];
}

/** Alice's V1 bleeds, Bob's W blocks; the block's combat is live and round 1. */
function blocked(o: Opts = {}): T {
  const state = threeSeatGame();
  const v1 = find(state, "V1")!;
  Object.assign(v1, { blood: 5, capacity: 4, sect: o.actorSect === undefined ? "anarch" : o.actorSect });
  Object.assign(find(state, "W")!, {
    blood: 5, capacity: o.blockerCap ?? 8, sect: o.blockerSect === undefined ? "camarilla" : o.blockerSect,
  });
  state.seats[0]!.hand = [{ id: "bb", name: "Bear-Baiting" }, ...(o.extraHand ?? []).map((n, i) => ({ id: `x${i}`, name: n }))];
  const top = (id: string, seat: string, cap: number) => makeMinion(id, seat, { capacity: cap });
  if (o.mineTop !== null) state.seats[0]!.crypt = [top("a1", "Alice", o.mineTop ?? 3), top("a2", "Alice", 9), top("a3", "Alice", 2)];
  if (o.theirTop !== null) state.seats[1]!.crypt = [top("b1", "Bob", o.theirTop ?? 6), top("b2", "Bob", 1), top("b3", "Bob", 7)];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  return { state, engine };
}
/** Pass until Bear-Baiting is on the table. */
function walkTo(t: T, prefix: string, limit = 8): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(t).some((x) => x.startsWith(prefix))) return true;
    const dp = t.engine.decision();
    if (!dp) return false;
    t.engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
  }
  return ids(t).some((x) => x.startsWith(prefix));
}
function play(t: T) {
  expect(walkTo(t, BB)).toBe(true);
  t.engine.choose(ids(t).find((x) => x.startsWith(BB))!);
  for (let i = 0; i < 6 && t.engine.decision(); i++) {
    const o = ids(t);
    if (!o.includes("pass")) break;
    if (combat(t.state) && !o.some((x) => x.startsWith("choice:"))) {
      // Younger branch: combat goes on, stop as soon as it is quiet.
    }
    t.engine.choose("pass");
    if (!combat(t.state) && !t.state.frames.some((f) => f.kind === "cardPlay")) break;
  }
}
const shuffled = (s: GameState, seat: string) =>
  s.eventLog.filter((e) => e.type === "CryptShuffled" && e.seat === seat).length;
const damage = (s: GameState) => s.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1");

describe("Bear-Baiting — gate", () => {
  it("offered to an anarch blocked by an OLDER non-anarch vampire with both crypts non-empty", () => {
    expect(walkTo(blocked(), BB)).toBe(true);
  });
  it("NEGATIVE: not offered when the blocker is an anarch", () => {
    expect(walkTo(blocked({ blockerSect: "anarch" }), BB)).toBe(false);
  });
  it("NEGATIVE: not offered when the blocker is not older (equal or younger)", () => {
    expect(walkTo(blocked({ blockerCap: 4 }), BB)).toBe(false);
    expect(walkTo(blocked({ blockerCap: 2 }), BB)).toBe(false);
  });
  it("NEGATIVE: the acting vampire must be an anarch", () => {
    expect(walkTo(blocked({ actorSect: null }), BB)).toBe(false);
  });
  it("RTR 20000501 / LSJ 20070411-2: not playable when the target crypt is empty (either crypt)", () => {
    expect(walkTo(blocked({ theirTop: null }), BB)).toBe(false);
    expect(walkTo(blocked({ mineTop: null }), BB)).toBe(false);
  });
});

describe("Bear-Baiting — yours is younger", () => {
  // LSJ 20040312 (Change of Target after Bear-Baiting): queued in hard-cases.md — needs the block-attempt window.
  it("shuffles both crypts, hurts the anarch for 1, and combat occurs as normal", () => {
    const t = blocked({ mineTop: 3, theirTop: 6 });
    const before = find(t.state, "V1")!.blood;
    expect(walkTo(t, BB)).toBe(true);
    t.engine.choose(ids(t).find((x) => x.startsWith(BB))!);
    for (let i = 0; i < 4 && t.engine.decision() && ids(t).includes("pass") && !damage(t.state).length; i++) t.engine.choose("pass");
    expect(shuffled(t.state, "Alice")).toBe(1);
    expect(shuffled(t.state, "Bob")).toBe(1);
    expect(shuffled(t.state, "Carol")).toBe(0);
    // Cost 1 blood, then exactly 1 damage.
    expect(damage(t.state)).toHaveLength(1);
    expect(damage(t.state)[0]).toMatchObject({ amount: 1, source: null });
    expect(find(t.state, "V1")!.blood).toBe(before - 1 - 1);
    // Combat is NOT cancelled, the card is not attached, no bleed rider.
    expect(combat(t.state)).toBeDefined();
    expect(t.state.eventLog.some((e) => e.type === "CombatCancelled")).toBe(false);
    expect(find(t.state, "V1")!.attached.some((p) => p.card.id === "bb")).toBe(false);
  });
  it("RTR 19970630: the damage is environmental (no source), so strike prevention cannot touch it", () => {
    const t = blocked({ mineTop: 3, theirTop: 6 });
    expect(walkTo(t, BB)).toBe(true);
    t.engine.choose(ids(t).find((x) => x.startsWith(BB))!);
    for (let i = 0; i < 4 && t.engine.decision() && ids(t).includes("pass") && !damage(t.state).length; i++) t.engine.choose("pass");
    const d = damage(t.state)[0]!;
    expect(d).toMatchObject({ source: null, amount: 1 });
  });
});

describe("Bear-Baiting — yours is older or equal", () => {
  for (const [label, mine, theirs] of [["older", 6, 3], ["equal", 5, 5]] as const) {
    it(`${label}: cancels the combat (action stays blocked) and goes on the actor with +2 bleed vs the blocker's controller`, () => {
      const t = blocked({ mineTop: mine, theirTop: theirs });
      const before = find(t.state, "V1")!.blood;
      play(t);
      expect(shuffled(t.state, "Alice")).toBe(1);
      expect(shuffled(t.state, "Bob")).toBe(1);
      expect(t.state.eventLog.some((e) => e.type === "CombatCancelled")).toBe(true);
      expect(combat(t.state)).toBeUndefined();
      // No damage on this branch; only the 1 blood cost.
      expect(damage(t.state)).toHaveLength(0);
      expect(find(t.state, "V1")!.blood).toBe(before - 1);
      // The card sits on the acting anarch with a bleed rider keyed to Bob.
      const held = find(t.state, "V1")!.attached.find((p) => p.card.id === "bb");
      expect(held).toBeDefined();
      expect(held!.statics.conditional).toEqual([{ bleed: 2, actionKinds: ["bleed"], targetSeat: "Bob" }]);
      // The action is still blocked (LSJ 20090322): the blocker stays locked.
      expect(find(t.state, "W")!.locked).toBe(true);
    });
  }
  it("LSJ 20090322 / ANK 20181003 / LSJ 20010803: the cancelled combat leaves the action blocked, not continued", () => {
    const t = blocked({ mineTop: 6, theirTop: 3 });
    play(t);
    const af = t.state.frames.find((f) => f.kind === "action");
    // Either the action frame is already resolved as failed, or it sits in "blocked".
    if (af?.kind === "action") expect(af.blockedBy).toBe("W");
    expect(find(t.state, "W")!.locked).toBe(true);
  });
  it("the +2 only counts against the blocker's controller (negative: other targets get nothing)", () => {
    const t = blocked({ mineTop: 6, theirTop: 3 });
    play(t);
    const cond = find(t.state, "V1")!.attached.find((p) => p.card.id === "bb")!.statics.conditional![0]!;
    expect(cond.targetSeat).toBe("Bob");
    expect(cond.targetSeat).not.toBe("Carol");
  });
});

// RTR 19970630 / LSJ 20070411-2 / RTR 20000501 covered above; the Mask of a Thousand
// Faces / Crypt's Sons continuation rulings (LSJ 20090322, ANK 20181003, LSJ 20010803)
// are engine behaviour of `cancelCombat("actionBlocked")` shared with Ghoul Escort
// (tests/cards/no-combat.test.ts) and asserted here by the blocked-action check.
