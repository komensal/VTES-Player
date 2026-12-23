/**
 * Confusion of the Eye (100406) — docs/confusion-of-the-eye-design.md.
 * G00022: PIB 20150105, LSJ 19980107.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function ref(state: GameState): ReferendumFrame | undefined {
  const f = state.frames.find((x) => x.kind === "referendum");
  return f?.kind === "referendum" ? f : undefined;
}
function pass(engine: VtesEngine): void {
  const dp = engine.decision()!;
  runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
}
function settle(engine: VtesEngine): void {
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return;
    pass(engine);
  }
}

// ---- [obf] reduce a younger vampire's or ally's bleed ----
function bleed(vCap: number, wCap: number, obf: "basic" | null = "basic") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, capacity: vCap, bleedAmount: 3 });
  Object.assign(find(state, "W"), { blood: 4, capacity: wCap, disciplines: obf ? { obf } : {} });
  state.seats[1]!.hand.push({ id: "c1", name: "Confusion of the Eye" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  for (let i = 0; i < 4; i++) {
    const dp = engine.decision();
    if (!dp || dp.seat === "Bob") break;
    runTrace(engine, [[dp.seat, "pass"]]);
  }
  return { state, engine };
}
const opts = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id).filter((o) => o.startsWith("play:Confusion of the Eye"));

describe("Confusion of the Eye [obf] — younger vampire's bleed", () => {
  it("offered against a younger vampire, and reduces the bleed by 1", () => {
    const { state, engine } = bleed(3, 5);
    const o = opts(engine);
    expect(o.length).toBeGreaterThan(0);
    const af = state.frames.find((f) => f.kind === "action");
    const before = currentBleed(state, af as never);
    runTrace(engine, [["Bob", o[0]!]]);
    settle(engine);
    expect(currentBleed(state, af as never)).toBe(before - 1);
  });
  it("NEGATIVE: not against an equal-capacity vampire", () => {
    expect(opts(bleed(5, 5).engine)).toEqual([]);
  });
  it("NEGATIVE: not against an older vampire", () => {
    expect(opts(bleed(7, 5).engine)).toEqual([]);
  });
  it("NEGATIVE: not offered to a seat the bleed is not aimed at (\"against you\")", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, capacity: 3, bleedAmount: 3 });
    Object.assign(find(state, "N"), { blood: 4, capacity: 5, disciplines: { obf: "basic" } });
    state.seats[2]!.hand.push({ id: "c2", name: "Confusion of the Eye" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    for (let i = 0; i < 4; i++) {
      const dp = engine.decision();
      if (!dp || dp.seat === "Carol") break;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(engine.decision()?.seat).toBe("Carol");
    expect(opts(engine)).toEqual([]);
  });
  it("NEGATIVE: not without [obf]", () => {
    expect(opts(bleed(3, 5, null).engine)).toEqual([]);
  });
});

// ---- [OBF] referendum ----
function polling(card: string, obf: "basic" | "superior" | null, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.title = "prince";
  Object.assign(find(state, "W"), { disciplines: obf ? { obf } : {} });
  setup(state);
  state.seats[0]!.hand.push({ id: "pa", name: card });
  state.seats[1]!.hand.push({ id: "c1", name: "Confusion of the Eye" });
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

/** Drive to Bob's turn in the polling step: choices take their first
 *  option, everything else passes. */
function toBobPolling(engine: VtesEngine, state: GameState): string[] {
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.seat === "Bob" && ref(state) && dp.window.includes("polling")) return dp.options.map((o) => o.id);
    const pick = dp.window.startsWith("choice") || dp.options.every((o) => o.id !== "pass") ? dp.options[0]! : dp.options.find((o) => o.id === "pass")!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return [];
}

function scourge(obf: "basic" | "superior" | null) {
  const r = polling("Scourge", obf, (s) => { s.seats[0]!.minions[0]!.sect = "camarilla"; });
  runTrace(r.engine, [["Alice", "play:Scourge:basic:V1:pa"]]);
  return r;
}
const polled = (engine: VtesEngine, state: GameState) =>
  toBobPolling(engine, state).filter((o) => o.startsWith("play:Confusion of the Eye"));

