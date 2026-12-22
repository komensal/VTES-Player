import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}
function ids(engine: VtesEngine): string[] {
  return (engine.decision()?.options ?? []).map((o) => o.id);
}

describe("Big Game (100159)", () => {
  function setup(actingRed: boolean, targetRed: boolean) {
    const state = threeSeatGame();
    const actor = find(state, "V1")!;
    actor.blood = 5;
    actor.redList = actingRed;
    const target = find(state, "W")!;
    target.blood = 5;
    target.redList = targetRed;
    state.seats[0]!.hand.push({ id: "bg", name: "Big Game" });
    return new VtesEngine(state, testRegistry);
  }
  it("ANK 20180518: 'that minion' is the target — a Red List target gives the rider", () => {
    const o = ids(setup(false, true));
    expect(o).toContain("play:Big Game:basic:V1:W:maneuver:bg");
    expect(o).toContain("play:Big Game:basic:V1:W:press:bg");
  });
  it("ANK 20180518: 'this minion' is the acting minion — a Red List actor alone gives no rider", () => {
    const o = ids(setup(true, false));
    expect(o).toContain("play:Big Game:basic:V1:W:bg");
    expect(o.some((id) => id.includes(":W:maneuver:") || id.includes(":W:press:"))).toBe(false);
  });
});

describe("Gregory Winter (100855)", () => {
  function game(blood: number) {
    const state = threeSeatGame();
    const stats = testRegistry["Gregory Winter"]?.allyEntry?.(null);
    const self: PermanentInPlay = {
      card: { id: "gw", name: "Gregory Winter" },
      locked: false, usedThisPhase: false,
      statics: stats?.statics ?? {}, tags: stats?.tags ?? [],
    };
    state.seats[0]!.minions.push(makeAlly("gw", "Alice", 4, { name: "Gregory Winter", attached: [self], strength: 2 }));
    Object.assign(find(state, "W")!, { blood });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("RTR 20010711: can use his action on a vampire with no blood", () => {
    const { state, engine } = game(0);
    const opt = ids(engine).find((o) => o.startsWith("act:Gregory Winter:gw") && o.endsWith("blood:W"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(state, "W")!.blood).toBe(0);
    expect(find(state, "gw")!.blood).toBe(4); // nothing to steal
    expect(find(state, "gw")!.locked).toBe(true); // the action was taken
  });
  it("RTR 20010711 control: with blood the same action steals it", () => {
    const { state, engine } = game(3);
    const opt = ids(engine).find((o) => o.startsWith("act:Gregory Winter:gw") && o.endsWith("blood:W"))!;
    runTrace(engine, [["Alice", opt]]);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(state, "W")!.blood).toBe(2);
    expect(find(state, "gw")!.blood).toBe(5);
  });
});
