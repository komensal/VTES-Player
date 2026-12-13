/**
 * Verify wave 221 — masters: Bureaucratic Overload (burn referendum),
 * Alvusia (G00117 rulings ANK 20231124 / LSJ 19970718), Capitalist
 * (ANK 20190113).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id)!;
}
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

const BO_ENTRY = {
  card: { id: "bo", name: "Bureaucratic Overload" },
  locked: false,
  usedThisPhase: false,
  statics: testRegistry["Bureaucratic Overload"]?.permanentStatics ?? {},
  tags: testRegistry["Bureaucratic Overload"]?.permanentTags ?? [],
};

describe("Bureaucratic Overload (100269) — the burning referendum", () => {
  it("any vampire may call a referendum to burn it (+1 stealth political action)", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({ ...BO_ENTRY });
    Object.assign(find(state, "W"), { sect: "camarilla", title: "prince", titleCity: "Dallas" });
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") {
      tf.phase = "minion";
      tf.seat = "Bob";
    }
    const engine = new VtesEngine(state, testRegistry);
    const act = ids(engine).find((i) => i.startsWith("act:Bureaucratic Overload"));
    expect(act).toBeDefined();
    runTrace(engine, [["Bob", act!]]);
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && currentStealth(state, af.actionId)).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 40 && !state.frames.some((f) => f.kind === "referendum"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.frames.some((f) => f.kind === "referendum")).toBe(true);
  });

  it("NEGATIVE SPACE: an ally cannot call it, and the card is not burned by merely offering", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({ ...BO_ENTRY });
    state.seats[1]!.minions = [makeAlly("A1", "Bob", 2)];
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") {
      tf.phase = "minion";
      tf.seat = "Bob";
    }
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("act:Bureaucratic Overload"))).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "bo")).toBe(true);
  });
});

describe("Alvusia (100041) — group G00117 rulings", () => {
  function setup() {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { clan: "Tremere", blood: 3 });
    // "+1 bleed" is the Gargoyle's own, so the Gargoyle is the one acting.
    Object.assign(state.seats[0]!.minions[0]!, { clan: "Gargoyle" });
    state.seats[0]!.permanents.push({
      card: { id: "alv", name: "Alvusia" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Alvusia"],
      counters: 2,
    });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("ANK 20231124: the bleed boost is offered during a bleed action, before Action Resolution", () => {
    const { engine } = setup();
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Alvusia:alv:bleed:"))).toBe(true);
  });

  it("printed \"give a slave Gargoyle you control +1 bleed\": an idle Gargoyle does not raise another minion's bleed", () => {
    const { state, engine } = setup();
    state.seats[0]!.minions.push(makeMinion("T", "Alice", { clan: "Tremere" }));
    runTrace(engine, [["Alice", "bleed:T"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Alvusia:alv:bleed:"))).toBe(false);
    // Alvusia itself is live here: the strength half names any Gargoyle.
    expect(ids(engine)).toContain("ability:Alvusia:alv:strength:V1");
  });

  const step = (state: GameState) => {
    const af = state.frames.find((f) => f.kind === "action");
    return af?.kind === "action" ? af.step : undefined;
  };
  const bleedBoost = (engine: VtesEngine) => ids(engine).some((i) => i.startsWith("ability:Alvusia:alv:bleed:"));

  it("ANK 20231124: offered at announcement and in state C before Action Resolution", () => {
    const announced = setup();
    runTrace(announced.engine, [["Alice", "bleed:V1"]]);
    expect(step(announced.state)).toBe("announce");
    expect(bleedBoost(announced.engine)).toBe(true);

    const resolving = setup();
    runTrace(resolving.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(step(resolving.state)).toBe("C");
    expect(bleedBoost(resolving.engine)).toBe(true);
  });

  it("ANK 20231124: offered while a block attempt is pending, but not once it has succeeded", () => {
    const { state, engine } = setup();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(step(state)).toBe("B");
    expect(bleedBoost(engine)).toBe(true);
    for (let i = 0; i < 20 && step(state) !== "blocked"; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(step(state)).toBe("blocked");
    expect(bleedBoost(engine)).toBe(false);
    expect(ids(engine).some((i) => i.startsWith("ability:Alvusia:alv:strength:"))).toBe(true);
  });

  it("LSJ 19970718: not offered once the action has resolved", () => {
    const { state, engine } = setup();
    find(state, "V1").disciplines = { for: "basic" };
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.window).toBe("action.afterResolution");
    expect(dp.options.some((o) => o.id.startsWith("ability:Alvusia"))).toBe(false);
  });

  it("ANK 20231124: no bleed boost during a non-bleed action (hunt)", () => {
    const { engine } = setup();
    runTrace(engine, [["Alice", "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Alvusia:alv:bleed:"))).toBe(false);
  });
});

describe("Capitalist (100292) — ANK 20190113", () => {
  it("ANK 20190113: the blood is gained BEFORE the 'after resolution' window opens", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", blood: 3, disciplines: { for: "basic" } });
    v1.attached.push({
      card: { id: "c1", name: "Capitalist" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["archetype", "Capitalist"],
    });
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.window).toBe("action.afterResolution");
    expect(v1.blood).toBe(4); // gained before the window
    expect(dp.options.some((o) => o.id.startsWith("play:Freak Drive"))).toBe(true);
  });

  it("ANK 20190113 (negative): a non-Sabbat bearer is not offered Capitalist", () => {
    const state = threeSeatGame();
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    find(state, "V1").sect = "camarilla";
    state.seats[0]!.hand.push({ id: "cap", name: "Capitalist" });
    state.seats[0]!.minions.push(makeMinion("S", "Alice", { sect: "sabbat" }));
    const engine = new VtesEngine(state, testRegistry);
    const plays = ids(engine).filter((i) => i.startsWith("play:Capitalist"));
    expect(plays.some((i) => i.includes(":S:"))).toBe(true);
    expect(plays.some((i) => i.includes(":V1:"))).toBe(false);
  });
});
