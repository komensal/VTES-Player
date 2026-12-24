/**
 * Wave 431 — masters triage: Dodge (100567), Deal with the Devil (100506),
 * Detection (100533), The Damned (100490).
 *
 * Dodge has no ruling; its "Do not replace until after combat" was only
 * pinned through Fake Out, so it gets its own test here.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { attachTargets } from "../../src/cards/effects/compile.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  return true;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    step(engine);
  }
  return false;
}

describe("Dodge (100567)", () => {
  function intoCombat() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { disciplines: {}, blood: 5, strength: 1 });
    state.seats[0]!.hand.push({ id: "x0", name: "Dodge" });
    state.seats[0]!.library.push({ id: "lib1", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  it("no rulings (rules:lookup prints none): replacement is held until combat ends, then drawn", () => {
    const { state, engine } = intoCombat();
    const before = state.seats[0]!.hand.length;
    expect(walkTo(engine, "play:Dodge")).toBe(true);
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.startsWith("play:Dodge"))!.id]]);
    for (let i = 0; i < 6 && combat(state)?.drawAfterCombat?.length !== 1; i++) step(engine);
    // Positive: the replacement is pending on the combat frame, hand one short,
    // library untouched while combat runs.
    expect(combat(state)!.drawAfterCombat).toEqual(["Alice"]);
    expect(state.seats[0]!.hand.length).toBe(before - 1);
    expect(state.seats[0]!.library.map((c) => c.id)).toContain("lib1");
    for (let i = 0; i < 80 && combat(state); i++) if (!step(engine)) break;
    expect(combat(state)).toBeUndefined();
    // After combat the replacement is drawn.
    expect(state.seats[0]!.hand.map((c) => c.id)).toContain("lib1");
    expect(state.seats[0]!.hand.length).toBe(before);
  });
});

describe("Deal with the Devil (100506)", () => {
  it("LSJ 20060620: with a short library it draws as much as it can and does not fail", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    const alice = state.seats[0]!;
    alice.hand.push({ id: "dd", name: "Deal with the Devil" }, { id: "h1", name: "Conditioning" });
    alice.library.push(
      { id: "l0", name: "Conditioning" },
      { id: "l1", name: "Deflection" },
      { id: "l2", name: "Conditioning" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Deal with the Devil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(alice.hand.map((c) => c.id).sort()).toEqual(["l0", "l1", "l2"]);
    expect(alice.library.length).toBe(0);
    expect(alice.ashHeap?.some((c) => c.id === "h1")).toBe(true);
  });
});

describe("Detection (100533)", () => {
  it("is played only on a Lasombra (attach gate on the real spec)", () => {
    const spec = cardSpecs.find((s) => s.name === "Detection")!;
    const state = threeSeatGame();
    for (const m of state.seats.flatMap((s) => s.minions)) m.clan = "Brujah";
    find(state, "W").clan = "Lasombra";
    const ids = attachTargets(state, "Alice", spec).map((m) => m.id);
    expect(ids).toContain("W");
    expect(ids).not.toContain("V1");
    expect(ids).not.toContain("M");
  });
  // LSJ 20050114 (G00005): not applicable — it only says the "does not unlock as
  // normal" clause is redundant for an infernal minion; infernal minions are not
  // in this pool, so the clause cannot be exercised.
});

// ANK 20180206 (The Damned): not applicable — it only lets the acting player order
// several "after resolving the action" effects; The Damned's burn is the only one
// the engine offers in that window for a bleed, so there is no order to choose.
