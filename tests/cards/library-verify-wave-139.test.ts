/**
 * Delivery Truck (100520): "During your master phase, you may show a
 * non-location equipment card from your hand to the other players and place
 * it face down on the Delivery Truck if it doesn't already have one. You may
 * look at the card at any time. Any minion you control may equip that card
 * (face up) as a +1 stealth action (requirements and cost apply as normal)."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { redactFor } from "../../src/engine/agent.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function table(hand: string[], extra: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("turn fixture");
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  const v1 = state.seats[0]!.minions[0]!;
  const h = testRegistry["Delivery Truck"]!;
  v1.attached.push({ card: { id: "dt", name: "Delivery Truck" }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] });
  state.seats[0]!.pool = 10;
  hand.forEach((n) => state.seats[0]!.hand.push({ id: n, name: n }));
  extra(state);
  return { state, v1, engine: new VtesEngine(state, testRegistry) };
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const STORE = (n: string) => `ability:Delivery Truck:dt:store:${n}`;
function toMinionPhase(engine: VtesEngine): void {
  for (let i = 0; i < 6 && engine.decision()!.window !== "turn.minion"; i++) runTrace(engine, [[engine.decision()!.seat, "pass"]]);
}

describe("Delivery Truck (100520)", () => {
  it("offers only NON-LOCATION EQUIPMENT from the hand (not a location, not another card type)", () => {
    const { engine } = table([".44 Magnum", "Kevlar Vest", "Living Manse", "Conditioning"]);
    const o = ids(engine);
    expect(o).toContain(STORE(".44 Magnum"));
    expect(o).toContain(STORE("Kevlar Vest"));
    expect(o).not.toContain(STORE("Living Manse")); // an equipment LOCATION
    expect(o).not.toContain(STORE("Conditioning")); // a combat card
  });

  it("places it face down; only ONE card; the owner sees it, the others do not", () => {
    const { state, v1, engine } = table([".44 Magnum", "Kevlar Vest"]);
    runTrace(engine, [["Alice", STORE("Kevlar Vest")]]);
    const truck = v1.attached.find((a) => a.card.id === "dt")!;
    expect(truck.stored?.map((c) => c.name)).toEqual(["Kevlar Vest"]);
    expect(truck.storedFaceUp).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.name === "Kevlar Vest")).toBe(false);
    // "if it doesn't already have one": no second store offered.
    expect(ids(engine).some((i) => i.startsWith("ability:Delivery Truck:dt:store:"))).toBe(false);
    // "You may look at the card at any time" — the owner; nobody else.
    const own = redactFor(state, "Alice").seats[0]!.minions[0]!.attached.find((a) => a.card.id === "dt")!;
    const foe = redactFor(state, "Bob").seats[0]!.minions[0]!.attached.find((a) => a.card.id === "dt")!;
    expect(own.stored![0]!.name).toBe("Kevlar Vest");
    expect(foe.stored![0]!.name).not.toBe("Kevlar Vest");
    expect(foe.stored!.length).toBe(1);
  });

  it("NEGATIVE SPACE: the store is a MASTER-phase thing — not offered in the minion phase", () => {
    const { engine } = table(["Kevlar Vest"]);
    expect(ids(engine)).toContain(STORE("Kevlar Vest")); // control: master phase
    toMinionPhase(engine);
    expect(ids(engine).some((i) => i.startsWith("ability:Delivery Truck:dt:store:"))).toBe(false);
  });

  it("ANY minion you control may equip the stored card — not another Methuselah's", () => {
    const { engine } = table(["Kevlar Vest"], (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    });
    runTrace(engine, [["Alice", STORE("Kevlar Vest")]]);
    toMinionPhase(engine);
    const o = ids(engine).filter((i) => i.startsWith("play:Kevlar Vest:"));
    expect(o.some((i) => i.includes(":V1:"))).toBe(true);
    expect(o.some((i) => i.includes(":V2:"))).toBe(true);
    expect(o.some((i) => i.includes(":M:"))).toBe(false);
  });

  it("equipping from the truck is the equip action: +1 stealth, and the card leaves the store", () => {
    const { state, v1, engine } = table(["Kevlar Vest"], (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    });
    runTrace(engine, [["Alice", STORE("Kevlar Vest")]]);
    toMinionPhase(engine);
    const play = ids(engine).find((i) => i.startsWith("play:Kevlar Vest:") && i.includes(":V2:"))!;
    runTrace(engine, [["Alice", play]]);
    // The card's own as-played window closes first; the action opens after it.
    for (let i = 0; i < 6 && !state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, (d.options.find((o) => o.id === "pass") ?? d.options[0]!).id]]);
    }
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind).toBe("action");
    if (af?.kind === "action") expect(currentStealth(state, af.actionId)).toBe(1);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, (d.options.find((o) => o.id === "pass") ?? d.options[0]!).id]]);
    }
    const v2 = state.seats[0]!.minions.find((m) => m.id === "V2")!;
    expect(v2.attached.some((a) => a.card.name === "Kevlar Vest")).toBe(true);
    expect(v1.attached.find((a) => a.card.id === "dt")!.stored ?? []).toHaveLength(0);
  });

  it("requirements apply as normal: a card the minion cannot equip is not offered from the truck", () => {
    // Sword of the Archangel requires a Salubri; a Brujah V1 gets no equip option,
    // while the same minion is offered the Kevlar Vest (control).
    const { engine } = table(["Sword of the Archangel", "Kevlar Vest"]);
    runTrace(engine, [["Alice", STORE("Sword of the Archangel")]]);
    toMinionPhase(engine);
    expect(ids(engine).some((i) => i.startsWith("play:Sword of the Archangel:"))).toBe(false);
    expect(ids(engine).some((i) => i.startsWith("play:Kevlar Vest:"))).toBe(true); // hand copy: control
  });
});
