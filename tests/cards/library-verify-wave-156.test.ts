/**
 * Wave 156 — Blight (100187): "Only usable before range is determined. A
 * vampire can play only one Blight each combat."; Blessed Blade superior.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function startBlight(copies: number) {
  const state: GameState = threeSeatGame();
  const alice = state.seats[0]!;
  const blocker = state.seats[1]!.minions.find((m) => m.id === "M")!;
  alice.minions[0]!.disciplines = { nec: "basic" };
  for (let i = 0; i < copies; i++) alice.hand.push({ id: `blight${i}`, name: "Blight" });
  blocker.blood = blocker.capacity;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
const blightIds = (e: VtesEngine) =>
  (e.decision()?.options ?? []).map((o) => o.id).filter((i) => i.startsWith("play:Blight:"));

describe("Blight — usability", () => {
  it("is offered before range is determined", () => {
    const { engine } = startBlight(1);
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    expect(blightIds(engine).length).toBeGreaterThan(0);
  });

  it("is never offered once range is determined", () => {
    const { engine } = startBlight(1);
    let offeredLater = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window !== "combat.beforeRange" && blightIds(engine).length > 0) offeredLater = true;
      const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ??
        dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
      // leave beforeRange without playing Blight
      runTrace(engine, [[dp.seat, o.id]]);
      if (!engine.decision() || engine.decision()!.window !== "combat.beforeRange") {
        // range reached; keep scanning a few more decisions
      }
    }
    expect(offeredLater).toBe(false);
  });

  it("a vampire can play only one Blight each combat", () => {
    const { engine } = startBlight(2);
    const first = blightIds(engine).find((i) => i.startsWith("play:Blight:basic"));
    expect(first).toBeDefined();
    runTrace(engine, [["Alice", first!]]);
    for (let i = 0; i < 5; i++) {
      const next = engine.decision();
      if (!next || next.window !== "card.asPlayed") break;
      runTrace(engine, [[next.seat, "pass"]]);
    }
    // The second copy must not be offered at any later decision this combat.
    let again = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (blightIds(engine).length > 0) again = true;
      const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ??
        dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, o.id]]);
    }
    expect(again).toBe(false);
  });
});

describe("Blood Agony superior — melee weapon strikes", () => {
  function run(level: "basic" | "superior") {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    const v = alice.minions[0]!;
    v.disciplines = { qui: level, val: "basic" };
    v.blood = 5;
    v.attached.push({
      card: { id: "own-melee", name: "Bowl of Convergence" },
      locked: false, usedThisPhase: false, statics: {},
      tags: ["equipment", "weapon", "melee"],
    });
    alice.hand.push({ id: "ba", name: "Blood Agony" }, { id: "bb", name: "Blessed Blade" });
    const target = state.seats[1]!.minions.find((m) => m.id === "M")!;
    target.blood = 5;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const combat = state.frames.find((f) => f.kind === "combat");
    if (combat?.kind !== "combat") throw new Error("no combat frame");
    combat.round = 2;
    combat.range = "close";
    let agony = false;
    let blade = false;
    for (let i = 0; i < 60 && !state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M"); i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("no decision");
      const a = dp.options.find((o) => o.id.startsWith(`play:Blood Agony:${level}:V1`));
      const b = dp.options.find((o) => o.id.startsWith("play:Blessed Blade:basic") && o.id.includes("own-melee"));
      const o = (!agony && a) || (!blade && b) || dp.options.find((x) => x.id === "pass") ||
        dp.options.find((x) => x.id === "strike:hand") || dp.options[0]!;
      if (o === a) agony = true;
      if (o === b) blade = true;
      runTrace(engine, [[dp.seat, o.id]]);
    }
    expect(agony).toBe(true);
    expect(blade).toBe(true);
    return state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
  }
  it("superior aggravates a melee weapon strike", () => {
    expect(run("superior")).toMatchObject({ aggravated: true });
  });
  it("basic also aggravates the next melee weapon strike (control)", () => {
    expect(run("basic")).toMatchObject({ aggravated: true });
  });
});
