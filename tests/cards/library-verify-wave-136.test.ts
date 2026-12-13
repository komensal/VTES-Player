/** Kevlar Vest (101040): the gun pool is spread over separate strikes
 *  [LSJ 20081210], prevents min(points, damage) [RTR 20041202], unused
 *  points carry over [ANK 20200318], and the 1-point branch is spent whole. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const VEST = "ability:Kevlar Vest:kv:vest";
function find(s: GameState, id: string): MinionState {
  return s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
}
function equip(s: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push(p);
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function pass(e: VtesEngine): void {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
}
function walkTo(e: VtesEngine, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    pass(e);
  }
  return false;
}
function setup(gun: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  equip(state, "M", "kv", "Kevlar Vest");
  if (gun) equip(state, "V1", "gun", ".44 Magnum");
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
/** Put one pending damage of `amount` on M, as if from a gun or not, and open the window. */
function pendingDamage(state: GameState, amount: number, fromGun: boolean) {
  const cf = combat(state)!;
  cf.pendingDamage.unshift({ minion: "M", amount, source: "V1", aggravated: false, ...(fromGun ? { fromGun: true } : {}) } as never);
  cf.step = "damageResolution";
}

describe("Kevlar Vest — the gun pool", () => {
  it("LSJ 20081210: prevents two separated 1-damage gun strikes, then is spent", () => {
    const { state, engine } = setup(true);
    const cf = combat(state)!;
    pendingDamage(state, 1, true);
    expect(walkTo(engine, VEST)).toBe(true);
    runTrace(engine, [["Bob", VEST]]);
    expect(cf.gunPreventionLeft?.["kv"]).toBe(1);
    expect(cf.usedThisCombat).not.toContain("kv"); // one point still unspent
    pendingDamage(state, 1, true);
    expect(walkTo(engine, VEST)).toBe(true);
    runTrace(engine, [["Bob", VEST]]);
    expect(cf.usedThisCombat).toContain("kv");
    expect(cf.gunPreventionLeft?.["kv"]).toBeUndefined();
    // a third gun strike is not preventable
    pendingDamage(state, 1, true);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(VEST);
      pass(engine);
    }
  });

  it("RTR 20041202: prevents only min(points, damage) — a 3-damage gun strike keeps 1 damage and spends the vest", () => {
    const { state, engine } = setup(true);
    pendingDamage(state, 3, true);
    expect(walkTo(engine, VEST)).toBe(true);
    runTrace(engine, [["Bob", VEST]]);
    const cf = combat(state)!;
    expect(cf.pendingDamage[0]!.amount).toBe(1);
    expect(cf.usedThisCombat).toContain("kv");
  });

  it("ANK 20200318, LSJ 20001114: the points carry over because it says 'can' — declining the first strike leaves the full pool", () => {
    const { state, engine } = setup(true);
    pendingDamage(state, 1, true);
    expect(walkTo(engine, VEST)).toBe(true);
    pass(engine); // decline
    expect(combat(state)!.usedThisCombat).not.toContain("kv");
    expect(combat(state)!.gunPreventionLeft?.["kv"]).toBeUndefined();
  });

  it("NEGATIVE SPACE: a gun pool already opened is not offered against non-gun damage", () => {
    const { state, engine } = setup(true);
    pendingDamage(state, 1, true);
    expect(walkTo(engine, VEST)).toBe(true);
    runTrace(engine, [["Bob", VEST]]);
    expect(combat(state)!.gunPreventionLeft?.["kv"]).toBe(1);
    pendingDamage(state, 1, false);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(VEST);
      pass(engine);
    }
  });

  it("the 1-point branch: spent whole, nothing is left for a later gun strike", () => {
    const { state, engine } = setup(true);
    pendingDamage(state, 1, false);
    expect(walkTo(engine, VEST)).toBe(true);
    runTrace(engine, [["Bob", VEST]]);
    const cf = combat(state)!;
    expect(cf.usedThisCombat).toContain("kv");
    pendingDamage(state, 1, true);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(VEST);
      pass(engine);
    }
  });
});
