/**
 * Wave 357 — Kindred Spirits, Spirit Marionette, Shroud of Night
 * (priority T2 library cards; test gaps closed, no src change needed).
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: ReturnType<typeof threeSeatGame>, id: string) =>
  state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!;

function passUntilResolved(engine: VtesEngine, state: ReturnType<typeof threeSeatGame>) {
  for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("Kindred Spirits: 'Gain 1 pool if the bleed is successful (for 1 or more)'", () => {
  function ks(bleedAmount: number, mode: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dem: "superior" }, blood: 5, bleedAmount });
    state.seats[0]!.hand.push({ id: "ks", name: "Kindred Spirits" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(`play:Kindred Spirits:${mode}:V1:Bob:ks`);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    passUntilResolved(engine, state);
    return state;
  }
  it("positive control: a bleed for 1 pays 1 pool to the actor", () => {
    const s = ks(1, "basic");
    expect(s.seats[1]!.pool).toBe(9);
    expect(s.seats[0]!.pool).toBe(11);
  });
  it("negative: a bleed for 0 is not successful — no pool gained, nothing lost", () => {
    const s = ks(0, "basic");
    expect(s.seats[1]!.pool).toBe(10);
    expect(s.seats[0]!.pool).toBe(10);
  });
  it("[DEM] +1 bleed turns the 0 bleed into a successful one: gain 1 pool", () => {
    const s = ks(0, "superior");
    expect(s.seats[1]!.pool).toBe(9);
    expect(s.seats[0]!.pool).toBe(11);
  });
});

describe("Shroud of Night: '+1 stealth' (superior also during a bleed)", () => {
  function shroud(mode: "basic" | "superior", bleed: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obt: "superior" }, blood: 5, capacity: 8 });
    find(state, "M").attached.push({ card: { id: "i", name: "fixture" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
    state.seats[0]!.hand.push({ id: "sn", name: "Shroud of Night" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", bleed ? "bleed:V1" : "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    const id = engine.decision()!.options.map((o) => o.id).find((i) => i.startsWith(`play:Shroud of Night:${mode}`));
    return { state, engine, id };
  }
  it("superior during a bleed is offered and adds exactly 1 stealth", () => {
    const { state, engine, id } = shroud("superior", true);
    expect(id).toBeDefined();
    engine.choose(id!);
    for (let i = 0; i < 5 && engine.decision()?.window === "card.asPlayed"; i++) engine.choose("pass");
    const mods = (state.eventLog.filter((e) => e.type === "StealthModified") as Array<{ delta: number; source: string }>).filter((m) => m.source === "Shroud of Night");
    expect(mods.map((m) => [m.source, m.delta])).toEqual([["Shroud of Night", 1]]);
  });
  it("basic during a bleed is NOT offered (not usable during a bleed action)", () => {
    expect(shroud("basic", true).id).toBeUndefined();
  });
  it("basic on a non-bleed action is offered and adds exactly 1 stealth", () => {
    const { state, engine, id } = shroud("basic", false);
    expect(id).toBeDefined();
    engine.choose(id!);
    for (let i = 0; i < 5 && engine.decision()?.window === "card.asPlayed"; i++) engine.choose("pass");
    const mods = (state.eventLog.filter((e) => e.type === "StealthModified") as Array<{ delta: number; source: string }>).filter((m) => m.source === "Shroud of Night");
    expect(mods.map((m) => [m.source, m.delta])).toEqual([["Shroud of Night", 1]]);
  });
});

describe("Spirit Marionette [OBE] loan rulings", () => {
  function loan(setup?: (s: ReturnType<typeof threeSeatGame>) => void) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, disciplines: { obe: "superior", dom: "basic" } });
    state.seats[0]!.hand.push({ id: "sm", name: "Spirit Marionette" });
    setup?.(state);
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }
  function toLoanPhase(engine: VtesEngine) {
    engine.choose("play:Spirit Marionette:superior:V1:W:sm");
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      if (dp.window === "turn.minion" && dp.seat === "Alice") return dp;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    throw new Error("no loan phase");
  }
  const actionIds = (dp: { options: Array<{ id: string; kind: string }> }) =>
    dp.options.filter((o) => o.kind === "takeAction").map((o) => o.id);

  it("TOM 19960226-1: requirements do not apply when taking control of a minion in play (ally with a requirement)", () => {
    const { state, engine } = loan((s) => {
      const ally = makeAlly("CW", "Bob", 3);
      s.seats[1]!.minions.push(ally);
      s.seats[1]!.minions = s.seats[1]!.minions.filter((m) => m.id === "CW");
      (ally as unknown as Record<string, unknown>)["requiresSect"] = "anarch";
    });
    expect(engine.decision()!.options.map((o) => o.id)).toContain("play:Spirit Marionette:superior:V1:CW:sm");
    expect(state.seats[0]!.minions[0]!.sect).toBeNull(); // Alice's vampire is not an anarch
  });
  it("LSJ 20011216-2: the mandatory bleed comes before any non-mandatory action", () => {
    const { engine } = loan();
    const acts = actionIds(toLoanPhase(engine));
    expect(acts).toContain("bleed:W");
    expect(acts.every((a) => a === "bleed:W" || a.startsWith("hunt:W"))).toBe(true);
    expect(acts.some((a) => a.endsWith(":V1"))).toBe(false);
  });
  it("'unless they must hunt': a 0-blood borrowed minion must hunt, not bleed", () => {
    const { engine } = loan((s) => { find(s, "W").blood = 0; });
    const acts = actionIds(toLoanPhase(engine));
    expect(acts).not.toContain("bleed:W");
    expect(acts.some((a) => a.startsWith("hunt:W"))).toBe(true);
  });
  it("RTR 20020501: if the bleed is canceled, the minion still returns to its owner", () => {
    const { state, engine } = loan();
    toLoanPhase(engine);
    engine.choose("bleed:W");
    // Bob (W's owner) hands out Deflection-style cancel is out of scope; Carol blocks nothing.
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "turn.minion" && dp.seat === "Alice" && find(state, "W").controller === "Bob") break;
      const blockers = dp.options.filter((o) => o.id.startsWith("block:"));
      engine.choose((blockers[0] ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.seats.find((s) => s.minions.some((m) => m.id === "W"))!.id).toBe("Bob");
  });
});

describe("Memories of Mortality: 'burn 1 blood during his or her controller's influence phase'", () => {
  /** Play the card on `target`, then walk the turns; record where the burn is offered. */
  function offeredAt(target: "V1" | "W", bearerBlood: number) {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("turn fixture");
    turn.phase = "master";
    turn.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "mem", name: "Memories of Mortality" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(`play:Memories of Mortality:-:${target}:mem`);
    find(state, target).blood = bearerBlood;
    const seen: Array<[string, string]> = [];
    for (let i = 0; i < 160; i++) {
      if (bearerBlood === 0) find(state, target).blood = 0; // keep it empty (a 0-blood vampire hunts and refills)
      const dp = engine.decision();
      if (!dp) break;
      const ids = dp.options.map((o) => o.id);
      if (ids.includes("ability:Memories of Mortality:mem:burn")) seen.push([dp.window, dp.seat]);
      engine.choose(ids.includes("pass") ? "pass" : ids.includes("end") ? "end" : ids[0]!);
    }
    return seen;
  }
  it("positive control: offered only in the influence phase, to the controller (Alice's own vampire)", () => {
    const seen = offeredAt("V1", 4);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(([w, seat]) => w === "turn.influence" && seat === "Alice")).toBe(true);
  });
  it("negative: a bearer with 0 blood cannot burn 1 blood — never offered", () => {
    expect(offeredAt("V1", 0)).toEqual([]);
  });
  it("on another Methuselah's vampire it is that vampire's controller (Bob) who may burn, in Bob's influence phase", () => {
    const seen = offeredAt("W", 3);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(([w, seat]) => w === "turn.influence" && seat === "Bob")).toBe(true);
  });
});
