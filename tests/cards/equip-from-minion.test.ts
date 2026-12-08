/** The basic "equip from another minion you control" action (rulebook,
 *  Equip; ANK 20180719-3). docs/equip-from-minion-design.md */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function entry(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`${name} is not in the registry`);
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const fromIds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("equipfrom:"));

/** Alice has V1 (carrying `names`) and V2 (empty, ready). */
function game(names: string[] = ["Blade of Bellona"]) {
  const state = threeSeatGame();
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
  names.forEach((n, i) => find(state, "V1").attached.push(entry(`e${i}`, n)));
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
const holder = (s: GameState, card: string) =>
  s.seats.flatMap((x) => x.minions).find((m) => m.attached.some((p) => p.card.id === card))?.id;

describe("equip from another minion — offered", () => {
  it("offers the move to the other ready minion only", () => {
    const { engine } = game();
    expect(fromIds(engine)).toEqual(["equipfrom:V2:e0"]);
  });
  it("is not offered when the other minion is locked, or in torpor", () => {
    const a = game();
    find(a.state, "V2").locked = true;
    expect(fromIds(a.engine)).toEqual([]);
    const b = game();
    find(b.state, "V2").inTorpor = true;
    find(b.state, "V2").locked = false;
    expect(fromIds(b.engine)).toEqual([]);
  });
  it("is not offered for another Methuselah's minion's equipment", () => {
    const { state, engine } = game([]);
    find(state, "M").attached.push(entry("x0", "Kevlar Vest"));
    expect(fromIds(engine)).toEqual([]);
  });
  it("is not offered for a minion's own equipment, nor for non-equipment", () => {
    const { state, engine } = game([]);
    find(state, "V2").attached.push(entry("k0", "Kevlar Vest"));
    // V2 holds it; V1 may take it, V2 may not take its own.
    expect(fromIds(engine)).toEqual(["equipfrom:V1:k0"]);
    const retainerless = game([]);
    expect(fromIds(retainerless.engine)).toEqual([]);
  });
  it("offers every compatible set when several cards are announced together", () => {
    const { engine } = game(["Kevlar Vest", "Blade of Bellona"]);
    expect(fromIds(engine).sort()).toEqual(["equipfrom:V2:e0", "equipfrom:V2:e0,e1", "equipfrom:V2:e1"]);
  });
  it("does not offer a card the taker already has one of (Kevlar Vest, vehicle)", () => {
    const a = game(["Kevlar Vest", "Blade of Bellona"]);
    find(a.state, "V2").attached.push(entry("k9", "Kevlar Vest"));
    // V2 may take the Blade, not a second Vest; V1 already has a Vest too.
    expect(fromIds(a.engine)).toEqual(["equipfrom:V2:e1"]);
    const b = game(["Sport Bike"]);
    find(b.state, "V2").attached.push(entry("h9", "Helicopter"));
    expect(fromIds(b.engine)).toEqual([]);
  });
  it("does not offer two vehicles in one set", () => {
    const { engine } = game(["Sport Bike", "Helicopter"]);
    expect(fromIds(engine).sort()).toEqual(["equipfrom:V2:e0", "equipfrom:V2:e1"]);
  });
  it("ignores requirements: a non-Banu-Haqim may take Blade of Bellona [ANK 20180719-3]", () => {
    const { state, engine } = game();
    expect(find(state, "V2").clan).toBeNull();
    expect(fromIds(engine)).toContain("equipfrom:V2:e0");
  });
});

describe("equip from another minion — resolution", () => {
  const announce = (engine: VtesEngine, id: string) => runTrace(engine, [["Alice", id]]);
  it("moves the card on success: free, locks the actor, the same entry", () => {
    const { state, engine } = game();
    const poolBefore = state.seats[0]!.pool;
    const bloodBefore = find(state, "V2").blood;
    announce(engine, "equipfrom:V2:e0");
    expect(find(state, "V2").locked).toBe(true);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // drain until the action has resolved
    for (let i = 0; i < 20 && holder(state, "e0") !== "V2"; i++) {
      const dp = engine.decision();
      if (!dp || !dp.options.some((o) => o.id === "pass")) break;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(holder(state, "e0")).toBe("V2");
    expect(find(state, "V1").attached.some((p) => p.card.id === "e0")).toBe(false);
    expect(state.seats[0]!.pool).toBe(poolBefore);
    expect(find(state, "V2").blood).toBe(bloodBefore);
  });
  it("is an undirected action with +1 stealth", () => {
    const { state, engine } = game();
    announce(engine, "equipfrom:V2:e0");
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(ev).toMatchObject({ directed: false, target: null });
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });
  it("moves several announced cards in one action", () => {
    const { state, engine } = game(["Kevlar Vest", "Blade of Bellona"]);
    announce(engine, "equipfrom:V2:e0,e1");
    for (let i = 0; i < 20 && holder(state, "e0") !== "V2"; i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(holder(state, "e0")).toBe("V2");
    expect(holder(state, "e1")).toBe("V2");
  });
  it("a blocked action leaves the equipment where it is", () => {
    const { state, engine } = game();
    find(state, "M").attached.push({ ...entry("ic", "Kevlar Vest"), statics: { intercept: 1 }, tags: [] });
    announce(engine, "equipfrom:V2:e0");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    const block = ids(engine).find((i) => i.startsWith("block:M"));
    expect(block).toBeDefined();
    runTrace(engine, [["Bob", block!]]);
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "strike:hand")?.id ?? dp.options[0]!.id]]);
      if (!state.frames.some((f) => f.kind === "action" || f.kind === "combat")) break;
    }
    expect(holder(state, "e0")).toBe("V1");
  });
  it("a card that left the bearer before resolution stays out of it", () => {
    const { state, engine } = game();
    announce(engine, "equipfrom:V2:e0");
    // burned meanwhile
    find(state, "V1").attached = [];
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp || !state.frames.some((f) => f.kind === "action")) break;
      runTrace(engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(holder(state, "e0")).toBeUndefined();
  });

  it("ANK 20221103: Flaming Candle can move by an effect or be equipped from its minion", () => {
    const { state, engine } = game(["Flaming Candle"]);
    expect(fromIds(engine)).toContain("equipfrom:V2:e0");
    announce(engine, "equipfrom:V2:e0");
    for (let i = 0; i < 20 && holder(state, "e0") !== "V2"; i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(holder(state, "e0")).toBe("V2");
    // The effect-driven route (Heidelberg and similar) uses the same move.
    engine.moveAttachment("e0", "V1", "Alice");
    expect(holder(state, "e0")).toBe("V1");
  });
});
