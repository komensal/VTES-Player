/** Equipment verify: Femur of Toomler, Flaming Candle, Heart of Nizchetus,
 *  Shilmulo Tarot — Unique, clan requirement, equip-from-minion, leaves-play. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(s: GameState, id: string): MinionState {
  return s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
}
function equip(s: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push(p);
  return p;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const plays = (e: VtesEngine, name: string) => ids(e).filter((i) => i.startsWith(`play:${name}:`));

/** Alice's minion phase: V1 (clan set) and V2, a card in hand, optional copy already in play. */
function table(card: string, v1Clan: string | null, inPlayOn?: string) {
  const state = threeSeatGame();
  state.seats[0]!.pool = 10;
  Object.assign(find(state, "V1"), { clan: v1Clan, blood: 6 });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah", blood: 6 }));
  state.seats[0]!.hand.push({ id: "hand1", name: card });
  if (inPlayOn) equip(state, inPlayOn, "inplay", card);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Femur of Toomler (100720)", () => {
  it("requires a Tzimisce: offered to one, not to another clan", () => {
    const { engine } = table("Femur of Toomler", "Tzimisce");
    const o = plays(engine, "Femur of Toomler");
    expect(o.some((i) => i.includes(":V1:"))).toBe(true);
    expect(o.some((i) => i.includes(":V2:"))).toBe(false); // Brujah
  });
  it("UNIQUE: not offered while a copy is already in play", () => {
    const { engine } = table("Femur of Toomler", "Tzimisce", "V2");
    expect(plays(engine, "Femur of Toomler")).toEqual([]);
  });
  it("once in play it can be equipped from its minion by one who does not meet the requirement [ANK 20180719-3]", () => {
    const { state, engine: e2 } = table("Femur of Toomler", "Tzimisce", "V1");
    state.seats[0]!.hand = [];
    const from = ids(e2).filter((i) => i.startsWith("equipfrom:"));
    expect(from.some((i) => i.includes("V2"))).toBe(true);
    // control: with no copy in play there is nothing to equip from
    const none = table("Femur of Toomler", "Tzimisce");
    expect(ids(none.engine).some((i) => i.startsWith("equipfrom:"))).toBe(false);
  });
});

describe("Heart of Nizchetus (100903)", () => {
  it("UNIQUE: a second copy is not offered while one is in play, and is offered with none", () => {
    const withCopy = table("Heart of Nizchetus", "Tzimisce", "V2");
    expect(plays(withCopy.engine, "Heart of Nizchetus")).toEqual([]);
    const without = table("Heart of Nizchetus", "Tzimisce");
    expect(plays(without.engine, "Heart of Nizchetus").length).toBeGreaterThan(0);
  });
});

describe("Flaming Candle (100743)", () => {
  it("only one can be played OR EQUIPPED in a game: a copy already attached bars the hand copy", () => {
    const { engine } = table("Flaming Candle", "Tzimisce", "V2");
    expect(plays(engine, "Flaming Candle")).toEqual([]);
  });
  it("control: with no copy anywhere it is offered", () => {
    const { engine } = table("Flaming Candle", "Tzimisce");
    expect(plays(engine, "Flaming Candle").length).toBeGreaterThan(0);
  });
  it("once in play it can be equipped from the minion that has it [ANK 20221103]", () => {
    const { state, engine } = table("Flaming Candle", "Tzimisce", "V1");
    state.seats[0]!.hand = [];
    expect(ids(engine).some((i) => i.startsWith("equipfrom:") && i.includes("V2"))).toBe(true);
  });
});

describe("Shilmulo Tarot (101767)", () => {
  it("UNIQUE: not offered while a copy is in play", () => {
    const { engine } = table("Shilmulo Tarot", "Ravnos", "V2");
    expect(plays(engine, "Shilmulo Tarot")).toEqual([]);
  });
  it("requires a Ravnos", () => {
    const { engine } = table("Shilmulo Tarot", "Ravnos");
    const o = plays(engine, "Shilmulo Tarot");
    expect(o.some((i) => i.includes(":V1:"))).toBe(true);
    expect(o.some((i) => i.includes(":V2:"))).toBe(false);
  });
  it("LSJ 20021128: if it leaves play, the cards stored on it are burned", () => {
    const { state, engine } = table("Shilmulo Tarot", "Ravnos", "V1");
    state.seats[0]!.hand = [];
    const tarot = find(state, "V1").attached.find((p) => p.card.id === "inplay")!;
    tarot.stored = [{ id: "s1", name: "Conditioning" }, { id: "s2", name: "Conditioning" }];
    engine.burnPermanent("inplay");
    const heap = (state.seats[0]!.ashHeap ?? []).map((c) => c.id);
    expect(heap).toContain("s1");
    expect(heap).toContain("s2");
    expect(find(state, "V1").attached.some((p) => p.card.id === "inplay")).toBe(false);
  });
  it("ANK 20180719-3: once in play it can be equipped from its minion by a non-Ravnos", () => {
    const { state, engine: e2 } = table("Shilmulo Tarot", "Ravnos", "V1");
    state.seats[0]!.hand = [];
    expect(ids(e2).some((i) => i.startsWith("equipfrom:") && i.includes("V2"))).toBe(true);
    const none = table("Shilmulo Tarot", "Ravnos");
    expect(ids(none.engine).some((i) => i.startsWith("equipfrom:"))).toBe(false);
  });
});
