/** Weapons (wave 126): once-per-combat/round limits and second copies
 *  [ANK 20230316], Blade of Bellona, Blow Torch, Brass Knuckles. */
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


const drainTo = (engine: VtesEngine, state: GameState) => {
  for (let i = 0; i < 90 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
};
function pressToRound2(engine: VtesEngine, state: GameState): void {
  const cf = combat(state)!;
  cf.presses.acting = 1;
  const start = cf.round;
  for (let i = 0; i < 90; i++) {
    const live = combat(state);
    if (!live) throw new Error("combat ended before round 2");
    if (live.round > start) return;
    const dp = engine.decision()!;
    const pick = dp.options.find((o) => o.id === "press:continue") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  throw new Error("never reached round 2");
}
const dmgToM = (state: GameState) => state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
const strikeIds = (engine: VtesEngine, name: string) =>
  optionIds(engine).filter((i) => i.startsWith(`ability:${name}:`) && i.endsWith(":strike"));

describe.each([
  ["Chainsaw", "combat"],
  ["Brass Knuckles", "combat"],
  ["Combat Shotgun", "round"],
] as const)("%s — second copy [ANK 20230316]", (name, per) => {
  it(`a second copy allows a second use in the same ${per}'s successor round; the first stays spent`, () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "c1", name); equip(s, "V1", "c2", name); });
    expect(walkTo(engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(engine, [["Alice", `ability:${name}:c1:strike`]]);
    pressToRound2(engine, state);
    expect(walkTo(engine, `ability:${name}:c2:strike`)).toBe(true);
    // c1 is spent for the COMBAT (Chainsaw, Knuckles) but fresh for a new ROUND (Shotgun).
    expect(strikeIds(engine, name).includes(`ability:${name}:c1:strike`)).toBe(per === "round");
  });
  it("a single copy is spent after its strike", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "c1", name));
    expect(walkTo(engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(engine, [["Alice", `ability:${name}:c1:strike`]]);
    const cf = combat(state)!;
    expect(per === "combat" ? cf.usedThisCombat : cf.usedThisRound).toContain("c1");
  });
});

describe("Brass Knuckles — strength+1 and once per combat", () => {
  it("adds one to a strong bearer's strength", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "bk", "Brass Knuckles"); find(s, "V1").strength = 3; });
    expect(walkTo(engine, "ability:Brass Knuckles:bk:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Brass Knuckles:bk:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 4 });
  });
  it("is not offered again in round 2 of the same combat", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "bk", "Brass Knuckles"));
    expect(walkTo(engine, "ability:Brass Knuckles:bk:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Brass Knuckles:bk:strike"]]);
    pressToRound2(engine, state);
    expect(walkTo(engine, "ability:Brass Knuckles:bk:strike")).toBe(false);
  });
});

describe("Blow Torch — 1 aggravated, not a gun", () => {
  it("costs 2 pool, is no ranged weapon, and strikes for a flat 1 aggravated", () => {
    expect(testRegistry["Blow Torch"]?.permanentTags).not.toContain("gun");
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "bt", "Blow Torch"); find(s, "V1").strength = 4; });
    expect(walkTo(engine, "ability:Blow Torch:bt:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Blow Torch:bt:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 1, aggravated: true });
  });
  it("is offered for 2 pool", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "bt", name: "Blow Torch" });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.find((o) => o.kind === "playCard" && o.card === "bt")).toMatchObject({ cost: { pool: 2, blood: 0 } });
  });
});

describe("Chainsaw — spent within the round after its strike", () => {
  it("3 damage, then not offered again until the strike resolves round 2", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "cs", "Chainsaw"));
    expect(walkTo(engine, "ability:Chainsaw:cs:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Chainsaw:cs:strike"]]);
    expect(strikeIds(engine, "Chainsaw")).toEqual([]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 3, aggravated: false });
  });
  it("is not a melee weapon", () => {
    expect(testRegistry["Chainsaw"]?.permanentTags).not.toContain("melee");
  });
});

describe("Combat Shotgun — ranged, and spent within the round", () => {
  it("strikes at long range for 3, then is withheld that round", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "sg", "Combat Shotgun"));
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:Combat Shotgun:sg:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Combat Shotgun:sg:strike"]]);
    expect(strikeIds(engine, "Combat Shotgun")).toEqual([]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 3 });
  });
});

describe("Blade of Bellona", () => {
  const opt = "ability:Blade of Bellona:bb:maneuver";
  it("maneuvers to close once per combat, then strikes for strength+1", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "bb", "Blade of Bellona"));
    combat(state)!.range = "long";
    expect(walkTo(engine, opt)).toBe(true);
    runTrace(engine, [["Alice", opt]]);
    expect(combat(state)!.range).toBe("close");
    expect(optionIds(engine).includes(opt)).toBe(false);
    expect(walkTo(engine, "ability:Blade of Bellona:bb:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Blade of Bellona:bb:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 2 });
  });
  it("the maneuver is lost when the bearer cannot strike [LSJ 20021028]", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "bb", "Blade of Bellona"));
    const cf = combat(state)!;
    cf.range = "long";
    cf.handStrikesOnly = true;
    expect(walkTo(engine, opt)).toBe(false);
  });
  it("requires Salubri antitribu to play", () => {
    const offered = (clan: string) => {
      const state = threeSeatGame();
      find(state, "V1").clan = clan;
      state.seats[0]!.hand.push({ id: "bl", name: "Blade of Bellona" });
      const engine = new VtesEngine(state, testRegistry);
      return engine.decision()!.options.some((o) => o.kind === "playCard" && o.card === "bl");
    };
    expect(offered("Salubri antitribu")).toBe(true);
    expect(offered("Brujah")).toBe(false);
  });
});
