/**
 * Wave 487 — Follow the Blood (100757).
 *
 * "Requires a Black Hand vampire. Only usable when a hunt action is
 * successful, after resolution. Lock this Black Hand vampire. He or she enters
 * combat with the acting vampire. This reacting vampire gets an optional
 * maneuver or press in that combat."
 * Ruling: G00006 (PIB 20150915, LSJ 19981028, ANK 20190425) — "played after
 * resolution". rules-judge (opus, SURE, 2026-12-24): the ACTING hunter is the
 * acting side of the new combat, the reactor the opposing side (Fast Reaction
 * precedent); ONE optional maneuver-or-press credit. docs/follow-the-blood-design.md
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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
function advance(e: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 300): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) throw new Error("engine ended before predicate");
    if (pred(dp)) return dp;
    e.choose(pick(dp).id);
  }
  throw new Error("advance limit reached");
}
function settle(e: VtesEngine, s: GameState) {
  for (let i = 0; i < 24 && s.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = e.decision();
    if (!dp) return;
    e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

interface Opts {
  bob?: string[];
  carol?: string[];
  w?: Partial<MinionState>;
  v1?: Partial<MinionState>;
  trace?: Array<[string, string]>;
}
/** Alice's V1 acts; Bob holds the card with W (Black Hand by default). */
function game(o: Opts = {}) {
  const s = threeSeatGame();
  s.seats.forEach((x) => (x.hand = []));
  Object.assign(find(s, "V1"), { blood: 4, capacity: 8, strength: 1, disciplines: {}, ...o.v1 });
  Object.assign(find(s, "M"), { blood: 6, capacity: 8, strength: 1, disciplines: {} });
  Object.assign(find(s, "W"), { blood: 6, capacity: 8, strength: 1, disciplines: {}, blackHand: true, ...o.w });
  (o.bob ?? ["Follow the Blood"]).forEach((n, i) => s.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  (o.carol ?? []).forEach((n, i) => s.seats[2]!.hand.push({ id: `c${i}`, name: n }));
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, o.trace ?? [["Alice", "hunt:V1"]]);
  return { s, e };
}
const offered = (t: { e: VtesEngine }) => {
  try {
    advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Follow the Blood")), 40);
    return true;
  } catch {
    return false;
  }
};

describe("Follow the Blood (100757)", () => {
  it("G00006: after a SUCCESSFUL hunt, a ready Black Hand vampire of another Methuselah may play it; locks and starts a combat with the acting hunter", () => {
    const t = game();
    expect(offered(t)).toBe(true);
    expect(t.e.decision()!.seat).toBe("Bob");
    t.e.choose(t.e.decision()!.options.find((o) => o.id.startsWith("play:Follow the Blood"))!.id);
    settle(t.e, t.s);
    advance(t.e, () => !!combat(t.s));
    const cf = combat(t.s)!;
    expect(find(t.s, "W").locked).toBe(true);
    expect(cf.acting).toBe("V1"); // the ACTING hunter is the acting side [rules-judge SURE]
    expect(cf.opposing).toBe("W"); // the reactor is the opposing side
  });

  it("ONE optional maneuver-or-press credit for the reacting vampire (opposing side), none for the hunter", () => {
    const t = game();
    advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Follow the Blood")));
    t.e.choose(t.e.decision()!.options.find((o) => o.id.startsWith("play:Follow the Blood"))!.id);
    settle(t.e, t.s);
    advance(t.e, () => !!combat(t.s));
    const cf = combat(t.s)!;
    expect(cf.eitherCredits).toEqual({ acting: 0, opposing: 1 });
    // The credit is NOT a fixed press: it is optional and unspent.
    expect(cf.presses.opposing).toBe(0);
    expect(cf.maneuverCredits.opposing).toBe(0);
  });

  it("the card is not offered to the acting hunter's own Methuselah (negative space)", () => {
    const t = game({ bob: [], carol: [], trace: [] });
    t.s.seats[0]!.hand.push({ id: "a0", name: "Follow the Blood" });
    find(t.s, "V1").blackHand = true;
    const t2 = new VtesEngine(t.s, testRegistry);
    runTrace(t2, [["Alice", "hunt:V1"]]);
    expect(offered({ e: t2 })).toBe(false);
    // positive control: the same card in Bob's hand IS offered (first test).
  });

  it("Requires a Black Hand vampire: a non-Black-Hand reactor is not offered the card (positive control above)", () => {
    const t = game({ w: { blackHand: false } });
    expect(offered(t)).toBe(false);
  });

  it("only when the hunt is SUCCESSFUL: a blocked (failed) hunt does not open it", () => {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    Object.assign(find(s, "V1"), { blood: 4, capacity: 8, strength: 1, disciplines: {} });
    Object.assign(find(s, "M"), { blood: 6, capacity: 8, strength: 1, disciplines: {} });
    find(s, "M").attached.push({ card: { id: "int", name: "intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] } as never);
    Object.assign(find(s, "W"), { blood: 6, capacity: 8, strength: 1, disciplines: {}, blackHand: true });
    s.seats[1]!.hand.push({ id: "b0", name: "Follow the Blood" });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"]]);
    // Bob's M (intercept 3) blocks the hunt: the hunt FAILS.
    const dp = advance(e, (d) => d.options.some((o) => o.id === "block:M"), 40);
    e.choose("block:M");
    expect(dp.seat).toBe("Bob");
    expect(offered({ e })).toBe(false);
  });

  it("only after a hunt: a bleed does not open it (positive control: the hunt does)", () => {
    const t = game({ trace: [["Alice", "bleed:V1"]] });
    expect(offered(t)).toBe(false);
  });
});
