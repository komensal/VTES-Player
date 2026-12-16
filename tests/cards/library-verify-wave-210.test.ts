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
/** Pass until the block attempt has resolved (the card and the block). */
function resolveBlock(t: T) {
  for (let i = 0; i < 8 && t.engine.decision() && ids(t).includes("pass"); i++) {
    if (!t.state.frames.some((f) => f.kind === "blockAttempt" || f.kind === "cardPlay")) break;
    t.engine.choose("pass");
  }
}
function play(t: T) {
  expect(walkTo(t, BB)).toBe(true);
  t.engine.choose(ids(t).find((x) => x.startsWith(BB))!);
  resolveBlock(t);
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
  it("RTR 20000501: not playable when the target crypt is empty (either crypt)", () => {
    expect(walkTo(blocked({ theirTop: null }), BB)).toBe(false);
    expect(walkTo(blocked({ mineTop: null }), BB)).toBe(false);
  });
  it("LSJ 20070411-2: an empty crypt on either side bars the play", () => {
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
    resolveBlock(t);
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
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(find(t.state, "V1")!.attached.some((p) => p.card.id === "bb")).toBe(false);
  });
  it("RTR 19970630: the damage is environmental (no source), so strike prevention cannot touch it", () => {
    const t = blocked({ mineTop: 3, theirTop: 6 });
    expect(walkTo(t, BB)).toBe(true);
    t.engine.choose(ids(t).find((x) => x.startsWith(BB))!);
    resolveBlock(t);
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
      // The block SUCCEEDED (LSJ 20040312 window) but no combat ever began.
      expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
      expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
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
  it("LSJ 20090322: the cancelled combat leaves the action blocked, not continued", () => {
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

// --- Wave 210b: the BLOCK-ATTEMPT window (batch of v0.14.15) -------------------

const offered = (t: T, prefix: string) => ids(t).filter((x) => x.startsWith(prefix));
const CT = "play:Change of Target";

describe("Bear-Baiting — window (LSJ 20040312)", () => {
  it("is offered at the first decision of the block attempt, before the block resolves", () => {
    const t = blocked();
    expect(t.state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(offered(t, BB)).toHaveLength(1);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
  });
  it("NEGATIVE: not offered once the combat has begun (the combat window is no longer its window)", () => {
    const t = blocked();
    const step = () => t.engine.choose(ids(t).includes("pass") ? "pass" : ids(t)[0]!);
    for (let i = 0; i < 4 && !combat(t.state) && t.engine.decision(); i++) step();
    expect(combat(t.state)).toBeDefined();
    for (let i = 0; i < 12 && t.engine.decision() && combat(t.state); i++) {
      expect(offered(t, BB)).toHaveLength(0);
      step();
    }
  });
  it("NEGATIVE: not offered when the block would not succeed (stealth beats intercept)", () => {
    const t = blocked();
    // Alice's V1 gets enough stealth to beat the blocker's intercept (0) — forced via the log-free
    // route: a failing attempt is simulated by marking the frame.
    const ba = t.state.frames.find((f) => f.kind === "blockAttempt");
    if (ba?.kind === "blockAttempt") ba.forceFail = true;
    expect(offered(t, BB)).toHaveLength(0);
  });
  for (const [label, mine, theirs] of [["younger", 3, 6], ["older", 6, 3], ["same age", 5, 5]] as const) {
    it(`LSJ 20040312: Change of Target can still be played after Bear-Baiting (${label})`, () => {
      const t = blocked({ mineTop: mine, theirTop: theirs, extraHand: ["Change of Target"] });
      expect(offered(t, CT).length).toBeGreaterThan(0);
      t.engine.choose(offered(t, BB)[0]!);
      for (let i = 0; i < 6 && !offered(t, CT).length && ids(t).includes("pass"); i++) t.engine.choose("pass");
      expect(offered(t, CT), `after BB: ${ids(t).join(",")}`).not.toHaveLength(0);
      t.engine.choose(offered(t, CT)[0]!);
      resolveBlock(t);
      // The action ended unsuccessfully: no combat, the actor is unlocked, the bleed never resolved.
      expect(combat(t.state)).toBeUndefined();
      expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
      expect(find(t.state, "V1")!.locked).toBe(false);
    });
  }
});

describe("Bear-Baiting — LSJ 20090322 / ANK 20181003 / LSJ 20010803: continuing a cancelled combat", () => {
  it("LSJ 20090322: Mask of a Thousand Faces cannot be used to continue it (older branch)", () => {
    const t = blocked({ mineTop: 6, theirTop: 3, extraHand: ["Mask of a Thousand Faces"] });
    // Mask is played by ANOTHER unlocked vampire, not by the acting V1.
    t.state.seats[0]!.minions.push(makeMinion("V2", "Alice", {
      disciplines: { obf: "basic" }, sect: "anarch", capacity: 4,
    }));
    expect(offered(t, "play:Mask of a Thousand Faces").length, "positive control").toBeGreaterThan(0);
    t.engine.choose(offered(t, BB)[0]!);
    for (let i = 0; i < 6 && t.engine.decision() && t.state.frames.some((f) => f.kind === "cardPlay"); i++) t.engine.choose("pass");
    expect(offered(t, "play:Mask of a Thousand Faces")).toHaveLength(0);
    // And the action stays blocked once everything resolves.
    resolveBlock(t);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BlockFailed")).toBe(false);
    expect(find(t.state, "W")!.locked).toBe(true);
  });
  it("ANK 20181003: Crypt's Sons CAN continue the action as if unblocked (older branch)", () => {
    const t = blocked({ mineTop: 6, theirTop: 3 });
    const cs = testRegistry["Crypt's Sons"]!.permanentEntry?.("basic");
    find(t.state, "V1")!.attached.push({
      card: { id: "cs", name: "Crypt's Sons" },
      locked: false,
      usedThisPhase: false,
      statics: cs?.statics ?? {},
      tags: cs?.tags ?? [],
      ...(cs?.life !== undefined ? { life: cs.life } : {}),
    });
    const bobPool = t.state.seats[1]!.pool;
    t.engine.choose(offered(t, BB)[0]!);
    for (let i = 0; i < 6 && t.engine.decision() && t.state.frames.some((f) => f.kind === "cardPlay"); i++) t.engine.choose("pass");
    expect(ids(t)).toContain("ability:Crypt's Sons:cs:breakblock");
    t.engine.choose("ability:Crypt's Sons:cs:breakblock");
    for (let i = 0; i < 20 && t.engine.decision() && t.state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt"); i++) {
      t.engine.choose(ids(t).includes("pass") ? "pass" : ids(t)[0]!);
    }
    // The action continued: the bleed of 1 resolved against Bob; no combat occurred.
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(t.state.seats[1]!.pool).toBeLessThan(bobPool);
  });
  // LSJ 20010803: not applicable — Momentary Delay needs an action blocked by a vampire of
  // capacity 5 or less while its user has capacity 7 or more, and Bear-Baiting needs the blocker
  // OLDER than the actor; the two conditions cannot hold together.
});

describe("Bear-Baiting — stealth after resolution (owner decision 2026-12-07)", () => {
  it("younger branch: later stealth can fail the block; the damage and shuffles stand", () => {
    const t = blocked({ mineTop: 3, theirTop: 6, extraHand: ["Lost in Crowds"] });
    find(t.state, "V1")!.disciplines = { obf: "basic" };
    const before = find(t.state, "V1")!.blood;
    t.engine.choose(offered(t, BB)[0]!);
    let stealth: string | undefined;
    for (let i = 0; i < 8 && !(stealth = offered(t, "play:Lost in Crowds")[0]); i++) {
      if (ids(t).includes("pass")) t.engine.choose("pass");
    }
    expect(stealth, `options after Bear-Baiting: ${ids(t).join(",")}`).toBeDefined();
    t.engine.choose(stealth!);
    resolveBlock(t);
    expect(t.state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(combat(t.state)).toBeUndefined();
    expect(damage(t.state)).toHaveLength(1);
    expect(find(t.state, "V1")!.blood).toBe(before - 2); // card cost + environmental damage
    expect(shuffled(t.state, "Alice")).toBe(1);
    expect(shuffled(t.state, "Bob")).toBe(1);
  });

  it("older branch: further stealth is barred; the block and attachment stand", () => {
    const t = blocked({ mineTop: 6, theirTop: 3, extraHand: ["Lost in Crowds"] });
    find(t.state, "V1")!.disciplines = { obf: "basic" };
    t.engine.choose(offered(t, BB)[0]!);
    for (let i = 0; i < 6 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      expect(offered(t, "play:Lost in Crowds")).toHaveLength(0);
      if (ids(t).includes("pass")) t.engine.choose("pass");
    }
    resolveBlock(t);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BlockFailed")).toBe(false);
    expect(find(t.state, "V1")!.attached.some((p) => p.card.id === "bb")).toBe(true);
    expect(damage(t.state)).toHaveLength(0);
  });
});
