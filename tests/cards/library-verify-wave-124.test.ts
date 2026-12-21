/** The Crusader Sword (wave 124): usable only with True Faith, and it bars the foe's close-range maneuvers. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => state.seats.flatMap((s) => s.minions).find((x) => x.id === id)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h?.permanentStatics ?? {}, tags: h?.permanentTags ?? [] };
  find(state, minion).attached.push(p);
  return p;
}
function intoCombat(faith: boolean, foeFaith = false) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  equip(state, "V1", "cs", "The Crusader Sword");
  if (faith) equip(state, "V1", "tf", "True Faith");
  if (foeFaith) equip(state, "M", "tf2", "True Faith");
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("The Crusader Sword", () => {
  it("strikes for strength+1 aggravated when the bearer has True Faith", () => {
    const { state, engine } = intoCombat(true);
    expect(walkTo(engine, "ability:The Crusader Sword:cs:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:The Crusader Sword:cs:strike"]]);
    const cf = state.frames.find((f) => f.kind === "combat") as CombatFrame;
    const side = cf.acting === "V1" ? "acting" : "opposing";
    expect(cf.strikes[side]).toMatchObject({ handBonus: 1, aggravated: true });
  });

  it("offers no strike to a bearer without True Faith", () => {
    const { engine } = intoCombat(false);
    expect(walkTo(engine, "ability:The Crusader Sword:cs:strike", 30)).toBe(false);
  });

  it("bars a vampire opposing the True Faith bearer from a close-range maneuver, and only then", () => {
    for (const faith of [true, false]) {
      const { state, engine } = intoCombat(faith);
      const cf = state.frames.find((f) => f.kind === "combat") as CombatFrame;
      cf.range = "long";
      Object.assign(find(state, "M"), { disciplines: { obf: "superior" }, sect: "sabbat", path: "Caine" });
      state.seats[1]!.hand.push({ id: "dd", name: "Dance with the Devil" });
      let offered = false;
      for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "combat"); i++) {
        const dp = engine.decision()!;
        if (dp.window === "combat.range" && dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Dance with the Devil"))) offered = true;
        runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
      }
      expect(offered, `faith=${faith}`).toBe(!faith);
    }
  });
});