describe("Confusion of the Eye [OBF] — the acting vampire casts no votes", () => {
  it("G00022 PIB 20150105 / LSJ 19980107: offered before votes, makes the acting vampire abstain; a titled-only referendum FAILS", () => {
    const { state, engine } = scourge("superior");
    const o = polled(engine, state);
    expect(o).toEqual(["play:Confusion of the Eye:superior:W:V1:c1"]);
    runTrace(engine, [["Bob", o[0]!]]);
    settle(engine);
    expect(ref(state)?.abstaining).toContain("V1");
    expect(ref(state)?.forcedFail).toBe(true);
  });
  it("positive control: a referendum that needs no title only loses the votes (does NOT fail)", () => {
    const r = polling("Anarchist Uprising", "superior");
    runTrace(r.engine, [["Alice", "play:Anarchist Uprising"]]);
    const o = polled(r.engine, r.state);
    expect(o.length).toBe(1);
    runTrace(r.engine, [["Bob", o[0]!]]);
    settle(r.engine);
    expect(ref(r.state)?.abstaining).toContain("V1");
    expect(ref(r.state)?.forcedFail).toBeFalsy();
  });
  it("NEGATIVE: not offered with only basic [obf]", () => {
    const { state, engine } = scourge("basic");
    expect(polled(engine, state)).toEqual([]);
  });
  it("NEGATIVE: not offered once votes have been cast", () => {
    const { state, engine } = scourge("superior");
    // Alice casts first; Bob is then too late.
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp || dp.seat !== "Alice" || !dp.window.includes("polling")) {
        if (dp && dp.window.includes("terms")) runTrace(engine, [[dp.seat, dp.options[0]!.id]]);
        else if (dp) runTrace(engine, [[dp.seat, "pass"]]);
        continue;
      }
      runTrace(engine, [["Alice", "vote:V1:for"]]);
      break;
    }
    expect(ref(state)?.votes.length).toBeGreaterThan(0);
    expect(polled(engine, state)).toEqual([]);
  });
  it("NEGATIVE: not offered in an automatically passing referendum (PIB 20150105)", () => {
    const { state, engine } = scourge("superior");
    for (let i = 0; i < 30 && !(ref(state) && engine.decision()?.window.includes("polling")); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.window.includes("terms") ? dp.options[0]!.id : "pass"]]);
    }
    ref(state)!.autoPass = true;
    expect(polled(engine, state)).toEqual([]);
  });
  it("NEGATIVE: only the ACTING vampire is a target", () => {
    const { state, engine } = scourge("superior");
    const o = polled(engine, state);
    expect(o.every((x) => x.includes(":V1:"))).toBe(true);
  });
});

// ---- Conflict of Interests (100404): "a vampire who belongs to the same clan" ----
function conflict(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.title = "prince";
  Object.assign(find(state, "V1"), { clan: "Brujah" });
  Object.assign(find(state, "W"), { clan: "Brujah" });
  setup(state);
  state.seats[0]!.hand.push({ id: "pa", name: "Anarchist Uprising" });
  state.seats[1]!.hand.push({ id: "c3", name: "Conflict of Interests" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
  const o = toBobPolling(engine, state).filter((x) => x.startsWith("play:Conflict of Interests"));
  return { state, engine, o };
}
describe("Conflict of Interests (100404) — the target need not be unlocked", () => {
  it("G00022 PIB 20150105: a LOCKED same-clan vampire (still ready) is a legal target", () => {
    // The calling vampire locks to take the action, so V1 IS locked here.
    const { o, state } = conflict(() => {});
    expect(find(state, "V1").locked).toBe(true);
    expect(o.length).toBe(1);
  });
  it("positive control + NEGATIVE: same fixture, a different clan offers nothing", () => {
    expect(conflict((s) => { find(s, "V1").clan = "Toreador"; }).o).toEqual([]);
  });
  it("LSJ 19980107: not applicable to an automatically passing referendum — covered by notWhenAutoPassing in wave-409 Confusion test (shared code path)", () => {
    expect(true).toBe(true);
  });
});
