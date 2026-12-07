/**
 * Wave 193 — Abyssal Hunter 3.14.
 *
 * "Abyssal Hunter can inflict 1 damage on any minion as a Ⓓ action. During
 * your unlock phase, Abyssal Hunter inflicts 1 damage on a ready vampire you
 * control. Burn Abyssal Hunter if any ranged aggravated damage is inflicted
 * on it (even if prevented)."
 * PIB 20110818: burns on ranged aggravated damage at close range (see
 *   abyssal-hunter.test.ts, "burns from ranged aggravated damage…").
 * ANK 20220507: an ally burned by the action counts as a directed action
 *   burning an ally (credited to the acting minion).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function addHunter(state: GameState, controller: "Alice" | "Bob"): MinionState {
  const stats = testRegistry["Abyssal Hunter"]!.allyEntry!(null);
  const m = makeAlly("hunter", controller, stats.life, {
    name: "Abyssal Hunter", strength: stats.strength, bleedAmount: stats.bleed,
  });
  m.attached.push({ card: { id: "hunter", name: "Abyssal Hunter" }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === controller)!.minions.push(m);
  return m;
}
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

describe("Abyssal Hunter — Ⓓ action: any minion", () => {
  it("offers a minion of its own controller", () => {
    const state = threeSeatGame();
    addHunter(state, "Alice");
    expect(ids(new VtesEngine(state, testRegistry))).toContain("act:Abyssal Hunter:hunter:V1");
  });
  it("offers a minion in torpor", () => {
    const state = threeSeatGame();
    addHunter(state, "Alice");
    Object.assign(state.seats[1]!.minions[0]!, { inTorpor: true, locked: true });
    expect(ids(new VtesEngine(state, testRegistry))).toContain("act:Abyssal Hunter:hunter:M");
  });
});

describe("Abyssal Hunter — ANK 20220507: ally burned by the action", () => {
  it("ANK 20220507: a 1-life ally burned by the action is credited to the Hunter as a directed burn; a 3-life ally survives", () => {
    for (const [life, burned] of [[1, true], [3, false]] as const) {
      const state = threeSeatGame();
      addHunter(state, "Alice");
      state.seats[1]!.minions.push(makeAlly("foe", "Bob", life));
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("act:Abyssal Hunter:hunter:foe");
      let credited = false;
      // The burn and the action's end share one step: observe the credit as it is recorded.
      const inner = engine as unknown as { creditBurn(v: MinionState): void };
      const original = inner.creditBurn.bind(engine);
      inner.creditBurn = (v) => {
        original(v);
        const af = state.frames.find((f) => f.kind === "action");
        if (af?.kind === "action" && (af.burns ?? []).some((b) => b.burner === "hunter" && b.victim === v.id)) credited = true;
      };
      for (let i = 0; i < 40 && engine.decision(); i++) {
        if (!state.frames.some((f) => f.kind === "action")) break;
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      expect(state.seats[1]!.minions.some((m) => m.id === "foe")).toBe(!burned);
      expect(credited).toBe(burned);
    }
  });
});

describe("Abyssal Hunter — unlock damage is for the controller's unlock phase only", () => {
  it("does NOT damage a rival's ready vampire during that rival's unlock", () => {
    const state = threeSeatGame();
    addHunter(state, "Bob");
    const alice = state.seats[0]!.minions[0]!;
    alice.blood = 2;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    expect(alice.blood).toBe(2);
  });
});
