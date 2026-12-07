/**
 * Wave 212 — Boxed In (100244), Body Flare (100230), Bone Spur (100237).
 *
 *   Boxed In: "Do not replace until after combat. Press." — the deferral is
 *     pinned for Fake Out; here it is pinned for Boxed In's OWN play.
 *   Body Flare [PRO]: "Strike: 2R aggravated damage" — ranged, so usable at
 *     long range, and aggravated (never mended).
 *   RTR 19960112 (Bone Spur): see the note at the end of the file.
 *     damage prevention to affect the current strike, but may be played
 *     after both strikes have been chosen.
 *   Blur: no rulings in the snapshot (lookup prints none) — not applicable.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
  return true;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    step(engine);
  }
  return false;
}
function intoCombat(cards: string[], disciplines: Record<string, "basic" | "superior"> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 5, capacity: 5, strength: 1 });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5, capacity: 5, strength: 1 });
  cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `w212${i}`, name }));
  state.seats[0]!.library.push({ id: "lib1", name: "Dodge" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Boxed In (100244) — do not replace until after combat", () => {
  it("is not replaced when played, and is replaced once combat ends", () => {
    const { state, engine } = intoCombat(["Boxed In"]);
    const before = state.seats[0]!.hand.length;
    expect(walkTo(engine, "play:Boxed In")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Boxed In"))!]]);
    // Negative: the hand is one card short while combat is still live.
    expect(combat(state)).toBeDefined();
    expect(state.seats[0]!.hand.length).toBe(before - 1);
    expect(combat(state)!.drawAfterCombat).toEqual(["Alice"]);
    for (let i = 0; i < 100 && combat(state); i++) if (!step(engine)) break;
    expect(combat(state)).toBeUndefined();
    // Positive: the card is replaced after combat.
    expect(state.seats[0]!.hand.length).toBe(before);
  });
});

describe("Body Flare (100230) — [PRO] 2R aggravated", () => {
  it("superior is a ranged strike usable at long range, and aggravated (no mending)", () => {
    const { state, engine } = intoCombat(["Body Flare"], { pro: "superior" });
    combat(state)!.range = "long";
    expect(walkTo(engine, "play:Body Flare")).toBe(true);
    const opts = ids(engine).filter((o) => o.startsWith("play:Body Flare"));
    expect(opts.some((o) => o.startsWith("play:Body Flare:superior"))).toBe(true);
    runTrace(engine, [["Alice", opts.find((o) => o.startsWith("play:Body Flare:superior"))!]]);
    for (let i = 0; i < 40 && !find(state, "M").inTorpor && combat(state); i++) step(engine);
    const m = find(state, "M");
    expect(m.inTorpor).toBe(true);
    // Aggravated: M was at full blood 5; 2 aggravated wound it and cost 1
    // blood to avoid destruction, never mended.
    expect(m.blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "DamageMended" && e.minion === "M")).toBe(false);
  });

  it("basic (non-ranged) inflicts nothing at long range", () => {
    const { state, engine } = intoCombat(["Body Flare"], { pro: "basic" });
    combat(state)!.range = "long";
    expect(walkTo(engine, "play:Body Flare")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Body Flare:basic"))!]]);
    for (let i = 0; i < 40 && combat(state); i++) if (!step(engine)) break;
    expect(find(state, "M").blood).toBe(5);
    expect(find(state, "M").inTorpor).toBe(false);
  });
});

// RTR 19960112 (Bone Spur): NOT pinned here — the engine does not offer Bone
//   Spur once both strikes are chosen (probe: only offered at
//   combat.beforeStrikes); queued in hard-cases.md "Decided — do next".
// Blur: no rulings in this snapshot — not applicable.
