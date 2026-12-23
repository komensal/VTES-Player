// Wave 389: ruling-id tests for the section-3 audit leftovers.
// Cheval de Bataille (3.337): PIB 20150105 / LSJ 19980107 (G00022).
// Charge of the Buffalo (3.330): ANK 20210124 / LSJ 20070411 / LSJ 20090514 (G00078).
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const pass3 = (): [string, string][] => [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function chevalGame(autoPass = false) {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, { title: "prince", sect: "sabbat", blood: 4, capacity: 8 });
  state.seats[0]!.hand.push({ id: "kr", name: "Kine Resources Contested" }, { id: "cb", name: "Cheval de Bataille" });
  const engine = new VtesEngine(state, testRegistry);
  const call = engine.decision()!.options.map((o) => o.id).find((id) => id.startsWith("play:Kine Resources Contested"))!;
  runTrace(engine, [["Alice", call], ...pass3(), ...pass3(), ...pass3(), ...pass3()]);
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision()!;
    if (dp.window === "referendum.terms") {
      if (autoPass) {
        const rf = state.frames.find((f) => f.kind === "referendum");
        if (rf?.kind !== "referendum") throw new Error("no referendum");
        rf.autoPass = true;
      }
      engine.choose(dp.options[0]!.id);
      continue;
    }
    if (dp.window === "referendum.polling") break;
    engine.choose(dp.options.find((o) => o.kind !== "pass")?.id ?? "pass");
  }
  return { state, engine };
}
const offered = (e: VtesEngine) =>
  (e.decision()?.options ?? []).some((o) => o.id.startsWith("play:Cheval de Bataille"));

describe("Cheval de Bataille (100337) rulings", () => {
  it("positive control: offered in a normal poll to a titled Sabbat vampire", () => {
    const { engine } = chevalGame();
    expect(engine.decision()!.window).toBe("referendum.polling");
    expect(offered(engine)).toBe(true);
  });
  it("RTR 19951110: once played, the referendum taxes each against-voter exactly 1 blood at the tally", () => {
    const { state, engine } = chevalGame();
    const rf = () => {
      const f = state.frames.find((x) => x.kind === "referendum");
      if (f?.kind !== "referendum") throw new Error("no referendum");
      return f;
    };
    expect(rf().againstBloodTaxAtTally ?? 0).toBe(0);
    const play = engine.decision()!.options.map((o) => o.id).find((id) => id.startsWith("play:Cheval de Bataille"))!;
    engine.choose(play);
    for (let i = 0; i < 8 && rf().againstBloodTaxAtTally === undefined; i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(rf().againstBloodTaxAtTally).toBe(1);
  });
  it("PIB 20150105: withheld in an automatically passing referendum", () => {
    const { state } = chevalGame();
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no referendum");
    rf.autoPass = true;
    expect(offered(new VtesEngine(JSON.parse(JSON.stringify(state)) as GameState, testRegistry))).toBe(false);
  });
  it("LSJ 19980107: withheld once polling has ended", () => {
    const { state } = chevalGame();
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no referendum");
    rf.pollingEnded = true;
    expect(offered(new VtesEngine(JSON.parse(JSON.stringify(state)) as GameState, testRegistry))).toBe(false);
  });
});

describe("Charge of the Buffalo (100330) rulings", () => {
  function game() {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blood: 3, strength: 1, disciplines: { for: "basic" } });
    Object.assign(state.seats[1]!.minions[0]!, { locked: true });
    state.seats[0]!.hand = [{ id: "cb", name: "Charge of the Buffalo" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const hasCombat = (s: GameState) => s.frames.some((f) => f.kind === "combat");

  it("ANK 20210124 / LSJ 20070411 / LSJ 20090514: [for] fizzles if the target unlocks before resolution", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", "play:Charge of the Buffalo:basic:V1:for:W:cb"], ...pass3(), ...pass3()]);
    state.seats[1]!.minions[0]!.locked = false;
    runTrace(engine, [...pass3(), ...pass3()]);
    expect(hasCombat(state)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
  });
  it("control: still locked at resolution → combat", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", "play:Charge of the Buffalo:basic:V1:for:W:cb"], ...pass3(), ...pass3(), ...pass3(), ...pass3()]);
    expect(hasCombat(state)).toBe(true);
  });
});
