/**
 * Wave 477 — Familial Bond (100699). "Requires a Laibon. Only usable on an
 * action directed at another Laibon you control or on a bleed against you.
 * +1 intercept. If this block fails, the acting minion may choose to make
 * the action fail. If the action succeeds, this Laibon may lock (after
 * resolution) to enter combat with the acting minion."
 * Rulings: ANK 20200329 (cannot be played if intercept is not required),
 * PIB 20121107 (a locked vampire cannot use the lock-to-fight, even by a
 * wake effect), G00157 (ANK 20221205, ANK 20220118, RTR 20180719, LSJ
 * 20041022, ANK 20211015, LSJ 20070219 — failed-action machinery).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const minion = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const FB = "play:Familial Bond:basic:W";
// G00157 (ANK 20221205, ANK 20220118, RTR 20180719, LSJ 20041022, ANK 20211015,
// LSJ 20070219): not applicable — generic failed-action machinery (NRA, "a failed
// action was not blocked", after-resolution cards after the fight), owned by
// the engine's `failAction` path and covered by the Ensconced / Consecration
// Rites tests; Familial Bond adds no clause of its own to them.

/** Alice's V1 bleeds Bob. W (Bob) is a Laibon holding Familial Bond. */
function bleedGame(opts: { wSect?: string | null; stealth?: number } = {}) {
  const state = threeSeatGame();
  const v1 = minion(state, "V1");
  Object.assign(v1, { disciplines: { dom: "basic", obf: "basic" }, blood: 5 });
  if ((opts.stealth ?? 2) > 0) {
    v1.attached.push({ card: { id: "cloak", name: "Double Deuce" }, locked: false, usedThisPhase: false, statics: { stealth: opts.stealth ?? 2 }, tags: [] } as never);
  }
    Object.assign(minion(state, "W"), { sect: opts.wSect === undefined ? "laibon" : opts.wSect, blood: 4 });
  state.seats[1]!.hand.push({ id: "fb1", name: "Familial Bond" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Alice bleeds, Bob blocks with W; Alice passes: Bob decides in the attempt window. */
function toBlock(engine: VtesEngine) {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:W"],
    ["Alice", "pass"],
  ]);
  if (engine.decision()!.seat !== "Bob") throw new Error("expected Bob to decide");
}
function drain(engine: VtesEngine, steps = 40) {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp) return;
    const p = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end");
    if (!p) return;
    engine.choose(p.id);
  }
}

describe("Familial Bond — gate", () => {
  it("offered to a Laibon blocker on a bleed against you when intercept is needed (positive control)", () => {
    const { engine } = bleedGame();
    toBlock(engine);
    expect(ids(engine).some((o) => o.startsWith(FB))).toBe(true);
  });
  it("Requires a Laibon: not offered to a non-Laibon blocker", () => {
    const { engine } = bleedGame({ wSect: "camarilla" });
    toBlock(engine);
    expect(ids(engine).some((o) => o.startsWith("play:Familial Bond:"))).toBe(false);
  });
  it("ANK 20200329: not offered when intercept is not required (stealth already met)", () => {
    const { engine } = bleedGame({ stealth: 0 });
    toBlock(engine);
    expect(ids(engine).some((o) => o.startsWith("play:Familial Bond:"))).toBe(false);
  });
});

