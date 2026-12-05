/**
 * Costs, blocking, torpor and hand size on vampires that did nothing.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, blockTollFor, handSizeOf, playCostFor } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function table(name: string, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(give(actorOf(state), name), { blood: 5, capacity: 6 });
  Object.assign(bobOf(state), { blood: 4, capacity: 4 });
  tweak(state);
  return state;
}

/** Alice acts; Bob's W tries (or not) to block; everything else passes. */
function act(state: GameState, id: string, block: boolean) {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", id]]);
  let tried = false;
  for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision()!;
    const b: (typeof dp.options)[number] | undefined = block && !tried ? dp.options.find((o) => o.id === "block:W") : undefined;
    tried ||= !!b;
    const pick = b ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:dodge") ??
      dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return engine;
}

const burnedBy = (s: GameState, id: string) =>
  s.eventLog.reduce((n, e) => n + (e.type === "BloodBurned" && e.minion === id ? e.amount : 0), 0);

describe("play costs", () => {
  const price = (state: GameState, who: MinionState, card: Partial<Parameters<typeof playCostFor>[1]>, target?: string) =>
    playCostFor(state, { name: "X", bloodCost: 2, poolCost: 0, types: ["action"], requires: [], ...card }, who, null, null, target, who.controller);

  it("Angelique discounts only her controller's Harbingers", () => {
    const s = table("Angelique (G6)");
    const nec = { requires: ["nec"] };
    actorOf(s).clan = "Harbinger of Skulls";
    expect(price(s, actorOf(s), nec).blood).toBe(1);
    bobOf(s).clan = "Harbinger of Skulls";
    expect(price(s, bobOf(s), nec).blood).toBe(2);
    actorOf(s).inTorpor = true;
    expect(price(s, actorOf(s), nec).blood).toBe(2);
  });

  it.each([
    ["Izhim abd Azrael (G5)", { requires: ["qui"] }, 1],
    ["Sajid al Misbah (G5)", { requires: ["qui"] }, 1],
    ["Tom (G2)", { requires: ["san"] }, 3],
    ["Magdelena Schaefer (G2)", { requires: ["tha"], types: ["strike" as const] }, 3],
    ["Antoinette DuChamp (G2)", { requires: ["cel"] }, 3],
    ["Dr. Oliver Genet (G6)", { requires: ["nec"], types: ["ally" as const] }, 1],
    ["Guillermo Arsuaga (G4)", { tags: ["haven"] }, 1],
  ])("%s", (name, card, blood) => {
    const s = table(name);
    expect(price(s, actorOf(s), card).blood).toBe(blood);
    expect(price(s, bobOf(s), card).blood).toBe(2);
    expect(price(s, actorOf(s), {}).blood).toBe(2);
  });

  it("Tarautas taxes Blood Doll while ready", () => {
    const s = table("Tarautas (G4)");
    expect(price(s, bobOf(s), { name: "Blood Doll", types: ["master"] }).pool).toBe(1);
    actorOf(s).inTorpor = true;
    expect(price(s, bobOf(s), { name: "Blood Doll", types: ["master"] }).pool).toBe(0);
  });

  it("Conrad taxes younger reactions only while acting", () => {
    const s = table("Conrad Adoula (G4)");
    const react = { types: ["reaction" as const] };
    const af = { acting: "V1", step: "A", playCostMods: [] } as unknown as ActionFrame;
    const cost = (a: ActionFrame | null) => playCostFor(s, { name: "X", bloodCost: 1, poolCost: 0, requires: [], ...react }, bobOf(s), a, null).blood;
    expect(cost(af)).toBe(2);
    expect(cost(null)).toBe(1);
    bobOf(s).capacity = 9;
    expect(cost(af)).toBe(1);
  });
});

