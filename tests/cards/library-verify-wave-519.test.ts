/**
 * Wave 519 — High Aye (100924), High Orun (100927), Hidden Lurker (100916).
 *
 * High Aye: "Requires a Laibon with three or more Aye. +1 stealth, +2 stealth
 * if this action is undirected. If the action succeeds, you may discard up to
 * two cards from your hand (draw afterward)." Ruling LSJ 20060426. Burn option.
 *
 * High Orun: "Requires a Laibon with three or more Orun. For the remainder of
 * this action, cards that require any Disciplines cost this Laibon 1 less
 * blood, and your hand size is one card larger." Rulings LSJ 20091002,
 * ANK 20240610. Burn option.
 *
 * Hidden Lurker: "Only usable by a ready unlocked vampire other than the acting
 * minion. Only usable after a combat between the acting minion you control and
 * a blocking minion. [obf] Lock this vampire. This vampire enters combat with
 * the blocking minion. The first round of this new combat, the blocking minion
 * cannot strike. [OBF] As above, with an optional press." Rulings LSJ 19980109,
 * RTR 20020501, LSJ 19990425, LSJ 20100604-1, G00093.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { handSizeOf, playCostFor } from "../../src/engine/derived.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const has = (e: VtesEngine, prefix: string) => ids(e).some((i) => i.startsWith(prefix));
function pick(dp: DecisionPoint) {
  return dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
}
function walk(e: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 300): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) throw new Error("engine ended before predicate");
    if (pred(dp)) return dp;
    e.choose(pick(dp).id);
  }
  throw new Error("walk limit reached");
}
function choose(e: VtesEngine, prefix: string) {
  const o = e.decision()!.options.find((x) => x.id === prefix) ?? e.decision()!.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix}; legal: ${ids(e).join(", ")}`);
  e.choose(o.id);
}
/** Passes the card-play window(s) so the played card resolves. */
function settle(e: VtesEngine, s: GameState) {
  for (let i = 0; i < 24 && s.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = e.decision();
    if (!dp) return;
    e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}
const perm = (id: string, name: string): PermanentInPlay => ({
  card: { id, name }, locked: false, controller: "Alice", owner: "Alice", usedThisPhase: false, statics: {}, tags: [name],
});
const three = (name: string) => [perm(`${name}1`, name), perm(`${name}2`, name), perm(`${name}3`, name)];
const cards = (prefix: string, names: string[]) => names.map((name, i) => ({ id: `${prefix}${i}`, name }));
/** Walk until V1's action is over (no action frame left). */
const afterAction = (s: GameState) => () => !s.frames.some((f) => f.kind === "action");

describe("High Aye [100924]", () => {
  function setup(aye = 3) {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    const v = find(s, "V1");
    Object.assign(v, { sect: "laibon", capacity: 8, blood: 6 });
    v.attached = three("Aye").slice(0, aye);
    s.seats[0]!.hand = cards("a", ["High Aye", "Conditioning", "Bonding", "Deflection"]);
    s.seats[0]!.library = cards("lib", ["Conditioning", "Conditioning", "Conditioning", "Conditioning"]);
    return { s, e: new VtesEngine(s, testRegistry) };
  }
  function toBlock(e: VtesEngine, action = "bleed:V1") {
    choose(e, action);
    walk(e, (dp) => dp.options.some((o) => o.id.startsWith("block:M")));
    choose(e, "block:M");
    walk(e, (dp) => dp.seat === "Alice");
  }
  const stealth = (s: GameState) => s.eventLog.filter((ev) => ev.type === "StealthModified" && ev.source === "High Aye");

  it("gives +1 stealth on a directed action, and needs three Aye", () => {
    const { s, e } = setup();
    toBlock(e);
    choose(e, "play:High Aye");
    settle(e, s);
    expect(stealth(s)).toMatchObject([{ delta: 1 }]);
    const two = setup(2);
    toBlock(two.e);
    expect(has(two.e, "play:High Aye")).toBe(false);
  });

  it("gives +2 stealth on an undirected action", () => {
    const { s, e } = setup();
    find(s, "V1").blood = 1;
    find(s, "M").attached.push({ ...perm("eye", "Eye"), statics: { intercept: 2 }, controller: "Bob", owner: "Bob" });
    toBlock(e, "hunt:V1");
    choose(e, "play:High Aye");
    settle(e, s);
    expect(stealth(s)).toMatchObject([{ delta: 2 }]);
  });

  it("LSJ 20060426: after a successful action, discard up to two and only then draw", () => {
    const { s, e } = setup();
    toBlock(e);
    choose(e, "play:High Aye");
    settle(e, s);
    walk(e, (dp) => dp.options.some((o) => o.id.includes(":successDiscard:")));
    expect(s.frames.some((f) => f.kind === "action" || f.kind === "combat")).toBe(false);
    const before = s.seats[0]!.hand.length;
    choose(e, "choice:High Aye:a0:successDiscard:a1");
    expect(s.seats[0]!.hand).toHaveLength(before - 1);
    choose(e, "choice:High Aye:a0:successDiscard:a2");
    expect(has(e, "choice:High Aye")).toBe(false);
    expect(s.seats[0]!.hand).toHaveLength(before);
    const ash = s.seats[0]!.ashHeap!.map((c) => c.id);
    expect(ash).toEqual(expect.arrayContaining(["a1", "a2"]));
    expect(ash).not.toContain("a3");
  });

  it("the discard may be declined at once", () => {
    const { s, e } = setup();
    toBlock(e);
    choose(e, "play:High Aye");
    settle(e, s);
    walk(e, (dp) => dp.options.some((o) => o.id.includes(":successDiscard:")));
    const hand = s.seats[0]!.hand.map((c) => c.id);
    choose(e, "choice:High Aye:a0:successDiscard:done");
    expect(s.seats[0]!.hand.map((c) => c.id)).toEqual(hand);
  });

  it("a blocked action offers no discard", () => {
    const { s, e } = setup();
    find(s, "M").attached.push({ ...perm("eye", "Eye"), statics: { intercept: 3 }, controller: "Bob", owner: "Bob" });
    toBlock(e);
    choose(e, "play:High Aye");
    settle(e, s);
    let offered = false;
    walk(e, (dp) => {
      offered ||= dp.options.some((o) => o.id.includes(":successDiscard:"));
      return afterAction(s)();
    });
    expect(s.eventLog.some((ev) => ev.type === "BlockSucceeded")).toBe(true);
    expect(offered || has(e, "choice:High Aye")).toBe(false);
  });

  it("carries the burn option, withheld while a minion meets the requirement", () => {
    const { s } = setup();
    expect(testRegistry["High Aye"]!.burnOptionDiscardable!(s, "Alice")).toBe(false);
    expect(testRegistry["High Aye"]!.burnOptionDiscardable!(setup(2).s, "Alice")).toBe(true);
  });
});

describe("High Orun [100927]", () => {
  function setup(o: { orun?: number; play?: boolean } = {}) {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    const v = find(s, "V1");
    Object.assign(v, { sect: "laibon", capacity: 8, blood: 6, disciplines: { dom: "basic" } });
    v.attached = three("Orun").slice(0, o.orun ?? 3);
    s.seats[0]!.hand = cards("a", ["High Orun", "Conditioning"]);
    s.seats[0]!.library = cards("lib", ["Bonding", "Bonding", "Bonding"]);
    const e = new VtesEngine(s, testRegistry);
    choose(e, "bleed:V1");
    walk(e, (dp) => dp.seat === "Alice" && dp.options.some((x) => x.id.startsWith("play:Conditioning")));
    return { s, e };
  }

  it("LSJ 20091002: Discipline cards cost this Laibon 1 less for this action", () => {
    const { s, e } = setup();
    choose(e, "play:High Orun");
    settle(e, s);
    walk(e, (dp) => dp.seat === "Alice" && dp.options.some((x) => x.id.startsWith("play:Conditioning")));
    choose(e, "play:Conditioning");
    settle(e, s);
    expect(find(s, "V1").blood).toBe(6);
    const control = setup();
    choose(control.e, "play:Conditioning");
    settle(control.e, control.s);
    expect(find(control.s, "V1").blood).toBe(5);
  });

  it("the discount is this Laibon's alone", () => {
    const { s, e } = setup();
    choose(e, "play:High Orun");
    settle(e, s);
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    const card = { name: "Deflection", types: ["reaction" as const], requires: ["dom"], bloodCost: 1, poolCost: 0 };
    expect(playCostFor(s, card, find(s, "V1"), af, null).blood).toBe(0);
    expect(playCostFor(s, card, find(s, "W"), af, null).blood).toBe(1);
    // "cards that require any Disciplines": a card requiring none is not cheaper.
    expect(playCostFor(s, { ...card, requires: [] }, find(s, "V1"), af, null).blood).toBe(1);
  });

  it("gives one more card in hand until the action ends, then discards down", () => {
    const { s, e } = setup();
    const size = handSizeOf(s, "Alice");
    choose(e, "play:High Orun");
    settle(e, s);
    expect(handSizeOf(s, "Alice")).toBe(size + 1);
    walk(e, () => afterAction(s)());
    expect(handSizeOf(s, "Alice")).toBe(size);
    expect(s.seats[0]!.hand.length).toBeLessThanOrEqual(size);
  });

  it("needs three Orun; the burn option is out while a Laibon has them [ANK 20240610]", () => {
    const two = setup({ orun: 2 });
    expect(has(two.e, "play:High Orun")).toBe(false);
    expect(testRegistry["High Orun"]!.burnOptionDiscardable!(two.s, "Alice")).toBe(true);
    const full = setup();
    expect(has(full.e, "play:High Orun")).toBe(true);
    find(full.s, "V1").inTorpor = true;
    expect(testRegistry["High Orun"]!.burnOptionDiscardable!(full.s, "Alice")).toBe(false);
  });

  it("is also a reaction for a Laibon being acted against", () => {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    const m = find(s, "M");
    Object.assign(m, { sect: "laibon", capacity: 8, blood: 6 });
    m.attached = three("Orun").map((p) => ({ ...p, controller: "Bob", owner: "Bob" }));
    s.seats[1]!.hand = cards("b", ["High Orun"]);
    const e = new VtesEngine(s, testRegistry);
    const size = handSizeOf(s, "Bob");
    choose(e, "bleed:V1");
    walk(e, (dp) => dp.seat === "Bob" && dp.options.some((x) => x.id.startsWith("play:High Orun")));
    choose(e, "play:High Orun");
    settle(e, s);
    expect(handSizeOf(s, "Bob")).toBe(size + 1);
  });
});

describe("Hidden Lurker [100916]", () => {
  interface O { obf?: "basic" | "superior"; locked?: boolean; blockerBlood?: number; hand?: number }
  /** Alice's V1 bleeds, Bob's M blocks, combat is fought out. */
  function setup(o: O = {}) {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { obf: o.obf ?? "basic" }, locked: !!o.locked, blood: 6 }));
    Object.assign(find(s, "V1"), { blood: 6, disciplines: { obf: "superior" } });
    Object.assign(find(s, "M"), { blood: o.blockerBlood ?? 6, capacity: 8 });
    s.seats[0]!.hand = cards("a", ["Hidden Lurker"]);
    const e = new VtesEngine(s, testRegistry);
    choose(e, "bleed:V1");
    walk(e, (dp) => dp.options.some((x) => x.id.startsWith("block:M")));
    choose(e, "block:M");
    walk(e, (dp) => !!combat(s) && dp.window === "combat.beforeRange");
    return { s, e };
  }
  const offered = (e: VtesEngine) => has(e, "play:Hidden Lurker");
  function toWindow(s: GameState, e: VtesEngine) {
    let seen = false;
    walk(e, () => {
      seen = offered(e);
      return seen || afterAction(s)();
    });
    return seen;
  }

  it("LSJ 19990425: another unlocked vampire of the acting Methuselah, never the acting one", () => {
    const { s, e } = setup();
    expect(toWindow(s, e)).toBe(true);
    expect(e.decision()!.seat).toBe("Alice");
    const plays = ids(e).filter((i) => i.startsWith("play:Hidden Lurker"));
    expect(plays.every((i) => i.includes(":V2:"))).toBe(true);
  });

  it("is not offered to a locked vampire", () => {
    const { s, e } = setup({ locked: true });
    expect(toWindow(s, e)).toBe(false);
  });

  it("LSJ 20100604-1: not against a blocker on the way to torpor", () => {
    const { s, e } = setup({ blockerBlood: 0 });
    expect(toWindow(s, e)).toBe(false);
    expect(find(s, "M").inTorpor).toBe(true);
  });

  it("RTR 20020501 / G00093 LSJ 20001126: locks, fights the blocker, who cannot strike in round 1", () => {
    const { s, e } = setup();
    expect(toWindow(s, e)).toBe(true);
    choose(e, "play:Hidden Lurker:basic");
    settle(e, s);
    walk(e, () => !!combat(s) && combat(s)!.acting === "V2");
    expect(combat(s)!.opposing).toBe("M");
    expect(find(s, "V2").locked).toBe(true);
    expect(combat(s)!.cannotStrikeRound).toEqual({ acting: false, opposing: true });
    expect(combat(s)!.presses.acting).toBe(0);
  });

  it("[OBF] also grants an optional press; [obf] does not offer it", () => {
    const basic = setup();
    toWindow(basic.s, basic.e);
    expect(has(basic.e, "play:Hidden Lurker:superior")).toBe(false);
    const { s, e } = setup({ obf: "superior" });
    expect(toWindow(s, e)).toBe(true);
    choose(e, "play:Hidden Lurker:superior");
    settle(e, s);
    walk(e, () => !!combat(s) && combat(s)!.acting === "V2");
    expect(combat(s)!.presses.acting).toBe(1);
  });

  it("RTR 20020501: not usable while another combat is already queued", () => {
    const { s, e } = setup();
    expect(toWindow(s, e)).toBe(true);
    const af = s.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    af.queuedCombats.push({ a: "V1", b: "M" } as (typeof af.queuedCombats)[number]);
    expect(offered(e)).toBe(false);
  });

  it("LSJ 19980109: the new combat loses a pending continue-as-if-unblocked", () => {
    const { s, e } = setup();
    expect(toWindow(s, e)).toBe(true);
    const af = s.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    af.continueUnblocked = true;
    choose(e, "play:Hidden Lurker:basic");
    settle(e, s);
    walk(e, () => !!combat(s) && combat(s)!.acting === "V2");
    expect(af.continueUnblocked).toBeFalsy();
  });

  // G00093 LSJ 19970814-2: not applicable — gaining additional strikes while unable to strike is the combat engine's rule, not this card's.
});
