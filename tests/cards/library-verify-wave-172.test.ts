/**
 * Wave 172 — Conscripted Statue (100412) rebuilt; Blood Brother Ambush
 * (100195) capacity 3. Only usable when an action is blocked.
 *  [vis] the opposing minion takes 1 damage during strike resolution each
 *  round of the resulting combat when the range is close (environmental,
 *  RTR 19970630). [VIS] cancel the combat; ally 2 life / 2 strength enters
 *  combat with the blocker, gets an optional press; burned after combat.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function blocked(card: string, disc?: "basic" | "superior") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { blood: 5, ...(disc ? { disciplines: { vis: disc } } : {}) });
  Object.assign(find(state, "W")!, { blood: 5 });
  state.seats[0]!.hand.push({ id: "wave", name: card });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  return { state, engine };
}
function walkTo(engine: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 8; i++) {
    if (ids(engine).some((x) => x.startsWith(prefix))) return true;
    const dp = engine.decision();
    if (!dp) return false;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return ids(engine).some((x) => x.startsWith(prefix));
}
function resolveIt(engine: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 8 && !done() && engine.decision(); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
}
const optOf = (e: VtesEngine, p: string) => ids(e).find((i) => i.startsWith(p))!;

describe("Conscripted Statue (100412)", () => {
  it("[vis] is offered at block time; the combat continues with a close-range rider", () => {
    const { state, engine } = blocked("Conscripted Statue", "basic");
    expect(walkTo(engine, "play:Conscripted Statue")).toBe(true);
    runTrace(engine, [["Alice", optOf(engine, "play:Conscripted Statue")]]);
    resolveIt(engine, () => (combat(state)?.roundDamage.length ?? 0) > 0);
    const cf = combat(state);
    expect(cf).toBeDefined();
    // The combat is the ordinary one: V1 vs the blocker, no ally made.
    expect([cf!.acting, cf!.opposing]).toEqual(expect.arrayContaining(["V1", "W"]));
    expect(find(state, "wave")).toBeUndefined();
    expect(cf!.roundDamage).toHaveLength(1);
    expect(cf!.roundDamage[0]).toMatchObject({
      amount: 1, targets: "opposing", ranged: false, when: "strikeResolution", from: "acting",
    });
  });
  it("[vis] the foe takes 1 more damage than in the same combat without it", () => {
    const run = (play: boolean) => {
      const { state, engine } = blocked("Conscripted Statue", "basic");
      walkTo(engine, "play:Conscripted Statue");
      if (play) runTrace(engine, [["Alice", optOf(engine, "play:Conscripted Statue")]]);
      for (let i = 0; i < 60 && engine.decision() && combat(state); i++) {
        const dp = engine.decision()!;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("press:end")) ?? dp.options[0]!;
        runTrace(engine, [[dp.seat, pick.id]]);
      }
      return find(state, "W")!.blood;
    };
    expect(run(true)).toBeLessThan(run(false));
  });
  it("NEGATIVE: not offered without Visceratika; superior mode needs [VIS]", () => {
    const a = blocked("Conscripted Statue");
    expect(walkTo(a.engine, "play:Conscripted Statue")).toBe(false);
    const b = blocked("Conscripted Statue", "basic");
    walkTo(b.engine, "play:Conscripted Statue");
    expect(ids(b.engine).filter((i) => i.startsWith("play:Conscripted Statue")).length).toBe(1);
  });
  it("[VIS] cancels the combat; a 2-life 2-strength ally with a press fights the blocker", () => {
    const { state, engine } = blocked("Conscripted Statue", "superior");
    walkTo(engine, "play:Conscripted Statue");
    const sup = ids(engine).filter((i) => i.startsWith("play:Conscripted Statue"));
    expect(sup.length).toBe(2);
    runTrace(engine, [["Alice", sup.find((i) => i.includes("superior"))!]]);
    resolveIt(engine, () => !!find(state, "wave"));
    const ally = find(state, "wave");
    expect(ally?.kind).toBe("ally");
    expect(ally?.blood).toBe(2);
    expect(ally?.strength).toBe(2);
    const cf = combat(state);
    expect(cf && [cf.acting, cf.opposing].sort()).toEqual(["W", "wave"]);
    expect(ally?.attached.some((p) => p.statics.pressPerCombat === 1 && p.statics.burnAtCombatEnd)).toBe(true);
    // No close-range rider in the superior version.
    expect(cf!.roundDamage).toHaveLength(0);
  });
  it("[VIS] the ally is burned when the combat ends", () => {
    const { state, engine } = blocked("Conscripted Statue", "superior");
    walkTo(engine, "play:Conscripted Statue");
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Conscripted Statue") && i.includes("superior"))!]]);
    for (let i = 0; i < 60 && engine.decision() && combat(state); i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("press:end")) ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(combat(state)).toBeUndefined();
    expect(find(state, "wave")).toBeUndefined();
  });
});

describe("Blood Brother Ambush (100195)", () => {
  it("plays as a vampire with capacity 3 and 3 life", () => {
    const state = threeSeatGame();
    const h = testRegistry["Blood Brother Ambush"]!;
    const e = h.allyEntry!("basic");
    expect(e.life).toBe(3);
    expect(e.strength).toBe(2);
    expect(e.playsAsCapacity).toBe(3);
    expect(state).toBeDefined();
  });
});
