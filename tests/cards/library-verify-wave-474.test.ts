/**
 * Wave 474 — 3.688 Fade from View, 3.692 Faithful Servant, 3.693 Fake Out.
 *
 * Card text (official): Fade from View "[obf] Press. [OBF] Strike: dodge."
 * (1 blood); Faithful Servant "Mortal with 1 life. If the vampire with this
 * retainer is in torpor, he or she gains 1 blood at the beginning of his or
 * her minion phase." (2 blood); Fake Out "Do not replace until after combat.
 * Maneuver." (no cost). None has a ruling in the snapshot — the cost, the
 * discipline gate and the amounts are what these tests pin.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function combatWith(
  card: string,
  disciplines: Record<string, "basic" | "superior">,
): { state: GameState; engine: VtesEngine; v1: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 4, capacity: 4, disciplines });
  state.seats[1]!.minions.find((x) => x.id === "M")!.blood = 4;
  state.seats[0]!.hand.push({ id: "w474", name: card });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine, v1 };
}

/** Pass/strike until `prefix` is offered; return the id or null. */
function reach(engine: VtesEngine, prefix: string, limit = 16): string | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    const hit = dp.options.find((o) => o.id.startsWith(prefix));
    if (hit) return hit.id;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id.startsWith("strike:"));
    if (!pick) return null;
    engine.choose(pick.id);
  }
  return null;
}

describe("Fade from View (100688)", () => {
  it("[obf] press costs 1 blood to play", () => {
    const { engine, v1 } = combatWith("Fade from View", { obf: "basic" });
    const id = reach(engine, "play:Fade from View:basic");
    expect(id).not.toBeNull();
    const before = v1.blood;
    runTrace(engine, [["Alice", id!]]);
    expect(before - v1.blood).toBe(1);
  });

  it("[OBF] dodge costs 1 blood too, and needs the superior level", () => {
    const { engine, v1 } = combatWith("Fade from View", { obf: "superior" });
    const id = reach(engine, "play:Fade from View:superior");
    expect(id).not.toBeNull();
    const before = v1.blood;
    runTrace(engine, [["Alice", id!]]);
    expect(before - v1.blood).toBe(1);
  });

  it("NEGATIVE: no obfuscate, no mode at all; basic obfuscate, no dodge", () => {
    const none = combatWith("Fade from View", {});
    expect(reach(none.engine, "play:Fade from View")).toBeNull();
    const basic = combatWith("Fade from View", { obf: "basic" });
    expect(reach(basic.engine, "play:Fade from View:superior")).toBeNull();
    // control: the same fixture does offer the basic mode
    const control = combatWith("Fade from View", { obf: "basic" });
    expect(reach(control.engine, "play:Fade from View:basic")).not.toBeNull();
  });
});

describe("Fake Out (100693)", () => {
  it("is a free maneuver: offered with no discipline, in the range step, at no blood", () => {
    const { engine, v1 } = combatWith("Fake Out", {});
    const id = reach(engine, "play:Fake Out");
    expect(id).not.toBeNull();
    expect(engine.decision()!.window).toBe("combat.range");
    const before = v1.blood;
    runTrace(engine, [["Alice", id!]]);
    expect(v1.blood).toBe(before);
  });

  it("NEGATIVE: a maneuver is not a press — it is not offered in the press step", () => {
    const { engine } = combatWith("Fake Out", {});
    // Walk past the range step; once the press step is reached Fake Out is gone.
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp || dp.window === "combat.press") break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id.startsWith("strike:"));
      if (!pick) break;
      engine.choose(pick.id);
    }
    const dp = engine.decision();
    if (dp?.window === "combat.press") {
      expect(dp.options.some((o) => o.id.startsWith("play:Fake Out"))).toBe(false);
    }
  });
});

describe("Faithful Servant (100692)", () => {
  it("is a mortal retainer with 1 life that costs 2 blood", () => {
    const h = testRegistry["Faithful Servant"]!;
    expect(h.permanentTags).toContain("mortal");
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 4, capacity: 5 });
    state.seats[0]!.hand.push({ id: "w474fs", name: "Faithful Servant" });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    const engine = new VtesEngine(state, testRegistry);
    const o = engine.decision()?.options.find((x) => x.id.startsWith("play:Faithful Servant"));
    expect(o).toBeDefined();
    const before = v1.blood;
    runTrace(engine, [["Alice", o!.id]]);
    for (let i = 0; i < 20 && v1.attached.length === 0; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(before - v1.blood).toBe(2);
    const fs = v1.attached.find((a) => a.card.name === "Faithful Servant");
    expect(fs?.life).toBe(1);
  });

  it("NEGATIVE: not playable by a vampire who cannot pay 2 blood", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 1, capacity: 5 });
    state.seats[0]!.hand.push({ id: "w474fs", name: "Faithful Servant" });
    const engine = new VtesEngine(state, testRegistry);
    expect(
      engine.decision()?.options.some((x) => x.id.startsWith("play:Faithful Servant")),
    ).toBe(false);
  });
});
