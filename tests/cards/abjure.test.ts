import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function addImbued(state: GameState, controller: "Alice" | "Bob" | "Carol", id = "imbued"): MinionState {
  const m = makeAlly(id, controller, 4, { capacity: 4, disciplines: { red: "basic" }, imbued: true });
  m.attached.push({
    card: { id, name: "Test Imbued" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["mortal"],
  });
  state.seats.find((seat) => seat.id === controller)!.minions.push(m);
  return m;
}

function attachAbjure(m: MinionState): void {
  m.attached.push({
    card: { id: "abjure", name: "Abjure" },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry["Abjure"]!.permanentStatics!,
    tags: testRegistry["Abjure"]!.permanentTags!,
  });
}

function driveToCombat(engine: VtesEngine, state: GameState, blocker: string): void {
  for (let i = 0; i < 40 && !state.frames.some((frame) => frame.kind === "combat"); i++) {
    const dp = engine.decision()!;
    const pick = dp.options.find((option) => option.id === `block:${blocker}`) ??
      dp.options.find((option) => option.id === "pass");
    if (!pick) throw new Error(`no path to combat in ${dp.window}`);
    engine.choose(pick.id);
  }
}

describe("Abjure (100007)", () => {
  it("is gained as a Power with +1 stealth and unlocks the Imbued on success", () => {
    const state = threeSeatGame();
    const m = addImbued(state, "Alice");
    state.seats[0]!.hand.push({ id: "abjure", name: "Abjure" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) => option.id === "play:Abjure:basic:imbued:abjure");
    expect(play).toBeDefined();
    engine.choose(play!.id);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action" || frame.kind === "cardPlay"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    expect(m.attached.some((entry) => entry.card.id === "abjure" && entry.tags.includes("power"))).toBe(true);
    expect(m.locked).toBe(false);
    // A second copy of the same Power is not legal on one Imbued.
    state.seats[0]!.hand.push({ id: "abjure2", name: "Abjure" });
    expect(engine.decision()!.options.some((option) => option.id === "play:Abjure:basic:imbued:abjure2")).toBe(false);
  });

  it("ends combat when used by an incapacitated Imbued and moves a conviction [LSJ 20081016]", () => {
    const state = threeSeatGame();
    const bearer = addImbued(state, "Carol");
    bearer.incapacitated = true;
    attachAbjure(bearer);
    state.seats[2]!.hand.push({ id: "conviction", name: "React with Conviction" });
    state.seats[1]!.minions.find((minion) => minion.id === "M")!.attached.push({
      card: { id: "M", name: "Mortal" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["mortal"],
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    driveToCombat(engine, state, "M");
    const abilityId = "ability:Abjure:abjure:end:hand:conviction";
    let found = false;
    for (let i = 0; i < 20 && !found; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id === abilityId)) {
        found = true;
        engine.choose(abilityId);
        break;
      }
      const pick = dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand");
      if (!pick) throw new Error(`no response in ${dp.window}`);
      engine.choose(pick.id);
    }
    expect(found).toBe(true);
    expect(bearer.locked).toBe(true);
    expect(bearer.attached.some((entry) => entry.card.id === "conviction" && entry.tags.includes("conviction"))).toBe(true);
    expect(state.seats[2]!.hand.some((card) => card.id === "conviction")).toBe(false);
    const cf = state.frames.find((frame) => frame.kind === "combat");
    expect(cf?.kind === "combat" && cf.step === "endOfRound").toBe(true);
  });

  it("does not offer the ability in combat between two mortals", () => {
    const state = threeSeatGame();
    const bearer = addImbued(state, "Carol");
    bearer.incapacitated = true;
    attachAbjure(bearer);
    const blocker = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
    blocker.kind = "ally";
    blocker.attached.push({
      card: { id: "M", name: "Mortal" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["mortal"],
    });
    const actor = state.seats[0]!.minions[0]!;
    actor.kind = "ally";
    actor.attached.push({
      card: { id: "V1", name: "Mortal" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["mortal"],
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    driveToCombat(engine, state, "M");
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision()!;
      expect(dp.options.some((option) => option.id.startsWith("ability:Abjure:"))).toBe(false);
      const pick = dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand");
      if (!pick) throw new Error(`no response in ${dp.window}`);
      engine.choose(pick.id);
      if (!state.frames.some((frame) => frame.kind === "combat")) break;
    }
  });
});