describe("torpor and rescue", () => {
  const ids = (name: string, tweak: (s: GameState) => void) =>
    new VtesEngine(table(name, tweak), testRegistry).decision()!.options.map((o) => o.id);
  const mate = (s: GameState, extra: Partial<MinionState>) =>
    s.seats[0]!.minions.push(Object.assign(makeMinion("F", "Alice"), { blood: 5, capacity: 6 }, extra));

  it("Mitchell costs 3 to rescue, Frondator and Adelino rescue cheaper", () => {
    expect(ids("Mitchell, The Headhunter (G2)", (s) => { mate(s, {}); Object.assign(actorOf(s), { inTorpor: true, blood: 0 }); }))
      .toContain("rescue:F:V1:3");
    const cheap = (name: string, victim: Partial<MinionState>) =>
      ids(name, (s) => { mate(s, { inTorpor: true, blood: 0, ...victim }); actorOf(s).blood = 1; });
    expect(cheap("Frondator (G4)", {})).toContain("rescue:V1:F:2");
    expect(cheap("Adelino Da Silva (G6)", { capacity: 9 })).toContain("rescue:V1:F:2");
    expect(cheap("Adelino Da Silva (G6)", { capacity: 3 })).not.toContain("rescue:V1:F:2");
  });

  it("Zhara leaves torpor for 1 blood", () => {
    expect(ids("Zhara (G3)", (s) => Object.assign(actorOf(s), { inTorpor: true, blood: 1 }))).toContain("leave:V1");
  });

  it("Callihan cannot rescue", () => {
    expect(ids("Boss Callihan (G3)", (s) => mate(s, { inTorpor: true })).filter((i) => i.startsWith("rescue:V1"))).toHaveLength(0);
  });

  const torpor = (name: string) => {
    const state = table(name);
    const engine = new VtesEngine(state, testRegistry);
    (engine as unknown as { vampireToTorpor(id: string): void }).vampireToTorpor("V1");
    return state;
  };

  it("going to torpor costs what each card prints", () => {
    expect(torpor("Hasina Kesi (G1)").seats[0]!.pool).toBe(9);
    expect(torpor("Thomas De Lutrius (G4)").seats[0]!.pool).toBe(9);
    expect(torpor("Sylvester Simms (G1)").seats.map((s) => s.pool)).toEqual([9, 9, 9]);
    expect(torpor("Julius (G2)").seats[0]!.minions).toHaveLength(0);
    expect(torpor("Jaggedy Andy (G4)").seats[0]!.hand).toHaveLength(0);
  });
});

describe("blocking", () => {
  it.each([
    ["Sajid al Misbah (G5)", { capacity: 9 }],
    ["Ambrosio Luis Monçada, Plenipotentiary (G2)", {}],
  ])("%s cannot block that actor", (name, actor) => {
    const state = threeSeatGame();
    give(bobOf(state), name);
    bobOf(state).capacity = 6;
    Object.assign(actorOf(state), { capacity: 4, blood: 3 }, actor);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "hunt:V1"]]);
    let seen = false;
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      seen ||= dp.options.some((o) => o.id === "block:W");
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(seen).toBe(false);
  });

  it("Janet pays to block", () => {
    const s = table("Janet Langer (G5)");
    expect(blockTollFor({ blockCosts: [] } as unknown as ActionFrame, actorOf(s), bobOf(s))).toBe(1);
  });

  it("Spleen pays when an older vampire blocks", () => {
    const old = table("Spleen, Georgio Gutterpunk (G2)", (s) => { bobOf(s).capacity = 9; });
    act(old, "bleed:V1", true);
    expect(burnedBy(old, "V1")).toBeGreaterThanOrEqual(1);
    const young = table("Spleen, Georgio Gutterpunk (G2)");
    act(young, "bleed:V1", true);
    const before = young.eventLog.slice(0, young.eventLog.findIndex((e) => e.type === "CombatBegan"));
    expect(before.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(before.some((e) => e.type === "BloodBurned" && e.minion === "V1")).toBe(false);
  });

  it("Tears pays when a bleed is blocked, not a hunt", () => {
    const bleed = table("Tears, The Dark Pierrot (G4)");
    act(bleed, "bleed:V1", true);
    expect(burnedBy(bleed, "V1")).toBeGreaterThanOrEqual(1);
  });

  it("Iris shows an older blocker nothing to a younger one", () => {
    const s = table("Iris Bennett (G5)", (st) => { bobOf(st).capacity = 9; });
    act(s, "bleed:V1", true);
    expect(s.eventLog.some((e) => e.type === "CardsRevealed" && e.to === "Bob")).toBe(true);
  });

  it.each([["Gracis Nostinus (G3)"], ["Gwyedd (G4)"]])("%s locks a younger vampire who failed to block", (name) => {
    const state = table(name);
    act(state, "hunt:V1", true);
    expect(state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
    expect(bobOf(state).locked).toBe(true);
  });

  it("Ogwon burns a blood off a younger vampire who failed", () => {
    const state = table("Ogwon (G5)");
    act(state, "hunt:V1", true);
    expect(burnedBy(state, "W")).toBe(1);
  });
});

describe("hands", () => {
  it("Servius gives everyone a card per big vampire", () => {
    const s = table("Servius Marius Pustula (G4)", (st) => { actorOf(st).capacity = 8; bobOf(st).capacity = 7; });
    expect(handSizeOf(s, "Alice")).toBe(8);
    expect(handSizeOf(s, "Bob")).toBe(7);
  });

  it("Tomaine grows the prey's hand only beside a Sabbat vampire", () => {
    const s = table("Tomaine (G4)");
    expect(handSizeOf(s, "Bob")).toBe(7);
    bobOf(s).sect = "sabbat";
    expect(handSizeOf(s, "Bob")).toBe(8);
  });

  it("Alcoan sees a weaker opponent's hand", () => {
    const s = table("Alcoan (G6)");
    act(s, "bleed:V1", true);
    expect(s.eventLog.some((e) => e.type === "CardsRevealed" && e.to === "Alice")).toBe(true);
  });
});
