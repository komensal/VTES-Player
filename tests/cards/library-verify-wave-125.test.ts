/** Weapons (wave 125): the maneuver gate on spec-compiled guns, melee at
 *  long range, and Aaron's Feeding Razor's mandatory bonus. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name];
  if (!h) throw new Error(`${name} missing`);
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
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
const optionIds = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
/** Walk (passing) until some option starts with `prefix`; true if found. */
function walkTo(engine: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

describe.each(["AK-47", "Assault Rifle"])("%s — the optional maneuver [LSJ 20021028]", (name) => {
  // The bearer is the BLOCKER (M, Bob): the maneuver is a range-window option.
  const reach = (restrict?: (cf: CombatFrame) => void) => {
    const { state, engine } = intoCombat((s) => equip(s, "M", "g1", name));
    const cf = combat(state)!;
    if (restrict) restrict(cf);
    const hit = walkTo(engine, `ability:${name}:g1:maneuver`);
    return hit;
  };
  it("is offered normally (control)", () => {
    expect(reach()).toBe(true);
  });
  it("is not offered when the bearer cannot strike this round", () => {
    expect(reach((cf) => { cf.cannotStrikeRound = { acting: false, opposing: true }; })).toBe(false);
  });
  it("is not offered when only hand strikes are usable", () => {
    expect(reach((cf) => { cf.handStrikesOnly = true; })).toBe(false);
  });
});

describe("Bastard Sword — a melee weapon (strength+1, close range only)", () => {
  const dmgToM = (state: GameState) =>
    state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
  const strikeAt = (range: "close" | "long") => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "w1", "Bastard Sword"));
    combat(state)!.range = range;
    expect(walkTo(engine, "ability:Bastard Sword:w1:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Bastard Sword:w1:strike"]]);
    for (let i = 0; i < 90 && combat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return dmgToM(state);
  };
  it("hits for strength+1 at close range", () => {
    expect(strikeAt("close")).toMatchObject({ amount: 2 });
  });
  it("does no damage at long range", () => {
    expect(strikeAt("long")).toBeUndefined();
  });
});

describe("Aaron's Feeding Razor — the bonus is not optional [RTR 19980707] [LSJ 19980722]", () => {
  it("a hunt offers no way to decline the +1, and always gains it", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 1;
    equip(state, "V1", "afr", "Aaron's Feeding Razor");
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).filter((i) => /Feeding Razor/.test(i))).toEqual([]);
    runTrace(engine, [["Alice", "hunt:V1"]]);
    for (let i = 0; i < 12 && state.frames.length > 1; i++) {
      expect(optionIds(engine).filter((id) => /Feeding Razor|choice:/.test(id))).toEqual([]);
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(find(state, "V1").blood).toBe(3);
  });
});
