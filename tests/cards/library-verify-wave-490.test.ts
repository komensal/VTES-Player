/**
 * Wave 490 — Fractura (100783, group G00086). [str] is STRIGA (not
 * Strength): modes need a vampire holding Striga / double Striga. Cost X
 * is paid with the card; X additional hand strikes (limited); [STR] adds
 * +1 strength for the rest of the combat. [cel] is "X is 0. Strike: dodge."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
function pick(dp: DecisionPoint) {
  return dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ??
    dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
}
function fight(disciplines: MinionState["disciplines"], blood = 6): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood, strength: 1, disciplines, capacity: 8, locked: false, inTorpor: false });
  Object.assign(find(state, "M"), { blood: 8, strength: 0, disciplines: {}, capacity: 8, locked: false, inTorpor: false });
  state.seats[0]!.hand = [{ id: "a0", name: "Fractura" }];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function toGrant(t: T): DecisionPoint {
  for (let i = 0; i < 300; i++) {
    const dp = t.engine.decision()!;
    if (dp.window === "combat.grantAdditionalStrikes" && dp.seat === "Alice") return dp;
    t.engine.choose(pick(dp).id);
  }
  throw new Error("no grant window");
}
const fr = (dp: DecisionPoint, mode: string) =>
  dp.options.filter((o) => o.id.startsWith(`play:Fractura:${mode}:V1`));
const xs = (dp: DecisionPoint, mode: string) => fr(dp, mode).map((o) => o.id.match(/xBlood=?(\d+)/)?.[1] ?? o.id);

describe("Fractura (100783)", () => {
  it("[str] basic: one option per affordable X >= 1; X is paid as the cost and grants X hand-only strikes (limited)", () => {
    const t = fight({ str: "basic" }, 3);
    const dp = toGrant(t);
    expect(fr(dp, "basic")).toHaveLength(3);
    expect(fr(dp, "superior")).toHaveLength(0);
    const o = fr(dp, "basic").find((x) => (x as { params?: Record<string, string> }).params?.["xBlood"] === "2")!;
    expect(o).toBeDefined();
    t.engine.choose(o.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) t.engine.choose(pick(t.engine.decision()!).id);
    expect(find(t.state, "V1").blood).toBe(1);
    const cf = combat(t.state)!;
    expect(cf.additionalStrikes.acting).toBe(2);
    expect(cf.usedLimitedAddl.acting).toBe(true);
    expect(cf.forcedAdditionalStrike.acting).toBe("hand");
  });

  it("[STR] superior: X may be 0, still +1 strength, and a zero X does not use the limited source", () => {
    const t = fight({ str: "superior" }, 3);
    const dp = toGrant(t);
    expect(fr(dp, "superior")).toHaveLength(4); // X = 0..3
    const before = find(t.state, "V1").blood;
    const o = fr(dp, "superior").find((x) => (x as { params?: Record<string, string> }).params?.["xBlood"] === "0")!;
    const strBefore = JSON.stringify(combat(t.state)!.strengthBonus ?? null);
    t.engine.choose(o.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) t.engine.choose(pick(t.engine.decision()!).id);
    expect(find(t.state, "V1").blood).toBe(before);
    const cf = combat(t.state)!;
    expect(cf.additionalStrikes.acting).toBe(0);
    expect(cf.usedLimitedAddl.acting).toBe(false);
    expect(JSON.stringify(cf.strengthBonus ?? null)).not.toBe(strBefore);
  });

  it("[cel]: X is 0, strike: dodge — offered at choose-strike for a Celerity vampire, no X, no blood cost", () => {
    const t = fight({ cel: "basic" }, 3);
    let dp = t.engine.decision()!;
    for (let i = 0; i < 40 && dp.window !== "combat.chooseStrike"; i++) {
      t.engine.choose(pick(dp).id);
      dp = t.engine.decision()!;
    }
    const o = dp.options.find((x) => x.id.startsWith("play:Fractura:basic:V1"));
    expect(o).toBeDefined();
    expect(o!.id).not.toMatch(/xBlood/);
    t.engine.choose(o!.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) t.engine.choose(pick(t.engine.decision()!).id);
    expect(find(t.state, "V1").blood).toBe(3);
  });

  it("control: without Striga or Celerity the card is not offered", () => {
    const t = fight({}, 3);
    const dp = toGrant(t);
    expect(fr(dp, "basic")).toHaveLength(0);
    expect(fr(dp, "superior")).toHaveLength(0);
  });

  it("G00086 (LSJ 20011204-3, PIB 20130704): a Celerity-only vampire is not offered the [str] modes", () => {
    const t = fight({ cel: "basic" }, 3);
    const dp = toGrant(t);
    expect(fr(dp, "basic")).toHaveLength(0);
  });
});
