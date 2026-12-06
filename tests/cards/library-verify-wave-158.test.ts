/**
 * Verify wave 158 — Blood Fury / Blood Rage / Blood Sweat / Blood to Water
 * (tasks 3.201, 3.208, 3.211, 3.214): the gaps the audit found.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function combatGame(aliceCards: string[], bobCards: string[] = []): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { tha: "superior", qui: "superior" }, blood: 5, strength: 2 });
  Object.assign(find(state, "M"), { disciplines: { for: "superior", tha: "superior" }, blood: 5, strength: 0 });
  aliceCards.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
  bobCards.forEach((n, i) => state.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  return state;
}
function intoStrikes(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}
function combat(state: GameState) {
  const f = state.frames.find((x) => x.kind === "combat");
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
}
function offered(engine: VtesEngine, prefix: string): boolean {
  const dp = engine.decision();
  return !!dp?.options.some((o) => o.id.startsWith(prefix));
}
function playStrike(engine: VtesEngine, id: string): void {
  runTrace(engine, [["Alice", id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
}
function damageTo(state: GameState, minion: string): number[] {
  return state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === minion).map((e) => (e as { amount: number }).amount);
}

describe("Blood Fury / Blood Rage — close range only, damage and weapon nullify", () => {
  for (const name of ["Blood Fury", "Blood Rage"]) {
    it(`${name} is offered at close range and NOT at long range`, () => {
      const close = combatGame([name]);
      const e1 = new VtesEngine(close, testRegistry);
      intoStrikes(e1);
      expect(offered(e1, `play:${name}:`)).toBe(true);
      const long = combatGame([name]);
      const e2 = new VtesEngine(long, testRegistry);
      intoStrikes(e2);
      combat(long).range = "long";
      expect(e2.decision()?.window).toBe("combat.chooseStrike");
      expect(offered(e2, `play:${name}:`)).toBe(false);
    });
  }

  it("Blood Rage: basic +0, superior +1 hand strike damage", () => {
    for (const [mode, expected] of [["basic", 2], ["superior", 3]] as const) {
      const state = combatGame(["Blood Rage"]);
      find(state, "V1").disciplines = { tha: mode };
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, `play:Blood Rage:${mode}:V1:a0`);
      runTrace(engine, [["Bob", "strike:hand"]]);
      for (let i = 0; i < 12 && damageTo(state, "M").length === 0; i++) {
        const dp = engine.decision();
        if (!dp) break;
        engine.choose(dp.options.find((o) => o.id === "pass")!.id);
      }
      expect(damageTo(state, "M")).toEqual([expected]);
    }
  });

  it("Blood Rage: Fortitude prevention not offered; non-Fortitude still is", () => {
    for (const [card, shown] of [["Soak", false], ["Rego Motum", true]] as const) {
      const state = combatGame(["Blood Rage"], [card]);
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, "play:Blood Rage:superior:V1:a0");
      runTrace(engine, [["Bob", "strike:hand"]]);
      const dp = engine.decision()!;
      expect(dp.window).toBe("combat.damageResolution");
      expect(dp.options.some((o) => o.id.includes(card))).toBe(shown);
    }
  });

  it("Blood Rage: nullifies a vampire's weapon strike, not an ally's", () => {
    for (const kind of ["vampire", "ally"] as const) {
      const state = combatGame(["Blood Rage"]);
      Object.assign(find(state, "M"), { kind, life: 8 });
      find(state, "M").attached.push(entry("gun1", ".44 Magnum", { tags: ["weapon", "gun"] }));
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, "play:Blood Rage:superior:V1:a0");
      runTrace(engine, [["Bob", "ability:.44 Magnum:gun1:strike"]]);
      expect(damageTo(state, "V1").includes(2)).toBe(kind === "ally");
    }
  });
});

describe("Blood Sweat — unpreventable", () => {
  it("opposing prevention credit is untouched and no DamagePrevented appears", () => {
    const state = combatGame(["Blood Sweat"]);
    const engine = new VtesEngine(state, testRegistry);
    intoStrikes(engine);
    const cf = combat(state);
    cf.range = "long";
    cf.preventCredits.opposing = 3;
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Blood Sweat:superior:V1"))!.id);
    for (let i = 0; i < 40 && damageTo(state, "M").length === 0; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass"))!.id);
    }
    expect(damageTo(state, "M")).toEqual([3]);
    expect(state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "M")).toBe(false);
    expect(cf.preventCredits.opposing).toBe(3);
  });
});

describe("Blood to Water — timing gates", () => {
  function setup(round: number, range: "close" | "long") {
    const state = combatGame(["Blood to Water"]);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    combat(state).round = round;
    combat(state).range = range;
    return { state, engine };
  }
  /** Walk Alice's windows; report whether a Blood to Water play ever shows up. */
  function everOffered(engine: VtesEngine): boolean {
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id.startsWith("play:Blood to Water:"))) return true;
      const c = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass");
      if (!c) return false;
      engine.choose(c.id);
    }
    return false;
  }
  it("not usable in the first round", () => {
    const { engine } = setup(1, "close");
    expect(everOffered(engine)).toBe(false);
  });
  it("not usable at long range", () => {
    const { engine } = setup(2, "long");
    expect(everOffered(engine)).toBe(false);
  });
  it("usable in round 2 at close range (positive control)", () => {
    const { engine } = setup(2, "close");
    expect(everOffered(engine)).toBe(true);
  });
});
