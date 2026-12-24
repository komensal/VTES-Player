/**
 * Wave 449 — Dream World (100587). No rulings on the card ("brak wpisu").
 * Basic: Ⓓ bleed at +1 bleed (no stealth). Superior: +1 stealth action, each
 * of your minions gets +1 bleed until the turn ends or a bleed is blocked;
 * only one Dream World at superior per turn.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentBleed, currentStealth } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const turnOf = (s: GameState) => {
  const t = s.frames.find((f) => f.kind === "turn");
  return t?.kind === "turn" ? t : null;
};
function drive(engine: VtesEngine, until: () => boolean, max = 40): void {
  for (let i = 0; i < max && !until(); i++) {
    const d = engine.decision();
    if (!d) return;
    runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
  }
}
function settle(engine: VtesEngine, state: GameState, max = 60): void {
  for (let i = 0; i < max && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const d = engine.decision();
    if (!d) return;
    runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
  }
}
function game(pre: "superior" | "basic") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 5, locked: false, disciplines: { pre } });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 5, capacity: 5, disciplines: { pre } }));
  state.seats[0]!.hand.push({ id: "dw1", name: "Dream World" }, { id: "dw2", name: "Dream World" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Dream World (100587)", () => {
  it("superior: every minion of the actor's seat gets +1 bleed; once per turn at superior", () => {
    const g = game("superior");
    const sup = ids(g.engine).filter((o) => o.startsWith("play:Dream World:superior:V1:"));
    expect(sup.length).toBeGreaterThan(0);
    runTrace(g.engine, [["Alice", sup.find((o) => o.includes("dw1")) ?? sup[0]!]]);
    drive(g.engine, () => g.state.frames.some((f) => f.kind === "action"));
    const sf = g.state.frames.find((f) => f.kind === "action");
    if (sf?.kind !== "action") throw new Error("no action frame");
    expect(currentStealth(g.state, sf.actionId)).toBe(1);
    settle(g.engine, g.state);
    const mine = g.state.seats[0]!.minions.map((m) => m.id);
    const bonuses = turnOf(g.state)?.bleedBonuses ?? [];
    for (const id of mine) expect(bonuses.some((b) => b.minion === id && b.amount === 1)).toBe(true);
    for (const b of bonuses) expect(mine).toContain(b.minion);
    // second superior this turn is not offered (positive control: basic still is)
    expect(ids(g.engine).some((o) => o.startsWith("play:Dream World:superior:"))).toBe(false);
    expect(ids(g.engine).some((o) => o.startsWith("play:Dream World:basic:"))).toBe(true);
  });
  it("the bonus is in the bleed: blocked bleed ends it; positive control: unblocked keeps it", () => {
    const g = game("superior");
    runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith("play:Dream World:superior:V1:"))!]]);
    settle(g.engine, g.state);
    expect((turnOf(g.state)?.bleedBonuses ?? []).length).toBe(2);
    runTrace(g.engine, [["Alice", "bleed:V2"]]);
    drive(g.engine, () => ids(g.engine).includes("block:M"));
    expect((turnOf(g.state)?.bleedBonuses ?? []).length).toBe(2);
    runTrace(g.engine, [["Bob", "block:M"]]);
    drive(g.engine, () => g.state.frames.some((f) => f.kind === "combat"));
    expect(turnOf(g.state)?.bleedBonuses ?? []).toEqual([]);
  });
  it("basic: a bleed action with +1 bleed and no stealth; no team bonus", () => {
    const g = game("basic");
    const opts = ids(g.engine);
    expect(opts.some((o) => o.startsWith("play:Dream World:superior:"))).toBe(false);
    const basic = opts.find((o) => o.startsWith("play:Dream World:basic:V1:"));
    expect(basic).toBeDefined();
    runTrace(g.engine, [["Alice", basic!]]);
    drive(g.engine, () => g.state.frames.some((f) => f.kind === "action"));
    expect(turnOf(g.state)?.bleedBonuses ?? []).toEqual([]);
    const af = g.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" ? af.actionKind : null).toBe("bleed");
    if (af?.kind !== "action") throw new Error("no action");
    // V1 has bleed 1 in the fixture: +1 from the card, no stealth from it
    const base = find(g.state, "V1").bleedAmount;
    expect(currentBleed(g.state, af)).toBe(base + 1);
    expect(currentStealth(g.state, af.actionId)).toBe(0);
  });
});
