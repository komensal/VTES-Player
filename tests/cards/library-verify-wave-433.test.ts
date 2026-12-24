import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}

function defender(clan = "Tremere") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, clan, disciplines: {} });
  // Grotesque / Zork: Grotesque is a printed slave (slaves.ts), Zork is not.
  const gar = (id: string, seat: "Alice" | "Bob", name: string, capacity: number) =>
    state.seats.find((s) => s.id === seat)!.minions.push(makeMinion(id, seat, { name, clan: "Gargoyle", capacity, blood: 2, awake: true }));
  gar("S5", "Alice", "Cedric", 5);
  gar("S4", "Alice", "Chalcedony", 4);
  gar("N5", "Alice", "Zork", 5);
  gar("B5", "Bob", "Porphyry", 5);
  state.seats[0]!.hand = [{ id: "dh", name: "Defender of the Haven" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Defender of the Haven"));

describe("Defender of the Haven (100517)", () => {
  it("offered on a slave Gargoyle with capacity above 4, any Methuselah's (positive control)", () => {
    const { engine } = defender();
    expect(offers(engine).some((x) => x.includes(":S5:"))).toBe(true);
    expect(offers(engine).some((x) => x.includes(":B5:"))).toBe(true);
  });
  it("negative: capacity 4, and a non-slave Gargoyle, are not offered", () => {
    const { engine } = defender();
    expect(offers(engine).some((x) => x.includes(":S4:"))).toBe(false);
    expect(offers(engine).some((x) => x.includes(":N5:"))).toBe(false);
  });
  it("negative: a non-Gargoyle is not offered", () => {
    const { engine } = defender();
    expect(offers(engine).some((x) => x.includes(":V1:W:") || x.endsWith(":V1:dh"))).toBe(false);
  });
  it("ANK 20190203: Tremere antitribu alone satisfies the clan requirement", () => {
    const { engine } = defender("Tremere antitribu");
    expect(offers(engine).some((x) => x.includes(":S5:"))).toBe(true);
  });
  it("negative: a vampire of another clan cannot play it", () => {
    const { engine } = defender("Toreador");
    expect(offers(engine)).toEqual([]);
  });
  it("resolves onto the chosen Gargoyle with +2 intercept against directed actions only", () => {
    const { state, engine } = defender();
    const o = offers(engine).find((x) => x.includes(":S5:"))!;
    resolveUnblocked(engine, o);
    const e = find(state, "S5").attached.find((p) => p.card.name === "Defender of the Haven")!;
    expect(e).toBeTruthy();
    expect(e.statics.interceptDirected).toBe(2);
    expect(e.statics.intercept).toBeUndefined(); // not a flat bonus
    expect(find(state, "V1").attached.some((p) => p.card.name === "Defender of the Haven")).toBe(false);
  });
  it("a Gargoyle can have only one Defender of the Haven (positive control: another Gargoyle still offered)", () => {
    const { state, engine } = defender();
    find(state, "S5").attached.push({ card: { id: "d0", name: "Defender of the Haven" }, locked: false, usedThisPhase: false, statics: {}, tags: ["Defender of the Haven"] } as never);
    const eng = new VtesEngine(state, testRegistry);
    expect(offers(eng).some((x) => x.includes(":S5:"))).toBe(false);
    expect(offers(eng).some((x) => x.includes(":B5:"))).toBe(true);
    void engine;
  });
});

// ---------------------------------------------------------------------------
// Cull the Herd (100479). No rulings (rules:lookup prints none).
function cull(bobHand: string[]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 6 });
  state.seats[0]!.hand = [{ id: "ch", name: "Cull the Herd" }];
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
const cullOffers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Cull the Herd"));

describe("Cull the Herd (100479)", () => {
  it("offered once per OTHER Methuselah, never on yourself (target fixed at announcement)", () => {
    const { engine } = cull(["Raven Spy"]);
    const o = cullOffers(engine);
    expect(o.some((x) => x.includes(":Bob:"))).toBe(true);
    expect(o.some((x) => x.includes(":Carol:"))).toBe(true);
    expect(o.some((x) => x.includes(":Alice:"))).toBe(false);
  });
  it("target discards every ally and retainer card; actor gains 1 blood each; other cards stay", () => {
    const { state, engine } = cull(["Raven Spy", "Gypsies", "Govern the Unaligned", ".44 Magnum"]);
    const o = cullOffers(engine).find((x) => x.includes(":Bob:"))!;
    const before = find(state, "V1").blood;
    resolveUnblocked(engine, o);
    const hand = state.seats[1]!.hand.map((c) => c.name);
    expect(hand).not.toContain("Raven Spy");
    expect(hand).not.toContain("Gypsies");
    expect(hand).toContain("Govern the Unaligned");
    expect(hand).toContain(".44 Magnum");
    expect(state.seats[1]!.ashHeap!.map((c) => c.name)).toEqual(expect.arrayContaining(["Raven Spy", "Gypsies"]));
    // 1 blood paid to play (bloodCost 1), +2 gained.
    expect(find(state, "V1").blood).toBe(before - 1 + 2);
  });
  it("the look is recorded as an event to the actor", () => {
    const { state, engine } = cull(["Raven Spy", "Govern the Unaligned"]);
    const o = cullOffers(engine).find((x) => x.includes(":Bob:"))!;
    resolveUnblocked(engine, o);
    const rv = state.eventLog.find((e) => e.type === "CardsRevealed");
    expect(rv && rv.type === "CardsRevealed" && rv.to === "Alice" && rv.cards.includes("b0") && rv.cards.includes("b1")).toBe(true);
  });
  it("a hand with no ally or retainer cards loses nothing and gains no blood (control)", () => {
    const { state, engine } = cull(["Govern the Unaligned", ".44 Magnum"]);
    const o = cullOffers(engine).find((x) => x.includes(":Bob:"))!;
    const before = find(state, "V1").blood;
    resolveUnblocked(engine, o);
    expect(state.seats[1]!.hand.length).toBe(2);
    expect(find(state, "V1").blood).toBe(before - 1);
  });
  it("only the chosen Methuselah's hand is culled", () => {
    const { state, engine } = cull(["Raven Spy"]);
    state.seats[2]!.hand = [{ id: "c0", name: "Raven Spy" }];
    const o = cullOffers(engine).find((x) => x.includes(":Bob:"))!;
    resolveUnblocked(engine, o);
    expect(state.seats[2]!.hand.map((c) => c.name)).toEqual(["Raven Spy"]);
  });
});
