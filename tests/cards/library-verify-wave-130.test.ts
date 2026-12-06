/** Weapons (wave 130): Ivory Bow, Righteous Blade, White Phosphorus Grenade, Waxen Poetica. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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



const attachedIds = (state: GameState, minion: string) => find(state, minion).attached.map((p) => p.card.id);

describe("pool costs, uniqueness, tags", () => {
  it.each([["Ivory Bow", 1], ["White Phosphorus Grenade", 1], ["Waxen Poetica", 1]] as const)("%s costs %i pool", (name, pool) => {
    expect(poolCostOf(name)).toMatchObject({ pool, blood: 0 });
  });
  it("Ivory Bow and Waxen Poetica are unique; the grenade is not", () => {
    expect(testRegistry["Ivory Bow"]?.isUnique).toBe(true);
    expect(testRegistry["Waxen Poetica"]?.isUnique).toBe(true);
    expect(testRegistry["White Phosphorus Grenade"]?.isUnique).not.toBe(true);
  });
});

describe("Ivory Bow — 1R aggravated", () => {
  it("strikes at long range for 1 aggravated, whatever the strength", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "ib", "Ivory Bow"); find(s, "V1").strength = 4; });
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:Ivory Bow:ib:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Ivory Bow:ib:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 1, aggravated: true });
  });
});

describe("Righteous Blade — Salubri, strength+1, optional continue-only press", () => {
  const offered = (clan: string) => {
    const state = threeSeatGame();
    find(state, "V1").clan = clan;
    state.seats[0]!.hand.push({ id: "rb", name: "Righteous Blade" });
    return optionIds(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("play:Righteous Blade"));
  };
  it("requires a Salubri", () => {
    expect(offered("Salubri")).toBe(true);
    expect(offered("Brujah")).toBe(false);
  });
  it("the press is optional: pass is offered beside press:continue", () => {
    const { engine } = intoCombat((s) => equip(s, "V1", "rb", "Righteous Blade"));
    expect(walkTo(engine, "press:continue")).toBe(true);
    expect(optionIds(engine)).toContain("pass");
  });
  it("strikes for strength+1, not aggravated", () => {
    const { state, engine } = intoCombat((s) => { equip(s, "V1", "rb", "Righteous Blade"); find(s, "V1").strength = 3; });
    expect(walkTo(engine, "ability:Righteous Blade:rb:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Righteous Blade:rb:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 4, aggravated: false });
  });
});

describe("White Phosphorus Grenade", () => {
  it("at long range hits for 2 aggravated and the bearer takes nothing", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "wp", "White Phosphorus Grenade"));
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:White Phosphorus Grenade:wp:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:White Phosphorus Grenade:wp:strike"]]);
    drainTo(engine, state);
    expect(dmgToM(state)).toMatchObject({ amount: 2, aggravated: true });
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(false);
    expect(attachedIds(state, "V1")).not.toContain("wp");
  });
  it("does not burn if combat ends before it resolves [LSJ 20001127-2] [LSJ 19981006]", () => {
    const { state, engine } = intoCombat((s) => {
      equip(s, "V1", "wp", "White Phosphorus Grenade");
      equip(s, "M", "sg", "Smoke Grenade");
    });
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:White Phosphorus Grenade:wp:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:White Phosphorus Grenade:wp:strike"]]);
    expect(walkTo(engine, "ability:Smoke Grenade:sg:strike")).toBe(true);
    runTrace(engine, [["Bob", "ability:Smoke Grenade:sg:strike"]]);
    drainTo(engine, state);
    expect(attachedIds(state, "V1")).toContain("wp");
    expect(dmgToM(state)).toBeUndefined();
  });
});

describe("Waxen Poetica — not against an ally", () => {
  it("is offered against a vampire (control) but not against an ally", () => {
    const vamp = intoCombat((s) => equip(s, "V1", "wx", "Waxen Poetica"));
    combat(vamp.state)!.range = "long";
    expect(walkTo(vamp.engine, "ability:Waxen Poetica:wx:strike")).toBe(true);
    const state = threeSeatGame();
    const ally = makeAlly("BA", "Bob", 3);
    state.seats[1]!.minions.push(ally);
    equip(state, "V1", "wx", "Waxen Poetica");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:BA"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(combat(state)?.opposing).toBe("BA");
    combat(state)!.range = "long";
    expect(walkTo(engine, "ability:Waxen Poetica:wx:strike")).toBe(false);
  });
});
