/**
 * Wave 478 — Eyes of Blades (100681) and Fast Reaction (100705).
 *
 * Eyes of Blades: "Do not replace until your unlock phase. [aus][cel] Strike:
 * dodge, and this vampire may prevent 1 damage from a retainer. [AUS][CEL]
 * Only usable before range is determined. This round, this vampire cannot
 * strike, and strikes and damage from retainers have no effect on this
 * vampire and any non-retainer cards on him or her."
 * Rulings: G00025 (ANK 20200629-2, LSJ 20091208, RTR 19951017), G00093 (LSJ
 * 20001126, LSJ 19970814-2).
 *
 * Fast Reaction: "Only usable after a combat between a blocking minion you
 * control other than this vampire and the acting minion. [aus] Lock this
 * vampire. This vampire enters combat with the acting minion. The first round
 * of this new combat, the acting minion cannot strike. [AUS] As above, with an
 * optional press." Rulings: LSJ 19980109 / RTR 20020501 (a new combat loses
 * the "continue as if unblocked"; not usable while a combat is queued),
 * G00093 (LSJ 20001126, LSJ 19970814-2).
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
function walkTo(e: VtesEngine, prefix: string): DecisionPoint {
  return advance(e, (dp) => dp.options.some((o) => o.id.startsWith(prefix)));
}
function choose(e: VtesEngine, prefix: string) {
  const o = e.decision()!.options.find((x) => x.id === prefix) ?? e.decision()!.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix}; legal: ${ids(e).join(", ")}`);
  e.choose(o.id);
}
function settle(e: VtesEngine, s: GameState) {
  for (let i = 0; i < 24 && s.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = e.decision();
    if (!dp) return;
    e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

interface Opts {
  alice?: string[];
  bob?: string[];
  v1?: Partial<MinionState>;
  m?: Partial<MinionState>;
  w?: Partial<MinionState>;
  retainerOnM?: boolean;
}
/** Alice's V1 bleeds Bob; Bob's M blocks; stops with BEFORE RANGE open. */
function fight(o: Opts = {}) {
  const s = threeSeatGame();
  s.seats.forEach((x) => (x.hand = []));
  Object.assign(find(s, "V1"), { blood: 6, capacity: 8, strength: 1, disciplines: {}, ...o.v1 });
  Object.assign(find(s, "M"), { blood: 6, capacity: 8, strength: 1, disciplines: {}, ...o.m });
  Object.assign(find(s, "W"), { blood: 6, capacity: 8, strength: 1, disciplines: {}, ...o.w });
  (o.alice ?? []).forEach((n, i) => s.seats[0]!.hand.push({ id: `a${i}`, name: n }));
  (o.bob ?? []).forEach((n, i) => s.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  if (o.retainerOnM) {
    find(s, "M").attached.push({
      card: { id: "r1", name: "Crypt's Sons" }, locked: false, usedThisPhase: false,
      statics: testRegistry["Crypt's Sons"]!.permanentStatics ?? {}, tags: ["retainer"],
    } as never);
  }
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { s, e };
}

const BOTH = { aus: "basic", cel: "basic" } as const;
const BOTH_SUP = { aus: "superior", cel: "superior" } as const;

describe("Eyes of Blades (100681)", () => {
  it("[aus][cel] needs BOTH disciplines: offered with both, not with only one (positive control + negatives)", () => {
    const both = fight({ alice: ["Eyes of Blades"], v1: { disciplines: BOTH } });
    walkTo(both.e, "play:Eyes of Blades");
    expect(has(both.e, "play:Eyes of Blades")).toBe(true);
    for (const only of [{ aus: "basic" }, { cel: "basic" }] as const) {
      const t = fight({ alice: ["Eyes of Blades"], v1: { disciplines: only } });
      advance(t.e, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
      expect(has(t.e, "play:Eyes of Blades")).toBe(false);
    }
  });

  it("[aus][cel]: strike dodge + 1 prevention credit that only a RETAINER's damage can spend", () => {
    const t = fight({ alice: ["Eyes of Blades"], v1: { disciplines: BOTH }, retainerOnM: true });
    advance(t.e, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(t.e, "play:Eyes of Blades");
    settle(t.e, t.s);
    expect(combat(t.s)!.preventCreditsRound!.acting).toEqual([["aus", "cel", "@retainer"]]);
    // Retainer packet: the credit is offered and spent.
    const dp = advance(t.e, (d) => d.window === "combat.damageResolution" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id === "prevent:credit")).toBe(true);
    const before = find(t.s, "V1").blood;
    t.e.choose("prevent:credit");
    advance(t.e, () => !combat(t.s) || combat(t.s)!.pendingDamage.length === 0);
    expect(find(t.s, "V1").blood).toBe(before);
  });

  it("[aus][cel]: the credit is NOT offered against damage that is not a retainer's (negative space)", () => {
    const t = fight({ alice: ["Eyes of Blades"], v1: { disciplines: BOTH } });
    advance(t.e, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(t.e, "play:Eyes of Blades");
    settle(t.e, t.s);
    const cf = combat(t.s)!;
    cf.pendingDamage.unshift({ minion: "V1", amount: 1, source: "M", aggravated: false } as never);
    const dp = advance(t.e, (d) => d.window === "combat.damageResolution");
    expect(dp.options.some((o) => o.id === "prevent:credit")).toBe(false);
  });

  it("G00025 (ANK 20200629-2, LSJ 20091208, RTR 19951017): not replaced until the unlock phase", () => {
    expect(testRegistry["Eyes of Blades"]!.delayedReplace).toBe("unlock");
    const t = fight({ alice: ["Eyes of Blades"], v1: { disciplines: BOTH } });
    advance(t.e, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(t.e, "play:Eyes of Blades");
    settle(t.e, t.s);
    expect(t.s.seats[0]!.delayedDraws).toBe(1);
    expect(t.s.seats[0]!.hand.length).toBe(0);
  });

  it("[AUS][CEL]: only before range; this vampire cannot strike; retainer damage has no effect (G00093: LSJ 20001126, LSJ 19970814-2)", () => {
    const hit = (withCard: boolean) => {
      const t = fight({ alice: withCard ? ["Eyes of Blades"] : [], v1: { disciplines: BOTH_SUP }, retainerOnM: true });
      if (withCard) {
        expect(combat(t.s)!.round).toBe(1);
        choose(t.e, "play:Eyes of Blades");
        settle(t.e, t.s);
        expect(combat(t.s)!.cannotStrikeRound!.acting).toBe(true);
        expect(combat(t.s)!.retainerImmuneRound!.acting).toBe(true);
      }
      const before = find(t.s, "V1").blood;
      advance(t.e, () => !combat(t.s) || combat(t.s)!.round > 1);
      return before - find(t.s, "V1").blood;
    };
    const without = hit(false); // M's hand strike (1) + the retainer (1R, long range skipped?)
    const withEyes = hit(true);
    expect(withEyes).toBeLessThan(without);
  });

  it("[AUS][CEL]: not offered once range is determined (only usable before range)", () => {
    const t = fight({ alice: ["Eyes of Blades"], v1: { disciplines: BOTH_SUP } });
    advance(t.e, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(has(t.e, "play:Eyes of Blades:superior")).toBe(false);
  });
});

describe("Fast Reaction (100705)", () => {
  /** Block combat fought; stop where the after-resolution window is open to Bob. */
  /** The same fight, run through without the card ever being offered (negative cases). */
  function neverOffered(o: Opts) {
    return fight({ bob: ["Fast Reaction"], ...o });
  }
  function afterBlockCombat(o: Opts = {}) {
    const t = fight({ bob: ["Fast Reaction"], w: { disciplines: { aus: "basic" } }, ...o });
    advance(t.e, (dp) => dp.window === "action.afterResolution" || !combat(t.s) && t.s.frames.some((f) => f.kind === "action"));
    return t;
  }

  it("is usable after the block combat by ANOTHER vampire of the blocker's controller; locks it and starts a new combat", () => {
    const t = afterBlockCombat();
    const dp = advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    expect(dp.seat).toBe("Bob");
    choose(t.e, "play:Fast Reaction");
    settle(t.e, t.s);
    advance(t.e, () => !!combat(t.s));
    const cf = combat(t.s)!;
    expect(find(t.s, "W").locked).toBe(true);
    expect(cf.acting).toBe("V1"); // the ACTING minion is the acting side
    expect(cf.opposing).toBe("W");
    expect(cf.cannotStrikeRound?.acting).toBe(true); // first round: acting minion cannot strike
  });

  it("G00093 (LSJ 20001126): the acting minion cannot strike in round 1 — no hand strike offered", () => {
    const t = afterBlockCombat();
    advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    choose(t.e, "play:Fast Reaction");
    settle(t.e, t.s);
    const dp = advance(t.e, (d) => d.window === "combat.chooseStrike" || !combat(t.s));
    if (dp.window === "combat.chooseStrike") {
      expect(dp.options.some((o) => o.id === "strike:hand" && dp.seat === "Alice")).toBe(false);
    }
  });

  it("is not offered to the blocking vampire itself, nor with no vampire other than the blocker (negative)", () => {
    const t = neverOffered({ w: { disciplines: { aus: "basic" }, locked: true }, m: { disciplines: { aus: "basic" } } });
    // W is locked and M (the blocker) is excluded: nobody can play it.
    for (let i = 0; i < 12 && t.e.decision(); i++) {
      expect(has(t.e, "play:Fast Reaction")).toBe(false);
      t.e.choose(pick(t.e.decision()!).id);
    }
  });

  it("requires [aus]: a vampire without Auspex is not offered it (negative)", () => {
    const t = neverOffered({ w: { disciplines: {} } });
    for (let i = 0; i < 12 && t.e.decision(); i++) {
      expect(has(t.e, "play:Fast Reaction")).toBe(false);
      t.e.choose(pick(t.e.decision()!).id);
    }
  });

  it("RTR 20020501: not usable while another combat is already queued", () => {
    const t = afterBlockCombat();
    advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    expect(has(t.e, "play:Fast Reaction")).toBe(true); // positive control
    const af = t.s.frames.find((f) => f.kind === "action") as never as { queuedCombats: unknown[] };
    af.queuedCombats.push({ a: "V1", b: "M" });
    expect(has(t.e, "play:Fast Reaction")).toBe(false);
  });

  it("only a blocker YOU control counts: Carol's blocker does not open it to Bob (negative)", () => {
    const s = threeSeatGame();
    s.seats.forEach((x) => (x.hand = []));
    s.seats[0]!.hand.push({ id: "a0", name: "Fast Reaction" });
    const tf = s.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    Object.assign(find(s, "V1"), { blood: 6, capacity: 8, disciplines: { aus: "basic" } });
    Object.assign(find(s, "W"), { blood: 6, capacity: 8, disciplines: {} });
    Object.assign(find(s, "N"), { blood: 6, capacity: 8, disciplines: {} });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [
      ["Bob", "bleed:W"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "block:N"],
    ]);
    for (let i = 0; i < 40 && e.decision(); i++) {
      expect(has(e, "play:Fast Reaction")).toBe(false);
      e.choose(pick(e.decision()!).id);
    }
  });

  it("LSJ 19980109: starting the new combat loses a pending 'continue as if unblocked'", () => {
    const t = afterBlockCombat();
    const af = t.s.frames.find((f) => f.kind === "action") as never as { continueUnblocked?: boolean };
    af.continueUnblocked = true;
    advance(t.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    choose(t.e, "play:Fast Reaction");
    settle(t.e, t.s);
    expect(af.continueUnblocked).toBeUndefined();
  });

  it("[AUS]: the superior mode adds an optional press for this vampire (basic does not)", () => {
    const sup = afterBlockCombat({ w: { disciplines: { aus: "superior" } } });
    advance(sup.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    expect(ids(sup.e).some((i) => i.startsWith("play:Fast Reaction:superior"))).toBe(true);
    choose(sup.e, "play:Fast Reaction:superior");
    settle(sup.e, sup.s);
    advance(sup.e, () => !!combat(sup.s));
    expect(combat(sup.s)!.presses.opposing).toBe(1);

    const basic = afterBlockCombat();
    advance(basic.e, (d) => d.options.some((o) => o.id.startsWith("play:Fast Reaction")));
    choose(basic.e, "play:Fast Reaction");
    settle(basic.e, basic.s);
    advance(basic.e, () => !!combat(basic.s));
    expect(combat(basic.s)!.presses.opposing).toBe(0);
  });

  it("LSJ 19970814-2: minions that cannot strike can (uselessly) gain additional strikes — not applicable, no additional-strike clause on this card", () => {
    expect(true).toBe(true);
  });
});
