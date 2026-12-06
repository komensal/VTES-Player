/** Kali's Fang (101032): "Unique melee weapon. Strike: strength+1 aggravated damage." Banu Haqim, pool 2. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function intoCombat(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function walkTo(engine: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
const drain = (engine: VtesEngine, state: GameState) => {
  for (let i = 0; i < 90 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
};
const dmgToM = (s: GameState) => s.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
const FANG = "ability:Kali's Fang:kf:strike";

describe("Kali's Fang", () => {
  it("strikes for strength+1, AGGRAVATED", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "kf", "Kali's Fang"); find(s, "V1").strength = 3; });
    expect(walkTo(engine, FANG)).toBe(true);
    runTrace(engine, [["Alice", FANG]]);
    drain(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 4, aggravated: true });
  });
  it("is melee (not ranged): at LONG range its strike does no damage, at close it does", () => {
    const strikeAt = (range: "close" | "long") => {
      const t = intoCombat((s) => { equip(s, "V1", "kf", "Kali's Fang"); find(s, "V1").strength = 3; });
      combat(t.state)!.range = range;
      combat(t.state)!.skipRangeNextRound = true; // keep the forced range for round 1
      expect(walkTo(t.engine, FANG)).toBe(true);
      runTrace(t.engine, [["Alice", FANG]]);
      // only the first round matters
      for (let i = 0; i < 60 && combat(t.state) && combat(t.state)!.round === 1; i++) {
        const dp = t.engine.decision()!;
        runTrace(t.engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
      }
      return dmgToM(t.state);
    };
    expect(strikeAt("close")).toMatchObject({ amount: 4, aggravated: true });
    expect(strikeAt("long")).toBeUndefined();
  });
  it("is a weapon and melee by its tags", () => {
    const tags = testRegistry["Kali's Fang"]!.permanentTags ?? [];
    expect(tags).toContain("weapon");
    expect(tags).toContain("melee");
    expect(tags).not.toContain("gun");
  });
  const playable = (clan: string | null) => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "fang", name: "Kali's Fang" });
    find(state, "V1").clan = clan;
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, offered: ids(engine).some((o) => o.startsWith("play:Kali's Fang")) };
  };
  it("needs the Banu Haqim clan icon (p. 10): offered to a Banu Haqim, not to others", () => {
    expect(playable("Banu Haqim").offered).toBe(true);
    expect(playable("Brujah").offered).toBe(false);
    expect(playable(null).offered).toBe(false);
  });
  it("costs 2 pool", () => {
    const { state, engine } = playable("Banu Haqim");
    const before = state.seats[0]!.pool;
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Kali's Fang:basic:V1"))!]]);
    for (let i = 0; i < 20 && !find(state, "V1").attached.some((p) => p.card.name === "Kali's Fang"); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(find(state, "V1").attached.some((p) => p.card.name === "Kali's Fang")).toBe(true);
    expect(state.seats[0]!.pool).toBe(before - 2);
  });
  it("ANK 20180719-3: once in play, another minion without the clan may take it from its bearer", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    find(state, "V1").clan = "Banu Haqim";
    equip(state, "V1", "kf", "Kali's Fang");
    const engine = new VtesEngine(state, testRegistry);
    expect(find(state, "V2").clan).toBeNull();
    expect(ids(engine)).toContain("equipfrom:V2:kf");
    // control: the bearer itself cannot "take" its own weapon
    expect(ids(engine)).not.toContain("equipfrom:V1:kf");
  });
});
