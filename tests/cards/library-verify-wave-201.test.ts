/**
 * Wave 201 — political actions: Camarilla Exemplary rulings, Beyond Reproach
 * burn clause.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler for ${name}`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
    controller,
  };
}

/** Alice bleeds with V1 (carrying the cards); Bob blocks with M. */
function blockGame(copies: number, mBlood: number): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "camarilla", blood: 3 });
  for (let i = 0; i < copies; i++) find(state, "V1").attached.push(inPlay(`ce${i}`, "Camarilla Exemplary", "Alice"));
  find(state, "M").blood = mBlood;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}

describe("Camarilla Exemplary (100284)", () => {
  it("one copy: the blocker burns 1 blood", () => {
    const { state } = blockGame(1, 5);
    expect(find(state, "M").blood).toBe(4);
  });

  it("LSJ 19980225: burn blood effects are cumulative (two copies burn 2)", () => {
    const { state } = blockGame(2, 5);
    expect(find(state, "M").blood).toBe(3);
  });

  it("LSJ 19970707: a short-blooded blocker still blocks and burns only what it has", () => {
    for (const [copies, blood] of [[1, 0], [2, 0], [2, 1]] as const) {
      const { state } = blockGame(copies, blood);
      expect(find(state, "M").blood).toBe(0);
      expect(state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
    }
  });

  it("LSJ 19970707: the same vampire can be chosen again while a copy is on it", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla", capacity: 6, blood: 4 });
    find(state, "V1").attached.push(inPlay("ce0", "Camarilla Exemplary", "Alice"));
    state.seats.find((s) => s.id === "Alice")!.hand.push({ id: "c9", name: "Camarilla Exemplary" });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    const engine = new VtesEngine(state, testRegistry);
    const id = optionIds(engine).find((o) => o.startsWith("play:Camarilla Exemplary"));
    expect(id).toBeDefined();
    engine.choose(id!);
    for (let i = 0; i < 12; i++) {
      if (optionIds(engine).some((o) => o.startsWith("terms:"))) break;
      const pass = engine.decision()?.options.find((o) => o.id === "pass");
      if (!pass) break;
      engine.choose(pass.id);
    }
    expect(optionIds(engine).some((o) => o.startsWith("terms:") && o.includes("V1"))).toBe(true);
  });
});
