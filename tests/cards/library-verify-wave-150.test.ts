/**
 * Armor of Vitality (100089): "[for] Prevent 3 damage. [FOR] As above, and if
 * any of the damage was from the opposing minion's melee weapon, that weapon
 * is destroyed."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
}
const FANG = "ability:Kali's Fang:kf:strike";

function run(mode: "basic" | "superior", weapon: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 3 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1, disciplines: { for: mode } });
  if (weapon) equip(state, "V1", "kf", "Kali's Fang");
  state.seats[1]!.hand.push({ id: "av", name: "Armor of Vitality" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  let played = false;
  for (let i = 0; i < 90 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const play = dp.options.find((o) => o.id.startsWith(`play:Armor of Vitality:${mode}`) && dp.window === "combat.damageResolution");
    const pick = play ?? dp.options.find((o) => o.id === FANG) ??
      dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    if (play) played = true;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  const prevented = state.eventLog.filter((e) => e.type === "DamagePrevented" && e.minion === "M");
  return { state, played, prevented };
}
const fangInPlay = (s: GameState) => find(s, "V1").attached.some((p) => p.card.id === "kf");

describe("Armor of Vitality (100089)", () => {
  it("[FOR] prevents melee weapon damage and destroys the weapon", () => {
    const r = run("superior", true);
    expect(r.played).toBe(true);
    expect(r.prevented.length).toBeGreaterThan(0);
    expect(fangInPlay(r.state)).toBe(false);
  });
  it("[for] prevents the same damage but leaves the weapon", () => {
    const r = run("basic", true);
    expect(r.played).toBe(true);
    expect(r.prevented.length).toBeGreaterThan(0);
    expect(fangInPlay(r.state)).toBe(true);
  });
});

describe("Armor of Vitality — hand strike control", () => {
  it("[FOR] against a hand strike prevents and destroys nothing", () => {
    const r = run("superior", false);
    expect(r.played).toBe(true);
    expect(r.prevented.length).toBeGreaterThan(0);
    expect(find(r.state, "V1").attached.length).toBe(0);
  });
});
