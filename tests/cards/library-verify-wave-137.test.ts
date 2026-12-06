/** Equipment verify: Blood Tears of Kephran's prevent path, Amulet of Temporal
 *  Perception's once-each-turn latch. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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

describe("Blood Tears of Kephran (100212) — burn to prevent 2 damage", () => {
  const PREVENT = "ability:Blood Tears of Kephran:btk:burnprevent";
  function setup() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    equip(state, "M", "btk", "Blood Tears of Kephran");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  const damage = (state: GameState, minion: string, amount: number) => {
    const cf = combat(state)!;
    cf.pendingDamage.unshift({ minion, amount, source: "V1", aggravated: false } as never);
    cf.step = "damageResolution";
  };

  it("prevents 2 of 3 damage and the card burns itself", () => {
    const { state, engine } = setup();
    damage(state, "M", 3);
    expect(walkTo(engine, PREVENT)).toBe(true);
    runTrace(engine, [["Bob", PREVENT]]);
    expect(combat(state)!.pendingDamage[0]!.amount).toBe(1);
    expect(find(state, "M").attached.some((a) => a.card.id === "btk")).toBe(false);
  });

  it("with fewer points pending (1) it prevents all of them [RTR 20041202] — and still burns", () => {
    const { state, engine } = setup();
    damage(state, "M", 1);
    expect(walkTo(engine, PREVENT)).toBe(true);
    runTrace(engine, [["Bob", PREVENT]]);
    expect(combat(state)!.pendingDamage.length).toBe(0);
    expect(find(state, "M").attached.some((a) => a.card.id === "btk")).toBe(false);
  });

  it("NEGATIVE SPACE: not offered for damage pending on ANOTHER minion", () => {
    const { state, engine } = setup();
    damage(state, "V1", 2);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(PREVENT);
      pass(engine);
    }
  });

  it("optional: declining leaves the card in play", () => {
    const { state, engine } = setup();
    damage(state, "M", 2);
    expect(walkTo(engine, PREVENT)).toBe(true);
    pass(engine);
    expect(find(state, "M").attached.some((a) => a.card.id === "btk")).toBe(true);
  });
});

describe("Amulet of Temporal Perception (100048) — once each turn", () => {
  it("the same copy is not offered again in the same turn", () => {
    const state = threeSeatGame();
    const actor = state.seats[0]!.minions[0]!;
    Object.assign(actor, { disciplines: {}, blood: 8 });
    equip(state, actor.id, "am1", "Amulet of Temporal Perception");
    state.seats[0]!.hand.push({ id: "ctf", name: "Cheat the Fates" }, { id: "h2", name: "Summon History" });
    const engine = new VtesEngine(state, testRegistry);
    const mine = () => ids(engine).filter((i) => i.startsWith("ability:Amulet of Temporal Perception:am1"));
    expect(mine().length).toBeGreaterThan(0); // control: offered before use
    engine.choose(mine()[0]!);
    for (let i = 0; i < 50 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(engine);
    actor.locked = false; // free to act again
    expect(actor.attached.find((a) => a.card.id === "am1")!.usedThisTurn).toBe(true);
    expect(mine()).toEqual([]);
  });
});
