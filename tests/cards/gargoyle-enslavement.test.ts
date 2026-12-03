/** Real creation and reassignment paths for slave Gargoyle vampires. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((seat) => seat.minions).find((minion) => minion.id === id);
}

function advanceUntil(engine: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 80; i++) {
    if (done()) return;
    const decision = engine.decision();
    if (!decision) continue;
    const pass = decision.options.find((option) => option.id === "pass");
    if (!pass) {
      throw new Error(`expected pass while advancing action; options: ${decision.options.map((o) => o.id).join(", ")}`);
    }
    engine.choose(pass.id);
  }
  if (!done()) throw new Error("action did not reach its expected result within the test step limit");
}

describe("Create Gargoyle (100440)", () => {
  it("creates a 2-capacity Gargoyle vampire enslaved to the acting Tremere clan", () => {
    const state = threeSeatGame();
    const actor = find(state, "V1")!;
    Object.assign(actor, { clan: "Tremere", sect: "sabbat", capacity: 6 });
    state.seats[0]!.hand.push({ id: "created-gargoyle", name: "Create Gargoyle" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" &&
      option.name === "Create Gargoyle" &&
      option.minion === actor.id,
    );
    expect(play).toBeDefined();
    engine.choose(play!.id);
    advanceUntil(engine, () => find(state, "created-gargoyle") !== undefined);

    expect(find(state, "created-gargoyle")).toMatchObject({
      kind: "vampire",
      clan: "Gargoyle",
      sect: "sabbat",
      capacity: 2,
      enslavedToClan: "Tremere",
      cannotActThisTurn: true,
      nonUnique: true,
      disciplines: { vis: "basic" },
    });
    const created = find(state, "created-gargoyle")!;
    expect(created.attached.some((entry) => entry.tags.includes("flight"))).toBe(true);
  });
});

describe("Reindoctrination (101589)", () => {
  it("reassigns slave status, takes control, rescues from torpor and unlocks a younger Gargoyle", () => {
    const state = threeSeatGame();
    const actor = find(state, "V1")!;
    Object.assign(actor, { clan: "Tremere", capacity: 8, blood: 3 });
    const gargoyle = makeMinion("G", "Bob", {
      clan: "Gargoyle",
      sect: "sabbat",
      capacity: 5,
      blood: 1,
      inTorpor: true,
      locked: true,
      enslavedToClan: "Tremere antitribu",
    });
    state.seats[1]!.minions.push(gargoyle);
    state.seats[0]!.hand.push({ id: "reindoctrination-card", name: "Reindoctrination" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" &&
      option.name === "Reindoctrination" &&
      option.minion === actor.id &&
      option.params["target"] === gargoyle.id,
    );
    expect(play).toBeDefined();
    engine.choose(play!.id);
    advanceUntil(engine, () => {
      const minion = find(state, "G");
      return minion?.controller === "Alice" &&
        minion.enslavedToClan === "Tremere" &&
        !minion.inTorpor &&
        !minion.locked;
    });

    expect(find(state, "G")).toMatchObject({
      controller: "Alice",
      clan: "Gargoyle",
      enslavedToClan: "Tremere",
      inTorpor: false,
      locked: false,
    });
    expect(state.seats[1]!.minions.some((minion) => minion.id === "G")).toBe(false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === "G")).toBe(true);
  });

  it("does not offer an equal-capacity or non-Gargoyle target", () => {
    const state = threeSeatGame();
    const actor = find(state, "V1")!;
    Object.assign(actor, { clan: "Tremere", capacity: 5 });
    state.seats[1]!.minions.push(
      makeMinion("G-EQUAL", "Bob", { clan: "Gargoyle", capacity: 5 }),
      makeMinion("T-YOUNGER", "Bob", { clan: "Tremere", capacity: 4 }),
    );
    state.seats[0]!.hand.push({ id: "reindoctrination-card", name: "Reindoctrination" });
    const engine = new VtesEngine(state, testRegistry);
    const options = engine.decision()!.options.filter((option) =>
      option.kind === "playCard" && option.name === "Reindoctrination",
    );
    expect(options).toHaveLength(0);
  });
});
