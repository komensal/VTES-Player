/**
 * Apparition (100076): "Do not replace until after combat. [chi] This vampire
 * can prevent 1 damage each round this combat. [CHI] ... 2 damage ..."
 * LSJ 20010315: "Can be played at any time in combat, even if there is no
 * damage to prevent yet." docs/anytime-in-combat-design.md
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};

function toCombat(level: "basic" | "superior" | null) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.blood = 8;
  v1.disciplines = level ? { chi: level } : {};
  state.seats[1]!.minions.find((x) => x.id === "M")!.strength = 3;
  state.seats[0]!.hand.push({ id: "k", name: "Apparition" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}
const offered = (e: VtesEngine, level: string) =>
  e.decision()!.options.some((o) => o.id.startsWith(`play:Apparition:${level}`));

/** Step with passes until `window` is Alice's decision; collects windows seen. */
function advance(engine: VtesEngine, until: (w: string, seat: string) => boolean): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision()!;
    seen.push(dp.window);
    if (until(dp.window, dp.seat)) return seen;
    const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  throw new Error("window not reached");
}

describe("Apparition — any time in combat (LSJ 20010315)", () => {
  it("[chi] is offered in the choose-strike window, with no damage to prevent yet", () => {
    const { state, engine } = toCombat("basic");
    advance(engine, (w, s) => w === "combat.chooseStrike" && s === "Alice");
    expect(offered(engine, "basic")).toBe(true);
    expect(offered(engine, "superior")).toBe(false); // basic chi only
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Apparition:basic"))!.id;
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    expect(combat(state)!.preventPerRound.acting).toBe(1);
    expect(combat(state)!.preventPerRoundUsed.acting).toBe(0);
  });

  it("[CHI] played later (damage resolution) grants 2 each round", () => {
    const { state, engine } = toCombat("superior");
    advance(engine, (w, s) => w === "combat.damageResolution" && s === "Alice"); 
    expect(offered(engine, "superior")).toBe(true);
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Apparition:superior"))!.id;
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    expect(combat(state)!.preventPerRound.acting).toBe(2);
    // ...and it really prevents the packet now pending.
    for (let i = 0; i < 60 && combat(state); i++) {
      const dp = engine.decision()!;
      const pv = dp.options.find((o) => o.id.startsWith("prevent:"));
      runTrace(engine, [[dp.seat, (pv ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1")).toBe(true);
  });

  it("is also offered before range (the window it always had)", () => {
    const { engine } = toCombat("basic");
    const seen = advance(engine, (w, s) => w === "combat.beforeRange" && s === "Alice");
    expect(seen.at(-1)).toBe("combat.beforeRange");
    expect(offered(engine, "basic")).toBe(true);
  });

  it("negative: without [chi] it is never offered, in any combat window", () => {
    const { engine } = toCombat(null);
    for (let i = 0; i < 40 && combat(engine.state as GameState); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window.startsWith("combat.")) {
        expect(dp.options.some((o) => o.id.startsWith("play:Apparition"))).toBe(false);
      }
      const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
  });

  it("negative: not offered outside combat (action window)", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.disciplines = { chi: "superior" };
    state.seats[0]!.hand.push({ id: "k", name: "Apparition" });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Apparition"))).toBe(false);
  });
});
