/** Weapons (wave 127): Deer Rifle, Desert Eagle, Flamethrower, Gas-Powered Chainsaw, Mark V, Hawg. */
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
    ["Deer Rifle", 2, "gun"], ["Desert Eagle", 1, "gun"], ["Flamethrower", 4, "weapon"],
    ["Gas-Powered Chainsaw", 1, "melee"], ["Mark V", 2, "gun"],
  ] as const)("%s costs %i pool and carries the %s tag", (name, pool, tag) => {
    expect(poolCostOf(name)).toMatchObject({ pool, blood: 0 });
    expect(testRegistry[name]?.permanentTags).toContain(tag);
  });
  it("Flamethrower is not a gun", () => {
    expect(testRegistry["Flamethrower"]?.permanentTags).not.toContain("gun");
  });
});

describe("Deer Rifle — 1R with two optional maneuvers [LSJ 20021028]", () => {
  const m = (name: string) => `ability:${name}:dr:maneuver`;
  it("offers the maneuver normally, and withholds it when the strike is unusable", () => {
    const ok = intoCombat((s) => equip(s, "M", "dr", "Deer Rifle"));
    expect(walkTo(ok.engine, m("Deer Rifle"))).toBe(true);
    const barred = intoCombat((s) => equip(s, "M", "dr", "Deer Rifle"));
    combat(barred.state)!.handStrikesOnly = true;
    expect(walkTo(barred.engine, m("Deer Rifle"))).toBe(false);
  });
  it("strikes for 1 at long range", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "dr", "Deer Rifle"));
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:Deer Rifle:dr:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Deer Rifle:dr:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 1, aggravated: false });
  });
});

describe.each([
  ["Gas-Powered Chainsaw", "combat"],
  ["Mark V", "round"],
] as const)("%s — once each %s", (name, per) => {
  const setup = (s: GameState) => equip(s, "V1", "c1", name);
  const arrive = (state: GameState) => { if (name === "Mark V") combat(state)!.range = "long"; };
  it("is spent after its strike", () => {
    const { state, engine } = intoCombat(setup);
    arrive(state);
    expect(walkTo(engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(engine, [["Alice", `ability:${name}:c1:strike`]]);
    const cf = combat(state)!;
    expect(per === "combat" ? cf.usedThisCombat : cf.usedThisRound).toContain("c1");
    expect(strikeIds(engine, name)).toEqual([]);
  });
  it("a second copy allows a second use in the next round [ANK 20230316]", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "c1", name); equip(s, "V1", "c2", name); });
    arrive(state);
    expect(walkTo(engine, `ability:${name}:c1:strike`)).toBe(true);
    runTrace(engine, [["Alice", `ability:${name}:c1:strike`]]);
    pressToRound2(engine, state);
    arrive(state);
    expect(walkTo(engine, `ability:${name}:c2:strike`)).toBe(true);
    expect(strikeIds(engine, name).includes(`ability:${name}:c1:strike`)).toBe(per === "round");
  });
});

describe("Mark V — 4R at long range only", () => {
  it("is not offered at close range (control: offered at long)", () => {
    const close = intoCombat((s) => equip(s, "V1", "mk", "Mark V"));
    combat(close.state)!.range = "close";
    expect(walkTo(close.engine, "ability:Mark V:mk:strike")).toBe(false);
    const far = intoCombat((s) => equip(s, "V1", "mk", "Mark V"));
    combat(far.state)!.range = "long";
    expect(walkTo(far.engine, "ability:Mark V:mk:strike")).toBe(true);
  });
});

describe("Hawg — an optional press each combat", () => {
  const pressOffered = (armed: boolean) => {
    const { state, engine } = intoCombat((s) => { if (armed) equip(s, "V1", "hw", "Hawg"); });
    for (let i = 0; i < 90 && combat(state); i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id === "press:continue")) return true;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return false;
  };
  it("offers press:continue to its bearer, and to an unarmed one it does not", () => {
    expect(pressOffered(true)).toBe(true);
    expect(pressOffered(false)).toBe(false);
  });
});
