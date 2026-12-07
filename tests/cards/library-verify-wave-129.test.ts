/** Vehicles (wave 129): Sport Bike, Helicopter, Unlicensed Taxicab,
 *  Stolen Police Cruiser — the real card statics, not hand-built ones. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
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
const actionId = (s: GameState): string => {
  const af = s.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return af.actionId;
};
const optionIds = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const offered = (state: GameState, name: string) => {
  state.seats[0]!.hand.push({ id: "hh", name });
  state.seats[0]!.pool = 20;
  return optionIds(new VtesEngine(state, testRegistry)).some((i) => i.startsWith(`play:${name}`));
};
const costOf = (name: string) => {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "pc", name });
  const o = new VtesEngine(state, testRegistry).decision()!.options.find((x) => x.kind === "playCard" && x.card === "pc");
  return (o as { cost?: unknown } | undefined)?.cost;
};

describe("pool costs", () => {
  it.each([["Sport Bike", 1], ["Helicopter", 3]] as const)("%s costs %i", (name, pool) => {
    expect(costOf(name)).toMatchObject({ pool, blood: 0 });
  });
});

describe("only one vehicle — every pairing of these cards", () => {
  it.each([
    ["Sport Bike", "Sport Bike"], ["Unlicensed Taxicab", "Sport Bike"],
    ["Stolen Police Cruiser", "Unlicensed Taxicab"], ["Helicopter", "Stolen Police Cruiser"],
  ] as const)("%s on V1 bars a second %s", (first, second) => {
    const state = threeSeatGame();
    find(state, "V1").sect = "anarch";
    const control = threeSeatGame();
    find(control, "V1").sect = "anarch";
    expect(offered(control, second)).toBe(true); // control: offered with no vehicle
    equip(state, "V1", "v0", first);
    expect(offered(state, second)).toBe(false);
  });
});

describe("Sport Bike — +1 intercept", () => {
  it("the real card carries intercept 1 and the vehicle tag", () => {
    expect(testRegistry["Sport Bike"]?.permanentStatics).toMatchObject({ intercept: 1 });
    expect(testRegistry["Sport Bike"]?.permanentTags).toContain("vehicle");
  });
});

describe("Unlicensed Taxicab — the real statics", () => {
  const withTaxi = () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    equip(state, "V1", "tc", "Unlicensed Taxicab");
    return state;
  };
  it("hunt is +1 stealth over the inherent +1; a bleed gets nothing", () => {
    const hunt = withTaxi();
    runTrace(new VtesEngine(hunt, testRegistry), [["Alice", "hunt:V1"]]);
    expect(currentStealth(hunt, actionId(hunt))).toBe(2);
    const bleed = withTaxi();
    runTrace(new VtesEngine(bleed, testRegistry), [["Alice", "bleed:V1"]]);
    expect(currentStealth(bleed, actionId(bleed))).toBe(0);
  });
  it("is stated for recruit and employ too", () => {
    const cond = (testRegistry["Unlicensed Taxicab"]?.permanentStatics as { conditional?: Array<{ actionCardTypes?: string[] }> }).conditional!;
    const types = cond.flatMap((c) => c.actionCardTypes ?? []);
    expect(types).toContain("ally");
    expect(types).toContain("retainer");
  });
  it("the equip action itself is +1 stealth over the equip default", () => {
    const stealthOf = (name: string) => {
      const state = threeSeatGame();
      state.seats[0]!.hand.push({ id: "e", name });
      const engine = new VtesEngine(state, testRegistry);
      const play = optionIds(engine).find((i) => i.startsWith(`play:${name}`))!;
      runTrace(engine, [["Alice", play], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      return currentStealth(state, actionId(state));
    };
    expect(stealthOf("Unlicensed Taxicab")).toBe(stealthOf("Sport Bike") + 1);
  });
  it.each([["prince", true], ["archbishop", true], ["bishop", false], [null, false]] as const)(
    "a block by %s burns it: %s",
    (title, burns) => {
      const state = withTaxi();
      Object.assign(find(state, "M"), { title, blood: 3 });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      expect(find(state, "V1").attached.some((p) => p.card.id === "tc")).toBe(!burns);
    },
  );
});

describe("Stolen Police Cruiser — +1 bleed", () => {
  const bleedPool = (cruiser: boolean) => {
    const state = threeSeatGame();
    find(state, "V1").sect = "anarch"; // "This Anarch gets +1 bleed"
    if (cruiser) equip(state, "V1", "spc", "Stolen Police Cruiser");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return state.seats[1]!.pool;
  };
  it("an unblocked bleed drains one more pool than without it", () => {
    expect(bleedPool(false) - bleedPool(true)).toBe(1);
  });
  it("requires an anarch to equip", () => {
    const anarch = threeSeatGame();
    find(anarch, "V1").sect = "anarch";
    expect(offered(anarch, "Stolen Police Cruiser")).toBe(true);
    const other = threeSeatGame();
    find(other, "V1").sect = "camarilla";
    expect(offered(other, "Stolen Police Cruiser")).toBe(false);
  });
});

describe("Helicopter — locked only when equipped [LSJ 20090415] [LSJ 20100119]", () => {
  it("put directly on a vampire by Alastor it is NOT locked", () => {
    const state = threeSeatGame();
    const actor = find(state, "V1");
    Object.assign(actor, { title: "justicar", sect: "camarilla", blood: 3 });
    state.seats[0]!.hand.push({ id: "al", name: "Alastor" });
    state.seats[0]!.library.push({ id: "filler", name: "Conditioning" }, { id: "heli", name: "Helicopter" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Alastor:basic:V1:al"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "terms:V1"],
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    engine.choose("choice:Alastor:al:searchEquipment:heli");
    const heli = actor.attached.find((p) => p.card.id === "heli");
    expect(heli).toBeDefined();
    expect(heli!.locked).toBe(false);
  });
  it("equipped in a non-standard way (Magic of the Smith) it comes in locked", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { tha: "basic" }, blood: 3 });
    state.seats[0]!.hand.push({ id: "ms", name: "Magic of the Smith" });
    state.seats[0]!.library.push({ id: "filler", name: "Conditioning" }, { id: "heli", name: "Helicopter" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Magic of the Smith:basic:V1:ms"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    engine.choose("choice:Magic of the Smith:ms:searchEquip:heli");
    const heli = find(state, "V1").attached.find((p) => p.card.id === "heli");
    expect(heli).toBeDefined();
    expect(heli!.locked).toBe(true);
  });
});
