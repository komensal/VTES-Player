/**
 * Alvusia (100041): counters are a live count of controlled Tremere and
 * Gargoyles; its paid abilities are restricted to slave Gargoyle vampires.
 *
 * The minion's own clan remains "Gargoyle". "Slave" is a separate
 * relationship to the clan that enslaved it.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((seat) => seat.minions).find((minion) => minion.id === id);
}

function addAlvusia(
  state: GameState,
  seatId: string,
  id: string,
  counters: number,
): PermanentInPlay {
  const entry: PermanentInPlay = {
    card: { id, name: "Alvusia" },
    controller: seatId,
    locked: false,
    usedThisPhase: false,
    statics: { burnWhenCountersEmpty: true },
    tags: [],
    counters,
  };
  state.seats.find((seat) => seat.id === seatId)!.permanents.push(entry);
  return entry;
}

function addSlaveGargoyle(state: GameState, seatId: string, id: string): MinionState {
  const gargoyle = makeMinion(id, seatId, {
    clan: "Gargoyle",
    enslavedToClan: "Tremere",
    blood: 4,
    capacity: 4,
    strength: 1,
  });
  state.seats.find((seat) => seat.id === seatId)!.minions.push(gargoyle);
  return gargoyle;
}

function startBleed(engine: VtesEngine, seat: string, minion: string, others: string[]): void {
  runTrace(engine, [
    [seat, `bleed:${minion}`],
    [seat, "pass"],
    ...others.map((other) => [other, "pass"] as [string, string]),
  ]);
}

function option(engine: VtesEngine, id: string): string {
  const dp = engine.decision();
  const found = dp?.options.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`missing option ${id}; current decision is ${dp?.seat ?? "none"} / ${dp?.window ?? "none"}: ${dp?.options.map((x) => x.id).join(", ")}`);
  }
  return found.id;
}

describe("Alvusia (100041)", () => {
  it("enters with one counter for each Tremere or Gargoyle vampire its controller controls", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    Object.assign(find(state, "V1")!, { clan: "Tremere" });
    alice.minions.push(
      makeMinion("G1", "Alice", { clan: "Gargoyle", enslavedToClan: "Tremere" }),
      makeMinion("TA", "Alice", { clan: "Tremere antitribu" }),
      makeAlly("GA", "Alice", 2, { clan: "Gargoyle" }),
    );
    state.seats[1]!.minions.push(makeMinion("B-T", "Bob", { clan: "Tremere" }));

    const entry = addAlvusia(state, "Alice", "alv", 0);
    const engine = new VtesEngine(state, testRegistry);
    testRegistry["Alvusia"]!.onEnterPlay!(entry, { seat: "Alice", minion: null }, engine);

    expect(entry.counters).toBe(2); // V1 and G1 only.
  });

  it("adds a counter only when a controlled Tremere or Gargoyle enters during its influence phase", () => {
    const state = threeSeatGame();
    const entry = addAlvusia(state, "Alice", "alv", 2);
    const engine = new VtesEngine(state, testRegistry);
    const handler = testRegistry["Alvusia"]!;

    handler.onVampireEnteredPlay!(
      entry,
      { seat: "Alice", minion: null },
      makeMinion("NEW-G", "Alice", { clan: "Gargoyle" }),
      engine,
      true,
    );
    expect(entry.counters).toBe(3);

    handler.onVampireEnteredPlay!(
      entry,
      { seat: "Alice", minion: null },
      makeMinion("LATE-T", "Alice", { clan: "Tremere" }),
      engine,
      false,
    );
    handler.onVampireEnteredPlay!(
      entry,
      { seat: "Alice", minion: null },
      makeMinion("OTHER-T", "Bob", { clan: "Tremere" }),
      engine,
      true,
    );
    handler.onVampireEnteredPlay!(
      entry,
      { seat: "Alice", minion: null },
      makeMinion("TA", "Alice", { clan: "Tremere antitribu" }),
      engine,
      true,
    );
    expect(entry.counters).toBe(3);
  });

  it("offers +1 bleed only to the acting slave Gargoyle during a bleed action", () => {
    const state = threeSeatGame();
    addSlaveGargoyle(state, "Alice", "G");
    addAlvusia(state, "Alice", "alv", 2);
    const engine = new VtesEngine(state, testRegistry);

    startBleed(engine, "Alice", "G", ["Bob", "Carol"]);
    const id = "ability:Alvusia:alv:bleed:G";
    const selected = option(engine, id);
    engine.choose(selected);

    const change = state.eventLog.find((event) => event.type === "BleedAmountModified" && event.source === "Alvusia");
    expect(change).toMatchObject({ delta: 1, limited: false });
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "alv")!.counters).toBe(1);
  });

  it("does not offer an Alvusia ability for a non-slave Gargoyle or a different minion", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(
      makeMinion("G-ORD", "Alice", { clan: "Gargoyle" }),
      makeMinion("G-SLAVE", "Alice", { clan: "Gargoyle", enslavedToClan: "Tremere" }),
    );
    addAlvusia(state, "Alice", "alv", 2);
    const engine = new VtesEngine(state, testRegistry);

    startBleed(engine, "Alice", "G-ORD", ["Bob", "Carol"]);
    const dp = engine.decision()!;
    expect(dp.options.some((candidate) => candidate.id.startsWith("ability:Alvusia:alv:"))).toBe(false);
  });

  it("carries an acting Gargoyle's +1 strength into combat and burns the final counter", () => {
    const state = threeSeatGame();
    addSlaveGargoyle(state, "Alice", "G");
    addAlvusia(state, "Alice", "alv", 1);
    const engine = new VtesEngine(state, testRegistry);

    startBleed(engine, "Alice", "G", ["Bob", "Carol"]);
    engine.choose(option(engine, "ability:Alvusia:alv:strength:G"));
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "alv")).toBe(false);

    runTrace(engine, [
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const combat = state.frames.find((frame) => frame.kind === "combat");
    expect(combat?.kind === "combat" ? combat.strengthBonus.acting : 0).toBe(1);
  });

  it("can spend a counter during the resulting combat to increase a combatant's strength", () => {
    const state = threeSeatGame();
    addSlaveGargoyle(state, "Alice", "G");
    addAlvusia(state, "Alice", "alv", 1);
    const engine = new VtesEngine(state, testRegistry);

    startBleed(engine, "Alice", "G", ["Bob", "Carol"]);
    runTrace(engine, [
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);

    const combat = state.frames.find((frame) => frame.kind === "combat");
    expect(combat?.kind).toBe("combat");
    engine.choose(option(engine, "ability:Alvusia:alv:strength:G"));
    const updatedCombat = state.frames.find((frame) => frame.kind === "combat");
    expect(updatedCombat?.kind === "combat" ? updatedCombat.strengthBonus.acting : 0).toBe(1);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "alv")).toBe(false);
  });

  it("carries a blocking Gargoyle's +1 strength into the opposing combat side", () => {
    const state = threeSeatGame();
    const bob = state.seats.find((seat) => seat.id === "Bob")!;
    const alice = state.seats.find((seat) => seat.id === "Alice")!;
    const carol = state.seats.find((seat) => seat.id === "Carol")!;
    // Bob's prey is Alice for this scenario.
    state.seats.splice(0, state.seats.length, bob, alice, carol);
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("turn fixture");
    turn.seat = "Bob";
    addSlaveGargoyle(state, "Alice", "G");
    addAlvusia(state, "Alice", "alv", 1);
    const engine = new VtesEngine(state, testRegistry);

    startBleed(engine, "Bob", "W", ["Alice", "Carol"]);
    runTrace(engine, [["Bob", "pass"], ["Alice", "block:G"]]);
    runTrace(engine, [["Bob", "pass"]]);
    engine.choose(option(engine, "ability:Alvusia:alv:strength:G"));
    runTrace(engine, [["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"]]);

    const combat = state.frames.find((frame) => frame.kind === "combat");
    expect(combat?.kind === "combat" ? combat.strengthBonus.opposing : 0).toBe(1);
  });
});
