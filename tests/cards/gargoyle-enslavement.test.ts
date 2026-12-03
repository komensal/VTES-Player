/** Real creation and reassignment paths for slave Gargoyle vampires. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, capacityOf } from "../../src/engine/index.ts";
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
    Object.assign(actor, { clan: "Tremere antitribu", sect: "sabbat", capacity: 6 });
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
      enslavedToClan: "Tremere antitribu",
      cannotActThisTurn: true,
      nonUnique: true,
      disciplines: { vis: "basic" },
    });
    const created = find(state, "created-gargoyle")!;
    expect(created.attached.some((entry) => entry.tags.includes("flight"))).toBe(true);
  });
});

describe("Create Gargoyle (100440): Discipline search and blood transfer", () => {
  function toSearch(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const actor = find(state, "V1")!;
    Object.assign(actor, { clan: "Tremere", sect: "sabbat", capacity: 6, blood: 5 });
    state.seats[0]!.hand.push({ id: "created-gargoyle", name: "Create Gargoyle" });
    state.seats[0]!.hand.push({ id: "potence-hand", name: "Potence" });
    state.seats[0]!.library = [
      { id: "replacement", name: "Conditioning" },
      { id: "celerity-library", name: "Celerity" },
    ];
    state.seats[0]!.ashHeap = [{ id: "dominate-ash", name: "Dominate" }];
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("no decision while looking for Create Gargoyle");
      const play = dp.options.find((option) =>
        option.kind === "playCard" && option.name === "Create Gargoyle",
      );
      if (play) {
        engine.choose(play.id);
        break;
      }
      const pass = dp.options.find((option) => option.id === "pass");
      if (!pass) throw new Error(`cannot advance to Create Gargoyle: ${dp.options.map((o) => o.id).join(", ")}`);
      engine.choose(pass.id);
    }
    for (let i = 0; i < 40 && engine.decision()?.window !== "choice"; i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("no decision while resolving Create Gargoyle");
      const pass = dp.options.find((option) => option.id === "pass");
      if (!pass) throw new Error(`cannot resolve Create Gargoyle: ${dp.options.map((o) => o.id).join(", ")}`);
      engine.choose(pass.id);
    }
    if (engine.decision()?.window !== "choice") throw new Error("Create Gargoyle did not reach the Discipline search");
    return { state, engine };
  }

  it("requires one eligible clan and a non-sterile actor", () => {
    for (const actorSetup of [
      { clan: "Brujah", sterile: false, expected: false },
      { clan: "Tremere", sterile: true, expected: false },
      { clan: "Tremere", sterile: false, expected: true },
      { clan: "Tremere antitribu", sterile: false, expected: true },
    ]) {
      const state = threeSeatGame();
      const actor = find(state, "V1")!;
      Object.assign(actor, {
        clan: actorSetup.clan,
        sterile: actorSetup.sterile,
        capacity: 6,
      });
      state.seats[0]!.hand.push({ id: "created-gargoyle", name: "Create Gargoyle" });
      const engine = new VtesEngine(state, testRegistry);
      const plays = engine.decision()!.options.filter((option) =>
        option.kind === "playCard" && option.name === "Create Gargoyle",
      );
      expect(plays.length > 0).toBe(actorSetup.expected);
    }
  });

  it("searches library, hand and ash heap for Discipline masters, then offers up to 3 blood after the capacity boost", () => {
    const { state, engine } = toSearch();
    const options = engine.decision()!.options.map((option) => option.id);
    expect(options).toContain("choice:Create Gargoyle:created-gargoyle:searchDiscipline:library:celerity-library");
    expect(options).toContain("choice:Create Gargoyle:created-gargoyle:searchDiscipline:hand:potence-hand");
    expect(options).toContain("choice:Create Gargoyle:created-gargoyle:searchDiscipline:ashHeap:dominate-ash");
    expect(options).toContain("choice:Create Gargoyle:created-gargoyle:searchDiscipline:none");
    expect(options.some((id) => id.includes("replacement"))).toBe(false);

    runTrace(engine, [["Alice", "choice:Create Gargoyle:created-gargoyle:searchDiscipline:hand:potence-hand"]]);
    const gargoyle = find(state, "created-gargoyle")!;
    expect(gargoyle.attached.some((entry) => entry.card.id === "potence-hand")).toBe(true);
    expect(capacityOf(gargoyle)).toBe(3);
    expect(state.seats[0]!.hand.some((card) => card.id === "potence-hand")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);

    const bloodOptions = engine.decision()!.options.map((option) => option.id);
    expect(bloodOptions).toContain("choice:Create Gargoyle:created-gargoyle:tokenBlood:0");
    expect(bloodOptions).toContain("choice:Create Gargoyle:created-gargoyle:tokenBlood:3");
    runTrace(engine, [["Alice", "choice:Create Gargoyle:created-gargoyle:tokenBlood:3"]]);
    expect(gargoyle.blood).toBe(3);
    expect(find(state, "V1")!.blood).toBe(2);
  });

  it("finds nothing without skipping the mandatory library shuffle or the blood question", () => {
    const { state, engine } = toSearch();
    runTrace(engine, [["Alice", "choice:Create Gargoyle:created-gargoyle:searchDiscipline:none"]]);
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);
    const options = engine.decision()!.options.map((option) => option.id);
    expect(options).toContain("choice:Create Gargoyle:created-gargoyle:tokenBlood:0");
    // Without a capacity-increasing master, the 2-capacity token cannot hold 3.
    expect(options).not.toContain("choice:Create Gargoyle:created-gargoyle:tokenBlood:3");
    runTrace(engine, [["Alice", "choice:Create Gargoyle:created-gargoyle:tokenBlood:2"]]);
    expect(find(state, "created-gargoyle")!.blood).toBe(2);
    expect(find(state, "V1")!.blood).toBe(3);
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