describe("Familial Bond — directed at another Laibon you control, or a bleed against you", () => {
  /** The bleed is re-labelled (the frame is the real one) so the gate sees the given shape. */
  function reshaped(shape: { kind: string; directed: boolean; targetMinion?: string; target?: string }, mKind: string | null = "laibon", nSect: string | null = "laibon") {
    const { state, engine } = bleedGame();
    Object.assign(minion(state, "M"), { sect: mKind });
    Object.assign(minion(state, "N"), { sect: nSect });
    toBlock(engine);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    Object.assign(af, { actionKind: shape.kind, directed: shape.directed, targetMinion: shape.targetMinion, target: shape.target });
    return { engine };
  }
  const offered = (e: VtesEngine) => ids(e).some((o) => o.startsWith("play:Familial Bond:"));
  it("offered on an action directed at ANOTHER Laibon I control (positive control)", () => {
    expect(offered(reshaped({ kind: "other", directed: true, targetMinion: "M", target: "Bob" }).engine)).toBe(true);
  });
  it("not offered when the directed minion is not a Laibon", () => {
    expect(offered(reshaped({ kind: "other", directed: true, targetMinion: "M", target: "Bob" }, "camarilla").engine)).toBe(false);
  });
  it("not offered when the directed Laibon is the blocker itself (\"another\")", () => {
    expect(offered(reshaped({ kind: "other", directed: true, targetMinion: "W", target: "Bob" }).engine)).toBe(false);
  });
  it("not offered when the directed Laibon is controlled by another Methuselah", () => {
    expect(offered(reshaped({ kind: "other", directed: true, targetMinion: "N", target: "Carol" }).engine)).toBe(false);
  });
  it("not offered on an undirected non-bleed action", () => {
    expect(offered(reshaped({ kind: "other", directed: false }).engine)).toBe(false);
  });
  it("not offered on a bleed against another Methuselah", () => {
    expect(offered(reshaped({ kind: "bleed", directed: true, target: "Carol" }).engine)).toBe(false);
  });
  it("offered on a bleed against me (positive control for the previous negative)", () => {
    expect(offered(reshaped({ kind: "bleed", directed: true, target: "Bob" }).engine)).toBe(true);
  });
});

describe("Familial Bond — failed block lets the acting minion fail the action", () => {
  it("the block fails (stealth 2 vs intercept 1): the acting minion's controller may make the action fail", () => {
    const { state, engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.map((o) => o.id).some((o) => o.includes("familialBondFail"))).toBe(true);
    const bobPool = state.seats[1]!.pool;
    engine.choose(dp.options.find((o) => o.id.includes("familialBondFail"))!.id);
    drain(engine);
    expect(state.seats[1]!.pool).toBe(bobPool);
  });
  it("declining (pass) lets the action carry on and the bleed succeeds", () => {
    const { state, engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    const bobPool = state.seats[1]!.pool;
    expect(engine.decision()!.seat).toBe("Alice");
    engine.choose("pass");
    drain(engine);
    expect(state.seats[1]!.pool).toBeLessThan(bobPool);
  });
  it("negative control: if the block succeeds (stealth 1 vs intercept 1), no failure question is asked", () => {
    const { engine } = bleedGame({ stealth: 1 });
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    expect(ids(engine).some((o) => o.includes("familialBondFail"))).toBe(false);
  });
});

describe("Familial Bond — after a successful action the Laibon may lock to fight", () => {
  it("offers lock-to-fight to the Laibon's controller; accepting locks W and starts combat with V1", () => {
    const { state, engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    engine.choose("pass");
    let fight = "";
    for (let i = 0; i < 30 && !fight; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const o = dp.options.find((x) => x.id.includes("familialBondFight"));
      if (o) { fight = o.id; expect(dp.seat).toBe("Bob"); break; }
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(fight).not.toBe("");
    engine.choose(fight);
    expect(minion(state, "W").locked).toBe(true);
    let combat = false;
    for (let i = 0; i < 20; i++) {
      if (state.frames.some((f) => f.kind === "combat" || f.kind === "preCombat")) combat = true;
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(combat).toBe(true);
  });
  it("declining the fight leaves W unlocked and starts no combat", () => {
    const { state, engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    engine.choose("pass");
    let asked = false;
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((x) => x.id.includes("familialBondFight"))) { asked = true; engine.choose("pass"); break; }
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(asked).toBe(true);
    expect(minion(state, "W").locked).toBe(false);
    for (let i = 0; i < 6; i++) {
      expect(state.frames.some((f) => f.kind === "combat" || f.kind === "preCombat")).toBe(false);
      const dp = engine.decision();
      if (!dp || dp.seat === "Bob" && dp.window.startsWith("turn")) break;
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!).id);
    }
  });
  it("PIB 20121107: a LOCKED Laibon cannot lock to fight (W locked at resolution)", () => {
    const { state, engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    minion(state, "W").locked = true;
    engine.choose("pass");
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((x) => x.id.includes("familialBondFight"))).toBe(false);
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
  });
  it("if the acting minion's controller makes the action fail, there is no lock-to-fight", () => {
    const { engine } = bleedGame();
    toBlock(engine);
    runTrace(engine, [["Bob", FB]]);
    drain(engine, 6);
    engine.choose(engine.decision()!.options.find((o) => o.id.includes("familialBondFail"))!.id);
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((x) => x.id.includes("familialBondFight"))).toBe(false);
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
  });
});
