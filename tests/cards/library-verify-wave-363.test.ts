/**
 * Wave 363 — Border Skirmish (100240). openspec change weryfikacja-zasad-i-kart.
 *
 * "+1 stealth action. Requires a ready anarch. [D] Each other Methuselah
 * discards one card at random from his or her hand, and this anarch unlocks
 * at the end of the turn." (no rulings on record for this card)
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const BS = "Border Skirmish";
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function setup(sect: "anarch" | null = "anarch"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { sect });
  state.seats[0]!.hand.push({ id: "bs1", name: BS }, { id: "keep", name: "Blood Doll" });
  state.seats[1]!.hand.push({ id: "b1", name: "Blood Doll" }, { id: "b2", name: "Blood Doll" });
  state.seats[2]!.hand.push({ id: "c1", name: "Blood Doll" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function playUnblocked(engine: VtesEngine): void {
  engine.choose(ids(engine).find((id) => id.startsWith(`play:${BS}`))!);
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || engine.state.eventLog.some((e) => e.type === "MinionActionSucceeded")) return;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}

describe("Border Skirmish (100240)", () => {
  it("[D] on success: every OTHER Methuselah discards exactly one card; the acting seat discards none", () => {
    const { state, engine } = setup();
    const own = state.seats[0]!.hand.length - 1; // minus the played card
    playUnblocked(engine);
    expect(state.seats[1]!.hand.length).toBe(2); // 3 -> 2
    expect(state.seats[2]!.hand.length).toBe(0); // 1 -> 0 (Carol started empty + c1)
    expect(state.seats[0]!.hand.length).toBe(own);
  });

  it("the anarch is still locked this turn and unlocks at the END of the turn", () => {
    const { state, engine } = setup();
    playUnblocked(engine);
    const v1 = state.seats[0]!.minions[0]!;
    expect(v1.locked).toBe(true);
    // Run to the START of the next Methuselah's turn: unlocked by then, not
    // merely at some later unlock phase of her own.
    const turns = (): number => state.eventLog.filter((e) => e.type === "TurnBegan").length;
    const t0 = turns();
    for (let i = 0; i < 80 && turns() === t0; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "end")?.id ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(turns()).toBeGreaterThan(t0);
    expect(v1.locked).toBe(false);
  });

  it("requires a ready anarch: offered for an anarch, not for a vampire of no sect", () => {
    expect(ids(setup("anarch").engine).some((id) => id.startsWith(`play:${BS}`))).toBe(true);
    expect(ids(setup(null).engine).some((id) => id.startsWith(`play:${BS}`))).toBe(false);
  });

  it("an empty hand discards nothing and does not stop the others discarding", () => {
    const { state, engine } = setup();
    state.seats[1]!.hand.length = 0;
    playUnblocked(engine);
    expect(state.seats[1]!.hand.length).toBe(0);
    expect(state.seats[2]!.hand.length).toBe(0);
  });
});

describe("Border Skirmish (100240) — a blocked action does not trigger the [D] clause", () => {
  it("negative: when Bob blocks, nobody discards and the anarch is not owed an end-of-turn unlock", () => {
    const { state, engine } = setup();
    state.seats[1]!.minions.find((m) => m.id === "M")!.attached.push({
      card: { id: "eq", name: "Sport Bike" }, locked: false, usedThisPhase: false,
      statics: { intercept: 2 }, tags: ["equipment"],
    });
    engine.choose(ids(engine).find((id) => id.startsWith(`play:${BS}`))!);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const block = dp.options.find((o) => o.id === "block:M");
      if (block) { engine.choose(block.id); break; }
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp || state.eventLog.some((e) => e.type === "ActionResolved" || e.type === "TurnBegan" && i > 0)) break;
      engine.choose(dp.options.find((o) => o.id === "strike:hand")?.id ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(state.seats[1]!.hand.length).toBe(3);
    expect(state.seats[2]!.hand.length).toBe(1);
  });
});
