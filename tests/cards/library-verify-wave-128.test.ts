/** Weapons (wave 128): Meat Cleaver, RPG Launcher, Saturday-Night Special, Sawed-Off Shotgun, Sengir Dagger, Smoke Grenade, Submachine Gun. */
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


const poolCostOf = (name: string): unknown => {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "pc", name });
  const engine = new VtesEngine(state, testRegistry);
  return (engine.decision()!.options.find((o) => o.kind === "playCard" && o.card === "pc") as { cost?: unknown } | undefined)?.cost;
};


describe("pool costs and tags", () => {
  it.each([
    ["Meat Cleaver", 1, "melee"], ["RPG Launcher", 2, "weapon"], ["Saturday-Night Special", 1, "gun"],
    ["Sawed-Off Shotgun", 2, "gun"], ["Sengir Dagger", 2, "melee"], ["Submachine Gun", 4, "gun"],
  ] as const)("%s costs %i pool and carries the %s tag", (name, pool, tag) => {
    expect(poolCostOf(name)).toMatchObject({ pool, blood: 0 });
    expect(testRegistry[name]?.permanentTags).toContain(tag);
  });
  it("Sengir Dagger is unique", () => {
    expect(testRegistry["Sengir Dagger"]?.isUnique).toBe(true);
  });
});

const strikeFor = (name: string, over: (s: GameState) => void, range?: "close" | "long") => {
  const { state, engine } = intoCombat((s) => { equip(s, "V1", "w", name); over(s); });
  if (range) combat(state)!.range = range;
  expect(walkTo(engine, `ability:${name}:w:strike`)).toBe(true);
  runTrace(engine, [["Alice", `ability:${name}:w:strike`]]);
  drainTo(engine, state);
  return dmgToM(state);
};

describe("strength-scaled strikes at a strong bearer (strength 3)", () => {
  const strong = (s: GameState) => { find(s, "V1").strength = 3; };
  it("Meat Cleaver: strength+1 = 4", () => {
    expect(strikeFor("Meat Cleaver", strong)).toMatchObject({ amount: 4, aggravated: false });
  });
  it("Sengir Dagger: strength = 3, aggravated", () => {
    expect(strikeFor("Sengir Dagger", strong)).toMatchObject({ amount: 3, aggravated: true });
  });
  it("Meat Cleaver does nothing at long range (control above: close)", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "w", "Meat Cleaver"); strong(s); });
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:Meat Cleaver:w:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Meat Cleaver:w:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toBeUndefined();
  });
});

describe("RPG Launcher — 6R, long range, second round only", () => {
  const at = (round: number, range: "close" | "long") => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "w", "RPG Launcher"));
    const cf = combat(state)!;
    cf.round = round;
    cf.range = range;
    return { state, engine };
  };
  it("not in round 1", () => {
    expect(walkTo(at(1, "long").engine, "ability:RPG Launcher:w:strike")).toBe(false);
  });
  it("not at close range in round 2", () => {
    expect(walkTo(at(2, "close").engine, "ability:RPG Launcher:w:strike")).toBe(false);
  });
  it("in round 2 at long range, for 6", () => {
    const { state, engine } = at(2, "long");
    expect(walkTo(engine, "ability:RPG Launcher:w:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:RPG Launcher:w:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 6 });
  });
});

describe.each([["Saturday-Night Special", 1], ["Submachine Gun", 3]] as const)("%s — optional maneuver [LSJ 20021028]", (name, dmg) => {
  const opt = `ability:${name}:g1:maneuver`;
  it("is offered once, moves to long, and is then spent", () => {
    const { state, engine } = intoCombat((s) => equip(s, "M", "g1", name));
    expect(walkTo(engine, opt)).toBe(true);
    runTrace(engine, [["Bob", opt]]);
    expect(combat(state)!.range).toBe("long");
    expect(optionIds(engine).includes(opt)).toBe(false);
  });
  it("is withheld when the strike is unusable", () => {
    const { state, engine } = intoCombat((s) => equip(s, "M", "g1", name));
    combat(state)!.handStrikesOnly = true;
    expect(walkTo(engine, opt)).toBe(false);
  });
  it(`strikes for ${dmg}`, () => {
    expect(strikeFor(name, () => {}, "long")).toMatchObject({ amount: dmg, aggravated: false });
  });
});

describe("Sawed-Off Shotgun — once each combat", () => {
  const name = "Sawed-Off Shotgun";
  it("is spent after its strike", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "c1", name));
    expect(walkTo(engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(engine, [["Alice", `ability:${name}:c1:strike`]]);
    expect(combat(state)!.usedThisCombat).toContain("c1");
    expect(strikeIds(engine, name)).toEqual([]);
  });
  it("not offered in round 2, unless a second copy is there [ANK 20230316]", () => {
    const one = intoCombat((s) => equip(s, "V1", "c1", name));
    expect(walkTo(one.engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(one.engine, [["Alice", `ability:${name}:c1:strike`]]);
    pressToRound2(one.engine, one.state);
    expect(walkTo(one.engine, `ability:${name}:c1:strike`)).toBe(false);
    const two = intoCombat((s) => { equip(s, "V1", "c1", name); equip(s, "V1", "c2", name); });
    expect(walkTo(two.engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(two.engine, [["Alice", `ability:${name}:c1:strike`]]);
    pressToRound2(two.engine, two.state);
    expect(walkTo(two.engine, `ability:${name}:c2:strike`)).toBe(true);
    expect(strikeIds(two.engine, name)).not.toContain(`ability:${name}:c1:strike`);
  });
});

describe("Smoke Grenade — end combat as a strike, long range, burns", () => {
  const sg = (range: "close" | "long") => {
    const { state, engine } = intoCombat((s) => equip(s, "M", "sg", "Smoke Grenade"));
    combat(state)!.range = range;
    return { state, engine };
  };
  const has = (state: GameState) => find(state, "M").attached.some((p) => p.card.id === "sg");
  it("ends the combat without damage and burns", () => {
    const { state, engine } = sg("long");
    expect(walkTo(engine, "ability:Smoke Grenade:sg:strike")).toBe(true);
    runTrace(engine, [["Bob", "ability:Smoke Grenade:sg:strike"]]);
    drainTo(engine, state);
    expect(combat(state)).toBeUndefined();
    expect(has(state)).toBe(false);
    expect(find(state, "V1").blood).toBe(5);
    expect(find(state, "M").blood).toBe(5);
  });
  it("is not offered at close range", () => {
    expect(walkTo(sg("close").engine, "ability:Smoke Grenade:sg:strike")).toBe(false);
  });
});
